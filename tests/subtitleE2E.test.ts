import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import http from 'node:http'
import { spawnSync } from 'node:child_process'

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'bettervlc-sube2e-'))
process.env.TMP_BETTERVLC_DIR = tmp

vi.mock('electron', () => ({
  app: {
    isPackaged: false,
    getAppPath: () => process.cwd(),
    getPath: () => process.env.TMP_BETTERVLC_DIR
  }
}))

const { probeMedia } = await import('../src/main/probe')
const { StreamServer } = await import('../src/main/streamServer')
const { rememberSource } = await import('../src/main/registry')
const { cacheDir, binaryPath } = await import('../src/main/config')

const FFMPEG = binaryPath('ffmpeg')

let server: InstanceType<typeof StreamServer>
let token = ''
let port = 0
let itemId = ''

beforeAll(async () => {
  const srt = path.join(tmp, 'subs.srt')
  fs.writeFileSync(
    srt,
    '1\r\n00:00:01,000 --> 00:00:02,000\r\nhello subtitles\r\n\r\n2\r\n00:00:03,000 --> 00:00:04,000\r\nsecond cue\r\n'
  )
  const file = path.join(tmp, 'clip.mkv')
  const r = spawnSync(
    FFMPEG,
    ['-hide_banner', '-loglevel', 'error', '-y',
     '-f', 'lavfi', '-i', 'testsrc=duration=5:size=320x240:rate=10',
     '-i', srt, '-map', '0:v', '-map', '1:0', '-c:v', 'libx264', '-c:s', 'srt', file],
    { windowsHide: true }
  )
  if (r.status !== 0) throw new Error(r.stderr.toString())
  const info = await probeMedia(file)
  expect(info.subtitleTracks[0]?.codec).toBe('subrip')
  rememberSource(info)
  itemId = info.id
  server = new StreamServer()
  port = await server.start({ allowedOrigins: [] })
  token = server.mediaToken
  // The first FFmpeg run on a macOS CI runner alone can pass the 10 s default.
}, 60_000)

afterAll(async () => {
  await server?.stop()
  fs.rmSync(tmp, { recursive: true, force: true })
})

function getSubtitle(id: string): Promise<{ status: number; body: string }> {
  return new Promise((resolve, reject) => {
    const req = http.request(
      { host: '127.0.0.1', port, path: `/subtitle/${encodeURIComponent(id)}/0?k=${token}` },
      (res) => {
        const chunks: Buffer[] = []
        res.on('data', (d) => chunks.push(d))
        res.on('end', () => resolve({ status: res.statusCode ?? 0, body: Buffer.concat(chunks).toString() }))
      }
    )
    req.on('error', reject)
    req.end()
  })
}

describe('subtitle extraction end to end', () => {
  it('extracts WebVTT through the real server and caches it', async () => {
    const first = await getSubtitle(itemId)
    expect(first.status).toBe(200)
    expect(first.body).toContain('WEBVTT')
    expect(first.body).toContain('hello subtitles')
    expect(first.body).toContain('second cue')
    const cached = fs.readdirSync(cacheDir('subs')).filter((f) => f.endsWith('.vtt'))
    expect(cached).toHaveLength(1)

    const second = await getSubtitle(itemId)
    expect(second.status).toBe(200)
    expect(second.body).toBe(first.body)
  }, 60000)
})