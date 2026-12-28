import { spawn } from 'node:child_process'
import { binaryPath } from './config'

/** HDR (PQ / HLG, BT.2020) to SDR BT.709; without it the picture looks washed out. */
export const TONEMAP_FILTERS = [
  'zscale=t=linear:npl=100',
  'format=gbrpf32le',
  'zscale=p=bt709',
  'tonemap=tonemap=hable:desat=0',
  'zscale=t=bt709:m=bt709:r=tv',
  'format=yuv420p'
].join(',')

export function runFfmpeg(args: string[], timeoutMs = 30000): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(binaryPath('ffmpeg'), ['-hide_banner', '-loglevel', 'error', '-y', ...args], {
      windowsHide: true
    })
    let err = ''
    const timer = setTimeout(() => {
      child.kill('SIGKILL')
      reject(new Error('ffmpeg timed out'))
    }, timeoutMs)
    child.stderr.on('data', (d) => (err += d.toString()))
    child.on('error', (e) => {
      clearTimeout(timer)
      reject(e)
    })
    child.on('close', (code) => {
      clearTimeout(timer)
      if (code === 0) resolve()
      else reject(new Error(err.trim() || `ffmpeg exited with code ${code}`))
    })
  })
}
