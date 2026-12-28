import { describe, it, expect, vi, beforeEach } from 'vitest'
import { EventEmitter } from 'node:events'
import { PassThrough } from 'node:stream'

vi.mock('electron', () => ({
  app: {
    isPackaged: false,
    getAppPath: () => process.cwd(),
    getPath: () => process.cwd()
  }
}))

const spawnMock = vi.hoisted(() => vi.fn())
vi.mock('node:child_process', () => ({
  spawn: (...args: unknown[]) => spawnMock(...args)
}))

const {
  parseEncoderList,
  hardwareEncoderArgs,
  detectHardwareEncoder,
  resetHardwareEncoderCache,
  HARDWARE_ENCODERS
} = await import('../src/main/hwEncode')

class FakeChild extends EventEmitter {
  stdout = new PassThrough()
  stderr = new PassThrough()
  killed = false
  kill(): boolean {
    this.killed = true
    return true
  }
}

/**
 * Builds a spawn mock: `-encoders` returns `list`, every other invocation is
 * a test encode whose exit code comes from `encodeResults[encoderName]`.
 */
function mockFfmpeg(list: string, encodeResults: Record<string, number>): void {
  spawnMock.mockImplementation(((_binary: string, args: string[]) => {
    const child = new FakeChild()
    queueMicrotask(() => {
      if (args.includes('-encoders')) {
        child.stdout.end(list)
        child.emit('close', 0)
        return
      }
      const encoder = args.find((a) => HARDWARE_ENCODERS.includes(a as never))
      const code = encoder ? encodeResults[encoder] ?? 1 : 1
      child.emit('close', code)
    })
    return child
  }) as never)
}

const ENCODERS_OUTPUT = [
  '# Encoded by: Test',
  '  V..... = Video',
  ' V....D libx264            libx264 H.264 (codec h264)',
  ' V....D h264_nvenc         NVIDIA NVENC H.264 encoder (codec h264)',
  ' V..... h264_qsv           H.264 / AVC (Intel Quick Sync Video acceleration)',
  ' V....D h264_amf           AMD AMF H.264 Encoder (codec h264)',
  ' A....D aac                AAC (Advanced Audio Coding)',
  ' S....D subrip             SubRip subtitles'
].join('\n')

describe('parseEncoderList', () => {
  it('collects video encoder names and ignores audio/subtitle/header lines', () => {
    const names = parseEncoderList(ENCODERS_OUTPUT)
    expect(names.has('libx264')).toBe(true)
    expect(names.has('h264_nvenc')).toBe(true)
    expect(names.has('h264_qsv')).toBe(true)
    expect(names.has('h264_amf')).toBe(true)
    expect(names.has('aac')).toBe(false)
    expect(names.has('subrip')).toBe(false)
    expect(names.has('=')).toBe(false)
    expect(names.has('#')).toBe(false)
  })
})

describe('hardwareEncoderArgs', () => {
  it('selects encoder-specific quality arguments', () => {
    expect(hardwareEncoderArgs('h264_nvenc')).toContain('h264_nvenc')
    expect(hardwareEncoderArgs('h264_qsv')).toContain('-global_quality')
    expect(hardwareEncoderArgs('h264_amf')).toContain('-qp_i')
    for (const enc of HARDWARE_ENCODERS) {
      expect(hardwareEncoderArgs(enc)).toContain('-c:v')
    }
  })
})

describe('detectHardwareEncoder', () => {
  beforeEach(() => {
    resetHardwareEncoderCache()
    spawnMock.mockReset()
  })

  it('returns the first encoder whose test encode succeeds', async () => {
    // nvenc is listed but its test encode fails (e.g. driver broken);
    // qsv works.
    mockFfmpeg(ENCODERS_OUTPUT, { h264_nvenc: 1, h264_qsv: 0 })
    await expect(detectHardwareEncoder()).resolves.toBe('h264_qsv')
  })

  it('returns null when nothing is listed', async () => {
    mockFfmpeg(' V....D libx264            libx264 H.264 (codec h264)\n', {})
    await expect(detectHardwareEncoder()).resolves.toBe(null)
  })

  it('returns null when every listed encoder fails its test encode', async () => {
    mockFfmpeg(ENCODERS_OUTPUT, { h264_nvenc: 1, h264_qsv: 1, h264_amf: 1 })
    await expect(detectHardwareEncoder()).resolves.toBe(null)
  })

  it('does not test-encode an encoder the build does not ship', async () => {
    // Only amf is listed; qsv must never be probed.
    const listOnlyAmf = ENCODERS_OUTPUT.split('\n').filter((l) => !l.includes('qsv') && !l.includes('nvenc')).join('\n')
    mockFfmpeg(listOnlyAmf, { h264_amf: 0, h264_qsv: 1 })
    await expect(detectHardwareEncoder()).resolves.toBe('h264_amf')
    const testEncodes = spawnMock.mock.calls.filter(([, args]) => !args.includes('-encoders'))
    expect(testEncodes).toHaveLength(1)
    expect(testEncodes[0][1]).toContain('h264_amf')
  })

  it('memoises the result', async () => {
    mockFfmpeg(ENCODERS_OUTPUT, { h264_nvenc: 0 })
    const first = await detectHardwareEncoder()
    const second = await detectHardwareEncoder()
    expect(first).toBe('h264_nvenc')
    expect(second).toBe('h264_nvenc')
    const encoderProbes = spawnMock.mock.calls.filter(([, args]) => !args.includes('-encoders'))
    expect(encoderProbes).toHaveLength(1)
  })
})
