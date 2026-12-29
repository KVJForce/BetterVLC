import { spawn } from 'node:child_process'
import { binaryPath } from './config'
import { SYNC_SAMPLE_RATE, VoiceBandMeter } from '../shared/subtitleSync'

/** Decodes one audio track and measures its voice band. */
export function readVoiceLevels(file: string, audioIndex: number): Promise<Float32Array> {
  return new Promise((resolve, reject) => {
    const meter = new VoiceBandMeter()
    const child = spawn(
      binaryPath('ffmpeg'),
      [
        '-hide_banner', '-loglevel', 'error',
        '-i', file,
        '-map', `0:a:${audioIndex}`,
        // Pad a late-starting track so that time zero stays time zero.
        '-af', 'aresample=async=1:first_pts=0',
        '-ac', '1', '-ar', String(SYNC_SAMPLE_RATE),
        '-f', 's16le', 'pipe:1'
      ],
      { windowsHide: true }
    )
    let err = ''
    child.stdout.on('data', (chunk) => meter.push(chunk))
    child.stderr.on('data', (d) => (err = (err + d).slice(-2000)))
    child.on('error', reject)
    child.on('close', (code) => {
      if (code === 0) resolve(meter.finish())
      else reject(new Error(err.trim() || `ffmpeg exited with code ${code}`))
    })
  })
}
