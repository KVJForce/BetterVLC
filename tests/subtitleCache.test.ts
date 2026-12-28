import { describe, it, expect, vi, beforeAll, afterAll, beforeEach } from 'vitest'
import { EventEmitter } from 'node:events'
import { PassThrough } from 'node:stream'
import http from 'node:http'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'bettervlc-subcache-'))
process.env.TMP_BETTERVLC_DIR = tmp

vi.mock('electron', () => ({
  app: {
    isPackaged: false,
    getAppPath: () => process.cwd(),
    getPath: () => process.env.TMP_BETTERVLC_DIR
  }
}))

const spawnMock = vi.hoisted(() => vi.fn())
vi.mock('node:child_process', () => ({
  spawn: (...args: unknown[]) => spawnMock(...args)
}))

const { StreamServer } = await import('../src/main/streamServer')
const { rememberSource } = await import('../src/main/registry')
const { sourceId } = await import('../src/main/probe')
const { cacheDir } = await import('../src/main/config')
import type { MediaInfo } from '../src/shared/types'

class FakeChild extends EventEmitter {
  stdout = new PassThrough()
  stderr = new PassThrough()
  killed = false
  kill(): boolean {
    this.killed = true
    return true
  }
}

/** Behaviour per spawn call: what to write to the output file, and the exit code. */
type Step = { write: string | null; code: number }
let steps: Step[] = []
const spawnCalls: string[][] = []

beforeAll(async () => {
  spawnMock.mockImplementation(((_binary: string, args: string[]) => {
    spawnCalls.push(args)
    const child = new FakeChild()
    const outFile = args[args.length - 1]
    const step = steps.shift() ?? { write: null, code: 1 }
    queueMicrotask(() => {
      if (step.write !== null) fs.writeFileSync(outFile, step.write)
      child.emit('close', step.code)
    })
    return child
  }) as never)
})

afterAll(() => {
  fs.rmSync(tmp, { recursive: true, force: true })
})

function fakeInfo(name: string): MediaInfo {
  const file = path.join(tmp, name)
  return {
    id: sourceId(file),
    path: file,
    name,
    title: name,
    kind: 'video',
    isStream: false,
    duration: 60,
    size: 2048,
    bitrate: 500,
    container: 'mkv',
    formatLong: 'Matroska',
    width: 1280,
    height: 720,
    videoCodec: 'h264',
    hdr: false,
    audioTracks: [],
    subtitleTracks: [{ index: 0, codec: 'subrip', forced: false, default: false }],
    chapters: [],
    nativePlayable: false,
    mseMime: 'video/mp4; codecs="avc1.640029"',
    videoCopy: true,
    codecString: 'avc1.640029',
    mtime: 1,
    addedAt: 0
  }
}

const VTT = 'WEBVTT\n\n00:00:01.000 --> 00:00:02.000\nhello\n'

function cacheFiles(): string[] {
  return fs.readdirSync(cacheDir('subs'))
}

let server: InstanceType<typeof StreamServer>
let token = ''
let port = 0

beforeAll(async () => {
  server = new StreamServer()
  port = await server.start({ allowedOrigins: [] })
  token = server.mediaToken
})

afterAll(async () => {
  await server.stop()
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

describe('subtitle VTT cache', () => {
  beforeEach(() => {
    spawnCalls.length = 0
    steps = []
  })

  it('does not serve a truncated cache file after a failed extraction', async () => {
    const info = fakeInfo('fail-then-succeed.mkv')
    rememberSource(info)
    // First run dies mid-write: the .part file must be cleaned, not renamed.
    steps = [{ write: 'WEBVTT\n\n00:0', code: 1 }]
    const first = await getSubtitle(info.id)
    expect(first.status).toBe(500)
    expect(cacheFiles().filter((f) => f.endsWith('.vtt'))).toHaveLength(0)
    expect(cacheFiles().filter((f) => f.includes('.part'))).toHaveLength(0)

    // Second run succeeds and lands the cache atomically.
    steps = [{ write: VTT, code: 0 }]
    const second = await getSubtitle(info.id)
    expect(second.status).toBe(200)
    expect(second.body).toBe(VTT)
    const vtt = cacheFiles().filter((f) => f.endsWith('.vtt'))
    expect(vtt).toHaveLength(1)
    expect(cacheFiles().filter((f) => f.includes('.part'))).toHaveLength(0)

    // Third request is a pure cache hit: no new ffmpeg job.
    const callsBefore = spawnCalls.length
    const third = await getSubtitle(info.id)
    expect(third.status).toBe(200)
    expect(third.body).toBe(VTT)
    expect(spawnCalls.length).toBe(callsBefore)
  })

  it('prewarm and an on-demand request share a single extraction job', async () => {
    const info = fakeInfo('prewarm.mkv')
    rememberSource(info)
    steps = [{ write: VTT, code: 0 }]
    server.prewarmSubtitle(info, 0)
    const [res] = await Promise.all([getSubtitle(info.id)])
    expect(res.status).toBe(200)
    expect(spawnCalls).toHaveLength(1)
  })

  it('prewarm skips bitmap and external tracks', async () => {
    const info = fakeInfo('bitmap.mkv')
    info.subtitleTracks = [
      { index: 0, codec: 'hdmv_pgs_subtitle', forced: false, default: false },
      { index: 1, codec: 'subrip', forced: false, default: false, external: true, token: 'x' }
    ]
    rememberSource(info)
    server.prewarmSubtitle(info, 0)
    server.prewarmSubtitle(info, 1)
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(spawnCalls).toHaveLength(0)
  })
})