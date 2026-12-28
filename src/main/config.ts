import { app } from 'electron'
import path from 'node:path'
import fs from 'node:fs'

export const isDev = !app.isPackaged

/**
 * Directory inside `node_modules/ffprobe-static/bin` for a platform/arch
 * pair, or null when the upstream package ships no binary for it (e.g.
 * win32/arm64, linux/arm64) — callers must fail loudly instead of embedding
 * a foreign-arch binary.
 */
export function ffprobeStaticDir(platform: string, arch: string): string | null {
  const p =
    platform === 'win32' ? 'win32' : platform === 'darwin' ? 'darwin' : platform === 'linux' ? 'linux' : null
  const a = arch === 'x64' ? 'x64' : arch === 'ia32' ? 'ia32' : arch === 'arm64' ? 'arm64' : null
  if (!p || !a) return null
  if ((p === 'win32' || p === 'linux') && a === 'arm64') return null
  if (p === 'darwin' && a === 'ia32') return null
  return `${p}/${a}`
}

export interface BinaryResolution {
  isPackaged: boolean
  appPath: string
  resourcesPath?: string
  platform: string
  arch: string
}

/** Pure path resolution; `binaryPath` below feeds it from Electron/process. */
export function resolveBinaryPath(name: 'ffmpeg' | 'ffprobe', r: BinaryResolution): string {
  const exe = r.platform === 'win32' ? '.exe' : ''
  if (r.isPackaged) {
    return path.join(r.resourcesPath ?? '', 'bin', `${name}${exe}`)
  }
  if (name === 'ffmpeg') {
    return path.join(r.appPath, 'node_modules', 'ffmpeg-static', `ffmpeg${exe}`)
  }
  const dir = ffprobeStaticDir(r.platform, r.arch)
  if (!dir) throw new Error(`No bundled ffprobe binary for ${r.platform}/${r.arch}`)
  return path.join(r.appPath, 'node_modules', 'ffprobe-static', 'bin', dir, `ffprobe${exe}`)
}

export function binaryPath(name: 'ffmpeg' | 'ffprobe'): string {
  return resolveBinaryPath(name, {
    isPackaged: app.isPackaged,
    appPath: app.getAppPath(),
    resourcesPath: process.resourcesPath,
    platform: process.platform,
    arch: process.arch
  })
}

export function ensureDir(dir: string): string {
  fs.mkdirSync(dir, { recursive: true })
  return dir
}

export function userDir(...parts: string[]): string {
  return ensureDir(path.join(app.getPath('userData'), ...parts))
}

export function cacheDir(...parts: string[]): string {
  return ensureDir(path.join(userDir('cache'), ...parts))
}

export const VIDEO_EXTENSIONS = new Set([
  'mp4', 'm4v', 'mkv', 'avi', 'mov', 'wmv', 'flv', 'webm', 'mpg', 'mpeg',
  'm2v', 'ts', 'mts', 'm2ts', 'ogv', '3gp', '3g2', 'vob', 'divx', 'rm',
  'rmvb', 'asf', 'f4v', 'mxf', 'dv'
])

export const AUDIO_EXTENSIONS = new Set([
  'mp3', 'flac', 'wav', 'm4a', 'aac', 'ogg', 'oga', 'opus', 'wma', 'aiff',
  'aif', 'ape', 'alac', 'wv', 'mka', 'mid', 'midi'
])

export const SUBTITLE_EXTENSIONS = new Set(['srt', 'ass', 'ssa', 'vtt', 'sub', 'smi'])

export function isMediaFile(file: string): boolean {
  const ext = path.extname(file).slice(1).toLowerCase()
  return VIDEO_EXTENSIONS.has(ext) || AUDIO_EXTENSIONS.has(ext)
}

export function isSubtitleFile(file: string): boolean {
  return SUBTITLE_EXTENSIONS.has(path.extname(file).slice(1).toLowerCase())
}
