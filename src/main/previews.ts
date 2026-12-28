import fs from 'node:fs'
import path from 'node:path'
import { cacheDir } from './config'
import { runFfmpeg, TONEMAP_FILTERS } from './ffmpeg'
import { previewSecond } from '../shared/preview'
import type { MediaInfo } from '../shared/types'

const jobs = new Map<string, Promise<string | null>>()

/**
 * A small frame for the timeline tooltip, made on demand and cached. Times are
 * snapped to steps so that moving the pointer reuses the same few files.
 */
export function ensurePreview(info: MediaInfo, time: number): Promise<string | null> {
  if (info.isStream || info.kind !== 'video' || !info.duration) return Promise.resolve(null)
  const second = previewSecond(time, info.duration)
  const out = path.join(cacheDir('previews'), `${info.id}-${Math.round(info.mtime || info.addedAt)}-${second}.jpg`)
  if (fs.existsSync(out)) return Promise.resolve(out)

  let job = jobs.get(out)
  if (!job) {
    job = extract(info, second, out).finally(() => jobs.delete(out))
    jobs.set(out, job)
  }
  return job
}

async function extract(info: MediaInfo, second: number, out: string): Promise<string | null> {
  // Write beside the target and rename, so a killed run leaves no half image.
  const part = `${out}.${process.pid}.part.jpg`
  const scale = 'scale=320:-2'
  const attempt = (filters: string): Promise<void> =>
    runFfmpeg(
      ['-ss', String(second), '-i', info.path, '-map', '0:v:0', '-frames:v', '1', '-vf', filters, '-q:v', '5', part],
      15000
    )
  try {
    if (info.hdr) await attempt(`${scale},${TONEMAP_FILTERS}`).catch(() => attempt(scale))
    else await attempt(scale)
    fs.renameSync(part, out)
    return out
  } catch {
    fs.rmSync(part, { force: true })
    return null
  }
}
