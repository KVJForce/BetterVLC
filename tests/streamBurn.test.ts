import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest'
import { EventEmitter } from 'node:events'
import { PassThrough } from 'node:stream'
import http from 'node:http'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'bettervlc-burn-'))
process.env.TMP_BETTERVLC_DIR = tmp

vi.mock('electron', () => ({
  app: {
    isPackaged: false,
    getAppPath: () => process.cwd(),
    getPath: () => process.env.TMP_BETTERVLC_DIR
  }
}))

// Keep detection out of the picture: no hardware encoder, so transcodes run
// through libx264 and the burn graph is the only filter_complex in play.
vi.mock('../src/main/hwEncode', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/main/hwEncode')>()
  return {
    ...actual,
    detectHardwareEncoder: () => Promise.resolve(null)
  }
})

const spawnMock = vi.hoisted(() => vi.fn())
vi.mock('node:child_process', () => ({
  spawn: (...args: unknown[]) => spawnMock(...args)
}))

const { StreamServer } = await import('../src/main/streamServer')
const { rememberSource } = await import('../src/main/registry')
const { sourceId } = await import('../src/main/probe')
import type { MediaInfo, SubtitleTrackInfo } from '../src/shared/types'

class FakeChild extends EventEmitter {
  stdout = new PassThrough()
  stderr = new PassThrough()
  killed = false
  kill(): boolean {
    this.killed = true
    return true
  }
}

const spawnCalls: string[][] = []

function fakeInfo(file: string, subtitleTracks: SubtitleTrackInfo[]): MediaInfo {
  return {
    id: sourceId(file),
    path: file,
    name: 'clip.mkv',
    title: 'clip',
    kind: 'video',
    isStream: false,
    duration: 10,
    size: 1024,
    bitrate: 1000,
    container: 'mkv',
    formatLong: 'Matroska',
    width: 1920,
    height: 1080,
    videoCodec: 'h264',
    hdr: false,
    audioTracks: [],
    subtitleTracks,
    chapters: [],
    nativePlayable: false,
    mseMime: 'video/mp4; codecs="avc1.640029"',
    videoCopy: true,
    codecString: 'avc1.640029',
    mtime: 0,
    addedAt: 0
  }
}

let server: InstanceType<typeof StreamServer>
let token = ''
let port = 0
let pgsId = ''
let textId = ''

beforeAll(async () => {
  spawnMock.mockImplementation(((_binary: string, args: string[]) => {
    spawnCalls.push(args)
    const child = new FakeChild()
    queueMicrotask(() => {
      child.stdout.write(Buffer.from('fmp4-bytes'))
      child.emit('close', 0)
    })
    return child
  }) as never)

  rememberSource(fakeInfo(path.join(tmp, 'pgs.mkv'), [
    { index: 0, codec: 'hdmv_pgs_subtitle', forced: false, default: false }
  ]))
  rememberSource(fakeInfo(path.join(tmp, 'text.mkv'), [
    { index: 0, codec: 'subrip', forced: false, default: false }
  ]))
  pgsId = sourceId(path.join(tmp, 'pgs.mkv'))
  textId = sourceId(path.join(tmp, 'text.mkv'))

  server = new StreamServer()
  port = await server.start({ allowedOrigins: [] })
  token = server.mediaToken
})

afterAll(async () => {
  await server.stop()
  fs.rmSync(tmp, { recursive: true, force: true })
})

function getStream(id: string, query = ''): Promise<void> {
  return new Promise((resolve, reject) => {
    const req = http.request(
      { host: '127.0.0.1', port, path: `/stream?id=${id}&k=${token}${query}` },
      (res) => {
        res.resume()
        res.on('end', () => resolve())
      }
    )
    req.on('error', reject)
    req.end()
  })
}

describe('streamMedia bitmap subtitle burn-in', () => {
  it('builds an overlay filter graph instead of copying the video', async () => {
    spawnCalls.length = 0
    await getStream(pgsId, '&sb=0')
    expect(spawnCalls).toHaveLength(1)
    const args = spawnCalls[0]
    const fcIndex = args.indexOf('-filter_complex')
    expect(fcIndex).toBeGreaterThanOrEqual(0)
    const graph = args[fcIndex + 1]
    expect(graph).toContain('[0:s:0]overlay')
    expect(graph).toContain('[vout]')
    // Scaling must happen after the overlay (source coordinates).
    expect(graph.indexOf('overlay')).toBeLessThan(graph.indexOf('scale='))
    expect(args).toContain('-map')
    expect(args[args.indexOf('-map') + 1]).toBe('[vout]')
    // Burn-in forces a re-encode even though the source would copy.
    expect(args).not.toContain('copy')
    expect(args[args.indexOf('-c:v') + 1]).toBe('libx264')
  })

  it('ignores sb for text tracks and keeps the copy path', async () => {
    spawnCalls.length = 0
    await getStream(textId, '&sb=0')
    expect(spawnCalls).toHaveLength(1)
    const args = spawnCalls[0]
    expect(args).not.toContain('-filter_complex')
    expect(args).not.toContain('-vf')
    expect(args[args.indexOf('-c:v') + 1]).toBe('copy')
  })

  it('keeps the plain pipeline when no subtitle is requested', async () => {
    spawnCalls.length = 0
    await getStream(pgsId)
    expect(spawnCalls).toHaveLength(1)
    const args = spawnCalls[0]
    expect(args).not.toContain('-filter_complex')
    expect(args[args.indexOf('-c:v') + 1]).toBe('copy')
  })
})