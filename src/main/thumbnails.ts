import path from 'node:path'
import fs from 'node:fs'
import { cacheDir } from './config'
import { runFfmpeg as run } from './ffmpeg'
import type { MediaInfo } from '../shared/types'

export function thumbFileName(info: MediaInfo): string {
  const stamp = Math.round(info.mtime || info.addedAt)
  return `${info.id}-${stamp}.jpg`
}

export function thumbPath(info: MediaInfo): string {
  return path.join(cacheDir('thumbs'), thumbFileName(info))
}

export async function ensureThumbnail(info: MediaInfo): Promise<string | null> {
  if (info.isStream) return null
  const out = thumbPath(info)
  if (fs.existsSync(out) && fs.statSync(out).size > 1000) return out

  const seek =
    info.kind === 'video'
      ? Math.min(Math.max(info.duration * 0.12, 2), 180)
      : 0

  try {
    if (info.kind === 'video') {
      await run([
        '-ss', seek.toFixed(2),
        '-i', info.path,
        '-map', '0:v:0',
        '-frames:v', '1',
        '-vf', 'scale=720:-2',
        '-q:v', '4',
        out
      ])
    } else {
      // Try embedded cover art first, then fall back to a flat tone frame.
      try {
        await run(['-i', info.path, '-map', '0:v:0', '-frames:v', '1', '-vf', 'scale=720:-2', '-q:v', '4', out])
      } catch {
        await run([
          '-f', 'lavfi',
          '-i', 'color=c=0x1b1c24:s=720x720:d=1',
          '-frames:v', '1',
          '-q:v', '5',
          out
        ])
      }
    }
    return fs.existsSync(out) ? out : null
  } catch {
    return null
  }
}

export function removeThumbnail(info: MediaInfo): void {
  try {
    fs.rmSync(thumbPath(info), { force: true })
  } catch {
    /* ignore */
  }
}
