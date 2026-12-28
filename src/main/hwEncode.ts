import { spawn } from 'node:child_process'
import { binaryPath } from './config'

/**
 * Hardware H.264 encoders the bundled ffmpeg may expose. Availability is
 * decided at runtime: `ffmpeg -encoders` proves the build includes the
 * encoder, and a short throwaway encode proves the driver/runtime actually
 * works on this machine (a listed encoder can still fail — missing GPU,
 * missing amfrt64.dll, no MFX implementation, frame-size limits).
 */
export type HardwareEncoder = 'h264_nvenc' | 'h264_qsv' | 'h264_amf'

export const HARDWARE_ENCODERS: readonly HardwareEncoder[] = ['h264_nvenc', 'h264_qsv', 'h264_amf']

/** Encoder-specific quality arguments; shared GOP args are added by the caller. */
export function hardwareEncoderArgs(encoder: HardwareEncoder): string[] {
  switch (encoder) {
    case 'h264_nvenc':
      return ['-c:v', 'h264_nvenc', '-preset', 'p4', '-rc', 'vbr', '-cq', '23']
    case 'h264_qsv':
      return ['-c:v', 'h264_qsv', '-global_quality', '21']
    case 'h264_amf':
      return ['-c:v', 'h264_amf', '-rc', 'cqp', '-qp_i', '21', '-qp_p', '23']
  }
}

/** Parse `ffmpeg -encoders` output into the set of video encoder names. */
export function parseEncoderList(stdout: string): Set<string> {
  const names = new Set<string>()
  for (const line of stdout.split('\n')) {
    // Lines look like:  " V....D h264_nvenc   NVIDIA NVENC H.264 encoder (codec h264)".
    // The name must be alphanumeric, which also skips the legend line
    // "  V..... = Video" (its "name" would be "=").
    const match = /^\s*V[\w.]*\s+([A-Za-z0-9_]+)\s/.exec(line)
    if (match) names.add(match[1])
  }
  return names
}

function run(args: string[], timeoutMs: number): Promise<{ code: number | null }> {
  return new Promise((resolve) => {
    const child = spawn(binaryPath('ffmpeg'), args, { windowsHide: true })
    const timer = setTimeout(() => {
      child.kill('SIGKILL')
      resolve({ code: null })
    }, timeoutMs)
    child.on('error', () => {
      clearTimeout(timer)
      resolve({ code: null })
    })
    child.on('close', (code) => {
      clearTimeout(timer)
      resolve({ code })
    })
    // Encoder probes are chatty on stderr; drain so the pipe never blocks.
    child.stderr.resume()
  })
}

/**
 * A legal-size test encode: NVENC rejects frames below its minimum
 * dimension, so 320x240 is used instead of something tiny.
 */
async function testEncode(encoder: HardwareEncoder): Promise<boolean> {
  const { code } = await run(
    [
      '-hide_banner', '-loglevel', 'error',
      '-f', 'lavfi', '-i', 'testsrc=duration=0.3:size=320x240:rate=25',
      ...hardwareEncoderArgs(encoder),
      '-f', 'null', '-'
    ],
    10000
  )
  return code === 0
}

let cache: Promise<HardwareEncoder | null> | null = null

/** Detected encoder, or null when no hardware encode works. Memoised. */
export function detectHardwareEncoder(): Promise<HardwareEncoder | null> {
  if (!cache) cache = detect()
  return cache
}

async function detect(): Promise<HardwareEncoder | null> {
  let listed: Set<string>
  try {
    const { code, stdout } = await collect(['-hide_banner', '-encoders'])
    if (code !== 0) return null
    listed = parseEncoderList(stdout)
  } catch {
    return null
  }
  for (const encoder of HARDWARE_ENCODERS) {
    if (!listed.has(encoder)) continue
    if (await testEncode(encoder)) return encoder
  }
  return null
}

function collect(args: string[]): Promise<{ code: number | null; stdout: string }> {
  return new Promise((resolve, reject) => {
    const child = spawn(binaryPath('ffmpeg'), args, { windowsHide: true })
    let out = ''
    child.stdout.on('data', (d) => (out += d.toString()))
    child.stderr.resume()
    child.on('error', reject)
    child.on('close', (code) => resolve({ code, stdout: out }))
  })
}

/** Test hook: forget the memoised detection result. */
export function resetHardwareEncoderCache(): void {
  cache = null
}
