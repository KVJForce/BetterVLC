import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest'
import { EventEmitter } from 'node:events'
import { PassThrough } from 'node:stream'
import http from 'node:http'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'bettervlc-hwfallback-'))
process.env.TMP_BETTERVLC_DIR = tmp

vi.mock('electron', () => ({
  app: {
    isPackaged: false,
    getAppPath: () => process.cwd(),
    getPath: () => process.env.TMP_BETTERVLC_DIR
  }
}))

// Detection always "finds" NVENC on this machine; the spawn mock below makes
// it fail at start so the libx264 fallback must kick in.
vi.mock('../src/main/hwEncode', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/main/hwEncode')>()
  return {
    ...actual,
    detectHardwareEncoder: () => Promise.resolve('h264_nvenc')
  }
})

const spawnMock = vi.hoisted(() => vi.fn())
vi.mock('node:child_process', () => ({
  spawn: (...args: unknown[]) => spawnMock(...args)
}))

const { StreamServer } = await import('../src/main/streamServer')
const { rememberSource, getSource } = await import('../src/main/registry')
const { sourceId } = await import('../src/main/probe')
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

// Recorded spawn argument lists, in order.
const spawnCalls: string[][] = []

function fakeVideoInfo(file: string): MediaInfo {
  return {
    id: sourceId(file),
    path: file,
    name: 'clip.avi',
    title: 'clip',
    kind: 'video',
    isStream: false,
    duration: 10,
    size: 1024,
    bitrate: 1000,
    container: 'avi',
    formatLong: 'AVI',
    width: 640,
    height: 480,
    videoCodec: 'mpeg4',
    hdr: false,
    audioTracks: [],
    subtitleTracks: [],
    chapters: [],
    nativePlayable: false,
    mseMime: 'video/mp4; codecs="avc1.640029"',
    videoCopy: false,
    codecString: 'avc1.640029',
    mtime: 0,
    addedAt: 0
  }
}

let server: InstanceType<typeof StreamServer>
let token = ''
let port = 0

beforeAll(async () => {
  spawnMock.mockImplementation(((_binary: string, args: string[]) => {
    spawnCalls.push(args)
    const child = new FakeChild()
    const isHardware = args.includes('h264_nvenc')
    queueMicrotask(() => {
      if (isHardware) {
        // Fail at start: no bytes, non-zero exit. A real child closes its
        // stdout before it reports the exit code.
        child.stdout.end()
        setImmediate(() => child.emit('close', 1))
        return
      }
      // Software retry succeeds and emits a little data.
      child.stdout.write(Buffer.from('fmp4-bytes'))
      child.stdout.end()
      setImmediate(() => child.emit('close', 0))
    })
    return child
  }) as never)

  const info = fakeVideoInfo(path.join(tmp, 'clip.avi'))
  rememberSource(info)
  expect(getSource(info.id)).toBeTruthy()

  server = new StreamServer()
  port = await server.start({ allowedOrigins: [] })
  token = server.mediaToken
})

afterAll(async () => {
  await server.stop()
  fs.rmSync(tmp, { recursive: true, force: true })
})

function getStream(id: string): Promise<{ status: number; body: Buffer }> {
  return new Promise((resolve, reject) => {
    const req = http.request(
      { host: '127.0.0.1', port, path: `/stream?id=${id}&k=${token}` },
      (res) => {
        const chunks: Buffer[] = []
        res.on('data', (d) => chunks.push(d))
        res.on('end', () =>
          resolve({ status: res.statusCode ?? 0, body: Buffer.concat(chunks) })
        )
      }
    )
    req.on('error', reject)
    req.end()
  })
}

describe('streamMedia hardware fallback', () => {
  it('retries with libx264 when the hardware encoder dies at start', async () => {
    spawnCalls.length = 0
    const info = getSource(sourceId(path.join(tmp, 'clip.avi')))!
    const res = await getStream(info.id)
    expect(res.status).toBe(200)
    expect(res.body.toString()).toBe('fmp4-bytes')
    expect(spawnCalls).toHaveLength(2)
    expect(spawnCalls[0]).toContain('h264_nvenc')
    expect(spawnCalls[1]).toContain('libx264')
    // The retry must not carry hardware-only arguments.
    expect(spawnCalls[1]).not.toContain('-cq')
  })
})

describe('streamMedia HDR and GPU decoding', () => {
  it('tone-maps HDR and asks for GPU decoding, shedding the GPU first', async () => {
    spawnCalls.length = 0
    const info = { ...fakeVideoInfo(path.join(tmp, 'hdr.mkv')), hdr: true }
    rememberSource(info)
    await getStream(info.id)
    const [first, second] = spawnCalls
    expect(first[first.indexOf('-hwaccel') + 1]).toBe('auto')
    expect(first.indexOf('-hwaccel')).toBeLessThan(first.indexOf('-i'))
    expect(first[first.indexOf('-vf') + 1]).toContain('tonemap=')
    expect(second).not.toContain('-hwaccel')
    expect(second[second.indexOf('-vf') + 1]).toContain('tonemap=')
  })
})
