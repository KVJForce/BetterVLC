import http from 'node:http'
import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process'
import path from 'node:path'
import fs from 'node:fs'
import crypto from 'node:crypto'
import { binaryPath, cacheDir } from './config'
import { shouldCopyAudio, shouldCopyVideo, transcodeLevel } from './playbackPolicy'
import { detectHardwareEncoder, hardwareEncoderArgs, type HardwareEncoder } from './hwEncode'
import { getSource } from './registry'
import { TONEMAP_FILTERS } from './ffmpeg'
import { ensurePreview } from './previews'
import {
  BITMAP_SUBTITLE_CODECS,
  RoutePatterns,
  STREAM_TOKEN_PARAM,
  decodeStreamOptions,
  extensionOf,
  mimeForFile
} from '../shared/protocol'
import { parseRangeHeader } from '../shared/httpRange'
import type { MediaInfo, SubtitleTrackInfo } from '../shared/types'

/** What one ffmpeg attempt is allowed to use; failures at start shed features. */
interface Attempt {
  hardware: boolean
  tonemap: boolean
}

interface SubtitleEntry {
  path: string
  embedded?: { id: string; index: number }
}

/** Origins allowed to read stream bytes via CORS. */
export interface StreamServerOptions {
  /**
   * Page origins the renderer may run from. In development the renderer is
   * served by Vite (e.g. `http://localhost:5173`); packaged builds load from
   * `file://`, whose fetches carry the opaque origin `Origin: null`. The
   * session token is the primary defence; CORS is secondary.
   */
  allowedOrigins: string[]
}

export class StreamServer {
  private server: http.Server | null = null
  private port = 0
  private token = ''
  private allowedOrigins: string[] = []
  private children = new Set<ChildProcessWithoutNullStreams>()
  private externalSubtitles = new Map<string, SubtitleEntry>()
  private subtitleJobs = new Map<string, Promise<string>>()

  async start(options: StreamServerOptions): Promise<number> {
    if (this.server) return this.port
    // Per-session secret: a random page on the user's machine cannot guess
    // it, so it cannot read library bytes even though the server binds to
    // loopback. Regenerated on every launch.
    this.token = crypto.randomBytes(16).toString('hex')
    this.allowedOrigins = options.allowedOrigins
    this.server = http.createServer((req, res) => {
      this.handle(req, res).catch((error) => {
        console.error('Stream request failed', error)
        if (!res.headersSent) res.writeHead(500, { 'Content-Type': 'text/plain' })
        res.end('Playback error')
      })
    })
    await new Promise<void>((resolve, reject) => {
      this.server!.once('error', reject)
      this.server!.listen(0, '127.0.0.1', () => resolve())
    })
    const address = this.server.address()
    this.port = typeof address === 'object' && address ? address.port : 0
    return this.port
  }

  get baseUrl(): string {
    return `http://127.0.0.1:${this.port}`
  }

  get mediaToken(): string {
    return this.token
  }

  private async handle(req: http.IncomingMessage, res: http.ServerResponse): Promise<void> {
    const url = new URL(req.url ?? '/', this.baseUrl)

    // DNS-rebinding protection: only answers for the exact loopback Host.
    if (req.headers.host !== `127.0.0.1:${this.port}`) {
      res.writeHead(403, { 'Content-Type': 'text/plain' })
      res.end('Forbidden')
      return
    }

    // Session token: required on every route, in the query string because
    // <video>/<track> elements cannot set headers. Constant-time compare so
    // probing the token does not leak through response timing.
    const presented = url.searchParams.get(STREAM_TOKEN_PARAM) ?? ''
    const expected = Buffer.from(this.token)
    const given = Buffer.from(presented)
    const tokenOk =
      given.length === expected.length && crypto.timingSafeEqual(given, expected)
    if (!tokenOk) {
      res.writeHead(403, { 'Content-Type': 'text/plain' })
      res.end('Forbidden')
      return
    }

    // CORS: echo the real renderer origin instead of `*`. Dev serves from
    // the Vite origin; packaged builds are `file://` and send `Origin: null`.
    const origin = req.headers.origin
    if (typeof origin === 'string' && this.allowedOrigins.includes(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin)
      res.setHeader('Vary', 'Origin')
      res.setHeader('Access-Control-Allow-Headers', '*')
      res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS')
    }
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin')
    if (req.method === 'OPTIONS') {
      res.writeHead(204)
      res.end()
      return
    }

    const media = RoutePatterns.media.exec(url.pathname)
    if (media) {
      const info = getSource(decodeURIComponent(media[1]))
      if (!info || info.isStream) return notFound(res)
      return this.serveFile(req, res, info.path, mimeForFile(info.path))
    }

    const thumb = RoutePatterns.thumb.exec(url.pathname)
    if (thumb) {
      const name = path.basename(decodeURIComponent(thumb[1]))
      const file = path.join(cacheDir('thumbs'), name)
      if (!name.endsWith('.jpg') || !fs.existsSync(file)) return notFound(res)
      return this.serveFile(req, res, file, 'image/jpeg')
    }

    const preview = RoutePatterns.preview.exec(url.pathname)
    if (preview) {
      const info = getSource(decodeURIComponent(preview[1]))
      if (!info) return notFound(res)
      const file = await ensurePreview(info, Number(url.searchParams.get('t')) || 0)
      if (!file) return notFound(res)
      return this.serveFile(req, res, file, 'image/jpeg')
    }

    if (url.pathname === RoutePatterns.stream) {
      const id = url.searchParams.get('id') ?? ''
      const info = getSource(id)
      if (!info) return notFound(res)
      return this.streamMedia(req, res, info, url.searchParams)
    }

    const subtitle = RoutePatterns.subtitle.exec(url.pathname)
    if (subtitle) {
      const info = getSource(decodeURIComponent(subtitle[1]))
      if (!info) return notFound(res)
      return this.serveSubtitle(res, info, Number(subtitle[2]))
    }

    const external = RoutePatterns.externalSubtitle.exec(url.pathname)
    if (external) {
      const entry = this.externalSubtitles.get(decodeURIComponent(external[1]))
      if (!entry) return notFound(res)
      return this.serveSubtitleFile(res, entry.path)
    }

    notFound(res)
  }

  private serveFile(
    req: http.IncomingMessage,
    res: http.ServerResponse,
    file: string,
    type: string
  ): void {
    let stat: fs.Stats
    try {
      stat = fs.statSync(file)
    } catch {
      return notFound(res)
    }
    const size = stat.size
    const range = parseRangeHeader(req.headers.range, size)
    res.setHeader('Accept-Ranges', 'bytes')
    res.setHeader('Content-Type', type)
    if (range.mode === 'unsatisfiable') {
      res.writeHead(416, { 'Content-Range': `bytes */${size}` })
      res.end()
      return
    }
    if (range.mode === 'bytes') {
      const { start, end } = range
      res.writeHead(206, {
        'Content-Range': `bytes ${start}-${end}/${size}`,
        'Content-Length': end - start + 1
      })
      fs.createReadStream(file, { start, end }).pipe(res)
    } else {
      res.writeHead(200, { 'Content-Length': size })
      fs.createReadStream(file).pipe(res)
    }
  }

  private async streamMedia(
    req: http.IncomingMessage,
    res: http.ServerResponse,
    info: MediaInfo,
    params: URLSearchParams
  ): Promise<void> {
    const duration = info.duration || 0
    const {
      start,
      audio,
      maxHeight,
      deinterlace,
      hwDecode: hw,
      forceTranscode,
      keepMultichannel,
      hwEncode: hwEncodeSetting,
      burnSubtitle: burnRequest
    } = decodeStreamOptions(params, duration)
    const audioIndex = Math.min(Math.max(audio, 0), Math.max(info.audioTracks.length - 1, 0))

    const args = ['-hide_banner', '-loglevel', 'error']
    const inputSeek = start > 0 ? Math.max(0, start - 6) : 0
    if (inputSeek > 0) args.push('-ss', inputSeek.toFixed(3))
    if (info.isStream) {
      if (/^rtsp:/i.test(info.path)) args.push('-rtsp_transport', 'tcp')
      if (/^https?:/i.test(info.path)) {
        args.push(
          '-reconnect', '1',
          '-reconnect_streamed', '1',
          '-reconnect_delay_max', '5',
          '-user_agent', 'BetterVLC/1.0'
        )
      }
    }
    args.push('-i', info.path)
    if (start > 0 && !info.isStream) {
      const trim = start - inputSeek
      if (trim > 0.05) args.push('-ss', trim.toFixed(3))
    }

    const hasVideo = info.kind === 'video'
    const hasAudio = info.audioTracks.length > 0
    // Burn-in only applies to embedded bitmap subtitle streams; text tracks
    // keep using the VTT route and external tracks their own route.
    const burnTrack =
      hasVideo && burnRequest >= 0
        ? info.subtitleTracks.find(
            (t) => t.index === burnRequest && !t.external && BITMAP_SUBTITLE_CODECS.has(t.codec)
          )
        : undefined
    const burn = burnTrack !== undefined
    // Burning is a filter, so the video can never be copied in that mode.
    const videoCopy = hasVideo && !burn && shouldCopyVideo(info, { deinterlace, forceTranscode })

    // Hardware encoding (Auto): detection lists the encoders the bundled
    // ffmpeg ships and verifies one with a short test encode. Memoised.
    let hardware: HardwareEncoder | null = null
    if (hasVideo && !videoCopy && hwEncodeSetting) {
      hardware = await detectHardwareEncoder()
      if (hardware) console.log(`Hardware encoder available: ${hardware}`)
    }
    const level = (transcodeLevel(info, maxHeight) / 10).toFixed(1)
    // "Hardware acceleration": let ffmpeg decode on the GPU when it has to
    // decode at all. Frames come back to system memory for the filters.
    const hwDecode = hasVideo && !videoCopy && hw
    const tonemap = hasVideo && !videoCopy && Boolean(info.hdr)

    const encoderArgs = (useHardware: boolean): string[] => {
      if (videoCopy) return ['-c:v', 'copy']
      if (useHardware && hardware) {
        return [
          ...hardwareEncoderArgs(hardware),
          '-profile:v', 'high',
          '-level', level,
          '-g', '48',
          '-keyint_min', '48',
          '-pix_fmt', 'yuv420p'
        ]
      }
      return [
        '-c:v', 'libx264',
        '-preset', 'veryfast',
        '-crf', '21',
        '-profile:v', 'high',
        '-level', level,
        '-g', '48',
        '-keyint_min', '48',
        '-sc_threshold', '0',
        '-pix_fmt', 'yuv420p'
      ]
    }

    const audioMapArgs = hasAudio
      ? ['-map', `0:a:${Math.min(Math.max(audioIndex, 0), info.audioTracks.length - 1)}`]
      : []
    // Input only; the launcher assembles map + encoder + filters + tail so a
    // hardware failure can be retried with libx264 without rebuilding the
    // request.
    const headArgs = args.slice()

    const videoFilters = (tonemapped: boolean): string[] => {
      const filters: string[] = []
      if (!hasVideo || burn) return filters
      if (deinterlace) filters.push('yadif=deint=interlaced')
      if (!videoCopy) {
        filters.push(`scale=-2:'min(${maxHeight},ih)'`)
        // Tone-map after scaling so the float pipeline handles fewer pixels.
        if (tonemapped) filters.push(TONEMAP_FILTERS)
        else if (hw) filters.push('format=yuv420p')
      }
      return filters
    }
    // Subtitle graphics are positioned in source coordinates and the
    // overlay does not scale, so burn-in runs at the source resolution and
    // any scaling happens afterwards. HDR is tone-mapped before the overlay
    // so the subtitles keep their own colours.
    const burnGraph = (tonemapped: boolean): string | null => {
      if (!burnTrack) return null
      const prepare = [
        deinterlace ? 'yadif=deint=interlaced' : null,
        tonemapped ? TONEMAP_FILTERS : null
      ].filter(Boolean)
      return [
        `[0:v]${prepare.join(',') || 'null'}[v0]`,
        `[v0][0:s:${burnTrack.index}]overlay[v1]`,
        `[v1]scale=-2:'min(${maxHeight},ih)'${hw ? ',format=yuv420p' : ''}[vout]`
      ].join(';')
    }

    const tailArgs: string[] = []
    if (!hasVideo) tailArgs.push('-vn')
    if (hasAudio) {
      const track = info.audioTracks[audioIndex]
      // One shared decision (playbackPolicy): AAC-LC copies straight into
      // the fMP4 — matching the mp4a.40.2 codec the renderer declares —
      // anything else transcodes to AAC-LC 192k.
      const copyAudio = track
        ? shouldCopyAudio(track, { forceTranscode, keepMultichannel })
        : false
      if (copyAudio) {
        tailArgs.push('-c:a', 'copy')
      } else {
        tailArgs.push('-c:a', 'aac', '-b:a', '192k')
        if (!keepMultichannel) {
          tailArgs.push('-ac', '2')
        } else if (track && track.channels > 6) {
          // "Keep up to 5.1": clamp anything wider than 5.1 instead of
          // trusting the native encoder with 7.1+.
          tailArgs.push('-ac', '6')
        }
      }
    } else {
      tailArgs.push('-an')
    }
    tailArgs.push(
      '-movflags', '+frag_keyframe+empty_moov+default_base_moof',
      '-avoid_negative_ts', 'make_zero',
      '-f', 'mp4',
      'pipe:1'
    )

    res.writeHead(200, {
      'Content-Type': 'video/mp4',
      'Cache-Control': 'no-store',
      'X-Accel-Buffering': 'no'
    })

    // Most capable first. GPU decode/encode is dropped before tone-mapping,
    // which only goes if the source's colour tags cannot be converted.
    const attempts: Attempt[] = [{ hardware: hwDecode || hardware !== null, tonemap }]
    if (attempts[0].hardware) attempts.push({ hardware: false, tonemap })
    if (tonemap) attempts.push({ hardware: false, tonemap: false })

    let aborted = false
    const launch = (attempt: number): void => {
      const { hardware: useHardware, tonemap: tonemapped } = attempts[attempt]
      const encoder = hasVideo ? encoderArgs(useHardware) : []
      const graph = burnGraph(tonemapped)
      const filters = videoFilters(tonemapped)
      const videoPart: string[] = !hasVideo
        ? []
        : graph
          ? ['-filter_complex', graph, '-map', '[vout]']
          : [
              '-map', '0:v:0',
              ...(!videoCopy && filters.length ? ['-vf', filters.join(',')] : [])
            ]
      const spawnArgs = [
        ...headArgs.slice(0, 3),
        // Input option: must precede -i.
        ...(useHardware && hwDecode ? ['-hwaccel', 'auto'] : []),
        ...headArgs.slice(3),
        ...videoPart,
        ...audioMapArgs,
        '-sn', '-dn', '-map_metadata', '-1',
        ...encoder,
        ...tailArgs
      ]
      const child = spawn(binaryPath('ffmpeg'), spawnArgs, { windowsHide: true })
      this.children.add(child)
      let stderr = ''
      let bytes = 0
      child.stdout.on('data', (d) => {
        bytes += d.length
      })
      // The close handler ends the response; ending it here would leave a
      // retry with nothing to write to.
      child.stdout.pipe(res, { end: false })
      child.stderr.on('data', (d) => {
        stderr += d.toString()
        if (stderr.length > 8000) stderr = stderr.slice(-8000)
      })
      child.on('error', () => {
        this.children.delete(child)
        if (!res.writableEnded && !res.destroyed) res.destroy()
      })
      child.on('close', (code) => {
        this.children.delete(child)
        // Died at start (no bytes, non-zero exit, client still connected):
        // retry with the next, less demanding set of features.
        if (attempt + 1 < attempts.length && code !== 0 && bytes === 0 && !aborted) {
          console.warn('ffmpeg failed at start; retrying:', stderr.trim().split('\n').slice(-2).join(' | '))
          launch(attempt + 1)
          return
        }
        if (code !== 0 && stderr.trim()) console.warn('ffmpeg stream ended:', stderr.trim().split('\n').slice(-3).join(' | '))
        if (!res.writableEnded) res.end()
      })
      const abort = () => {
        aborted = true
        if (!child.killed) child.kill('SIGKILL')
      }
      req.on('close', abort)
      res.on('close', abort)
    }
    launch(0)
  }

  registerExternalSubtitle(file: string): { token: string; name: string } {
    const resolved = path.resolve(file)
    if (!fs.existsSync(resolved)) throw new Error('Subtitle file not found')
    const token = crypto.randomBytes(8).toString('hex')
    this.externalSubtitles.set(token, { path: resolved })
    return { token, name: path.basename(resolved) }
  }

  private async serveSubtitle(
    res: http.ServerResponse,
    info: MediaInfo,
    trackIndex: number
  ): Promise<void> {
    const track = info.subtitleTracks.find((t) => t.index === trackIndex)
    if (!track) return notFound(res)
    if (track.external && track.token) {
      const entry = this.externalSubtitles.get(track.token)
      if (!entry) return notFound(res)
      return this.serveSubtitleFile(res, entry.path)
    }
    if (info.isStream) {
      res.writeHead(400, { 'Content-Type': 'text/plain' })
      res.end('Embedded subtitles are not available for live streams')
      return
    }
    if (BITMAP_SUBTITLE_CODECS.has(track.codec)) {
      res.writeHead(415, { 'Content-Type': 'text/plain' })
      res.end('Bitmap subtitles cannot be converted to text')
      return
    }

    try {
      const cacheFile = await this.ensureSubtitleVtt(info, track)
      this.serveFile({ headers: {} } as http.IncomingMessage, res, cacheFile, 'text/vtt; charset=utf-8')
    } catch {
      res.writeHead(500, { 'Content-Type': 'text/plain' })
      res.end('Could not extract subtitles')
    }
  }

  /**
   * WebVTT cache for an embedded text track. Extraction is demux-bound and
   * scales with the whole file (measured: ~0.2 s for a 28 MB MKV, ~5 s for
   * 1.1 GB), so it runs once per track per file version and is kept across
   * sessions. Concurrent callers share one ffmpeg job.
   */
  private ensureSubtitleVtt(info: MediaInfo, track: SubtitleTrackInfo): Promise<string> {
    const cacheKey = `${info.id}-${track.index}-${info.mtime}-${info.size}.vtt`
    const cacheFile = path.join(cacheDir('subs'), cacheKey)
    if (fs.existsSync(cacheFile)) return Promise.resolve(cacheFile)
    let job = this.subtitleJobs.get(cacheFile)
    if (!job) {
      // Write to a temporary name and rename into place: a failed run must
      // never leave a truncated .vtt behind for the next request to serve.
      const tmpFile = `${cacheFile}.${process.pid}.${Date.now()}.part`
      job = new Promise<string>((resolve, reject) => {
        const args = [
          '-hide_banner', '-loglevel', 'error', '-y',
          '-i', info.path,
          '-map', `0:s:${track.index}`,
          '-f', 'webvtt',
          tmpFile
        ]
        const child = spawn(binaryPath('ffmpeg'), args, { windowsHide: true })
        let err = ''
        child.stderr.on('data', (d) => (err += d.toString()))
        const discard = (): void => {
          fs.rmSync(tmpFile, { force: true })
        }
        child.on('error', (error) => {
          discard()
          reject(error)
        })
        child.on('close', (code) => {
          if (code === 0 && fs.existsSync(tmpFile)) {
            try {
              fs.renameSync(tmpFile, cacheFile)
              resolve(cacheFile)
            } catch {
              discard()
              reject(new Error(err.trim() || 'Could not extract subtitles'))
            }
            return
          }
          discard()
          reject(new Error(err.trim() || 'Could not extract subtitles'))
        })
      }).finally(() => this.subtitleJobs.delete(cacheFile))
      this.subtitleJobs.set(cacheFile, job)
    }
    return job
  }

  /** Fire-and-forget extraction warm-up; failures are silent by design. */
  prewarmSubtitle(info: MediaInfo, trackIndex: number): void {
    const track = info.subtitleTracks.find((t) => t.index === trackIndex)
    if (!track || track.external || info.isStream) return
    if (BITMAP_SUBTITLE_CODECS.has(track.codec)) return
    void this.ensureSubtitleVtt(info, track).catch(() => {})
  }

  private async serveSubtitleFile(res: http.ServerResponse, file: string): Promise<void> {
    const extName = extensionOf(file)
    if (extName === 'vtt') {
      return this.serveFile({ headers: {} } as http.IncomingMessage, res, file, 'text/vtt; charset=utf-8')
    }
    const stat = fs.statSync(file)
    const key = crypto
      .createHash('sha1')
      .update(`${file}:${stat.mtimeMs}:${stat.size}`)
      .digest('hex')
      .slice(0, 16)
    const cacheFile = path.join(cacheDir('subs'), `${key}.vtt`)
    if (!fs.existsSync(cacheFile)) {
      try {
        await new Promise<void>((resolve, reject) => {
          const child = spawn(
            binaryPath('ffmpeg'),
            ['-hide_banner', '-loglevel', 'error', '-y', '-i', file, '-f', 'webvtt', cacheFile],
            { windowsHide: true }
          )
          let err = ''
          child.stderr.on('data', (d) => (err += d.toString()))
          child.on('error', reject)
          child.on('close', (code) => (code === 0 ? resolve() : reject(new Error(err || 'Subtitle conversion failed'))))
        })
      } catch {
        res.writeHead(500, { 'Content-Type': 'text/plain' })
        res.end('Could not convert subtitles')
        return
      }
    }
    this.serveFile({ headers: {} } as http.IncomingMessage, res, cacheFile, 'text/vtt; charset=utf-8')
  }

  async stop(): Promise<void> {
    for (const child of this.children) child.kill('SIGKILL')
    this.children.clear()
    if (this.server) {
      await new Promise<void>((resolve) => this.server!.close(() => resolve()))
      this.server = null
    }
  }
}

function notFound(res: http.ServerResponse): void {
  res.writeHead(404, { 'Content-Type': 'text/plain' })
  res.end('Not found')
}
