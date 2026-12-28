import { describe, it, expect } from 'vitest'
import {
  extensionOf,
  mimeForFile,
  clampMaxHeight,
  encodeStreamOptions,
  decodeStreamOptions,
  withStreamToken,
  Routes,
  RoutePatterns,
  STREAM_TOKEN_PARAM,
  STREAM_MIN_HEIGHT,
  STREAM_MAX_HEIGHT,
  STREAM_DEFAULT_HEIGHT,
  BITMAP_SUBTITLE_CODECS,
  NATIVE_VIDEO_CODECS,
  NATIVE_AUDIO_CODECS,
  NATIVE_AUDIO_ONLY_CODECS,
  NATIVE_VIDEO_EXTENSIONS,
  NATIVE_AUDIO_EXTENSIONS,
  MIME_BY_EXT
} from '../src/shared/protocol'

describe('extensionOf', () => {
  it('extracts a simple lowercase extension', () => {
    expect(extensionOf('movie.mp4')).toBe('mp4')
  })

  it('lowercases the extension', () => {
    expect(extensionOf('movie.MP4')).toBe('mp4')
    expect(extensionOf('movie.MkV')).toBe('mkv')
  })

  it('handles Windows backslash paths', () => {
    expect(extensionOf('C:\\Videos\\movie.mkv')).toBe('mkv')
  })

  it('handles forward slash paths', () => {
    expect(extensionOf('/home/user/movie.avi')).toBe('avi')
  })

  it('picks the later of slash and dot separators (dot in directory name is ignored)', () => {
    // The dot is inside the directory component; the last slash comes after it.
    expect(extensionOf('dir.v1/movie')).toBe('')
    // Extension after the last slash wins.
    expect(extensionOf('dir.v1/movie.txt')).toBe('txt')
  })

  it('strips query strings and fragments before looking for the dot', () => {
    expect(extensionOf('movie.mp4?token=abc&x=1')).toBe('mp4')
    expect(extensionOf('movie.mp4#section')).toBe('mp4')
    expect(extensionOf('movie?ext=txt')).toBe('')
    expect(extensionOf('movie#file.mp4')).toBe('')
  })

  it('returns empty string when there is no extension', () => {
    expect(extensionOf('movie')).toBe('')
    expect(extensionOf('movie.')).toBe('')
  })

  it('treats dotfiles as extensions of the bare name', () => {
    // ".gitignore" has a dot at index 0 and no slash before it, so the code
    // returns the whole name after the dot — documents current behaviour.
    expect(extensionOf('.gitignore')).toBe('gitignore')
    expect(extensionOf('dir/.hidden')).toBe('hidden')
  })

  it('handles the empty string', () => {
    expect(extensionOf('')).toBe('')
  })
})

describe('mimeForFile', () => {
  it('maps known extensions from MIME_BY_EXT', () => {
    expect(mimeForFile('a.mp4')).toBe('video/mp4')
    expect(mimeForFile('a.m4v')).toBe('video/mp4')
    expect(mimeForFile('a.mov')).toBe('video/quicktime')
    expect(mimeForFile('a.webm')).toBe('video/webm')
    expect(mimeForFile('a.mkv')).toBe('video/x-matroska')
    expect(mimeForFile('a.avi')).toBe('video/x-msvideo')
    expect(mimeForFile('a.mp3')).toBe('audio/mpeg')
    expect(mimeForFile('a.flac')).toBe('audio/flac')
    expect(mimeForFile('a.wav')).toBe('audio/wav')
    expect(mimeForFile('a.m4a')).toBe('audio/mp4')
    expect(mimeForFile('a.ogg')).toBe('audio/ogg')
    expect(mimeForFile('a.opus')).toBe('audio/ogg')
  })

  it('falls back to video/mp4 for unknown extensions with kind=video', () => {
    expect(mimeForFile('movie.ts', 'video')).toBe('video/mp4')
  })

  it('falls back to audio/mpeg for unknown extensions with kind=audio', () => {
    expect(mimeForFile('song.wma', 'audio')).toBe('audio/mpeg')
  })

  it('falls back to application/octet-stream without a kind', () => {
    expect(mimeForFile('movie.ts')).toBe('application/octet-stream')
    expect(mimeForFile('movie.ts', undefined)).toBe('application/octet-stream')
  })

  it('known extension wins even when kind is given', () => {
    expect(mimeForFile('movie.mp4', 'audio')).toBe('video/mp4')
  })
})

describe('clampMaxHeight', () => {
  it('returns values within the min/max range unchanged', () => {
    expect(clampMaxHeight(480)).toBe(480)
    expect(clampMaxHeight(1080)).toBe(1080)
  })

  it('clamps values below the minimum to STREAM_MIN_HEIGHT (240)', () => {
    expect(clampMaxHeight(100)).toBe(STREAM_MIN_HEIGHT)
    expect(clampMaxHeight(1)).toBe(240)
  })

  it('clamps values above the maximum to STREAM_MAX_HEIGHT (2160)', () => {
    expect(clampMaxHeight(4000)).toBe(STREAM_MAX_HEIGHT)
    expect(clampMaxHeight(99999)).toBe(2160)
  })

  it('defaults to STREAM_DEFAULT_HEIGHT (1080) for null/undefined/0/NaN/negative/abc', () => {
    expect(clampMaxHeight(null)).toBe(STREAM_DEFAULT_HEIGHT)
    expect(clampMaxHeight(undefined)).toBe(STREAM_DEFAULT_HEIGHT)
    expect(clampMaxHeight(0)).toBe(1080)
    expect(clampMaxHeight(NaN)).toBe(1080)
    expect(clampMaxHeight(-5)).toBe(1080)
    expect(clampMaxHeight('abc')).toBe(1080)
  })

  it('coerces string numbers', () => {
    expect(clampMaxHeight('720')).toBe(720)
    expect(clampMaxHeight('100')).toBe(240)
    expect(clampMaxHeight('5000')).toBe(2160)
  })
})

describe('encodeStreamOptions', () => {
  it('encodes all defaults', () => {
    const params = new URLSearchParams(encodeStreamOptions('abc'))
    expect(params.get('id')).toBe('abc')
    expect(params.get('t')).toBe('0.000')
    expect(params.get('a')).toBe('0')
    expect(params.get('mh')).toBe('1080')
    expect(params.get('di')).toBe('0')
    expect(params.get('hw')).toBe('1')
    expect(params.has('tc')).toBe(false)
    expect(params.has('ml')).toBe(false)
  })

  it('encodes every field when set', () => {
    const q = encodeStreamOptions('id1', {
      start: 12.5,
      audio: 2,
      maxHeight: 720,
      deinterlace: true,
      hwDecode: false,
      forceTranscode: true,
      keepMultichannel: true
    })
    const params = new URLSearchParams(q)
    expect(params.get('id')).toBe('id1')
    expect(params.get('t')).toBe('12.500')
    expect(params.get('a')).toBe('2')
    expect(params.get('mh')).toBe('720')
    expect(params.get('di')).toBe('1')
    expect(params.get('hw')).toBe('0')
    expect(params.get('tc')).toBe('1')
    // keepMultichannel travels as the `ml=1` param.
    expect(params.get('ml')).toBe('1')
  })

  it('clamps a negative start to 0', () => {
    const params = new URLSearchParams(encodeStreamOptions('x', { start: -10 }))
    expect(params.get('t')).toBe('0.000')
  })

  it('floors and clamps negative audio', () => {
    const params = new URLSearchParams(encodeStreamOptions('x', { audio: 2.9 }))
    expect(params.get('a')).toBe('2')
    const params2 = new URLSearchParams(encodeStreamOptions('x', { audio: -3 }))
    expect(params2.get('a')).toBe('0')
  })

  it('treats NaN start/audio as 0', () => {
    const params = new URLSearchParams(encodeStreamOptions('x', { start: NaN, audio: NaN }))
    expect(params.get('t')).toBe('0.000')
    expect(params.get('a')).toBe('0')
  })
})

describe('decodeStreamOptions', () => {
  function encodeAndDecode(
    options: Parameters<typeof encodeStreamOptions>[1],
    duration = 0
  ): ReturnType<typeof decodeStreamOptions> {
    return decodeStreamOptions(new URLSearchParams(encodeStreamOptions('id', options)), duration)
  }

  it('round-trips all fields', () => {
    // duration must be large enough that the start clamp does not kick in.
    const decoded = encodeAndDecode(
      {
        start: 10,
        audio: 3,
        maxHeight: 480,
        deinterlace: true,
        hwDecode: false,
        forceTranscode: true,
        keepMultichannel: true,
        hwEncode: false,
        burnSubtitle: 2
      },
      1000
    )
    expect(decoded).toEqual({
      start: 10,
      audio: 3,
      maxHeight: 480,
      deinterlace: true,
      hwDecode: false,
      forceTranscode: true,
      keepMultichannel: true,
      hwEncode: false,
      burnSubtitle: 2
    })
  })

  it('defaults burnSubtitle to -1 and omits the sb param when unset', () => {
    expect(decodeStreamOptions(new URLSearchParams('id=x')).burnSubtitle).toBe(-1)
    const query = encodeStreamOptions('id', {})
    expect(new URLSearchParams(query).get('sb')).toBeNull()
    expect(encodeAndDecode({}).burnSubtitle).toBe(-1)
    expect(encodeAndDecode({ burnSubtitle: -1 }).burnSubtitle).toBe(-1)
    expect(encodeAndDecode({ burnSubtitle: 0 }).burnSubtitle).toBe(0)
  })

  it('defaults hwEncode to auto (true) when the param is absent', () => {
    expect(decodeStreamOptions(new URLSearchParams('id=x')).hwEncode).toBe(true)
    expect(encodeAndDecode({}).hwEncode).toBe(true)
    expect(encodeAndDecode({ hwEncode: false }).hwEncode).toBe(false)
  })

  it('clamps start to duration-0.25 when duration > 0', () => {
    const params = new URLSearchParams('id=x&t=500')
    const decoded = decodeStreamOptions(params, 100)
    expect(decoded.start).toBeCloseTo(99.75, 6)
  })

  it('keeps start when it is within duration', () => {
    const params = new URLSearchParams('id=x&t=42')
    expect(decodeStreamOptions(params, 100).start).toBe(42)
  })

  it('forces start to 0 when duration <= 0', () => {
    const params = new URLSearchParams('id=x&t=42')
    expect(decodeStreamOptions(params, 0).start).toBe(0)
    expect(decodeStreamOptions(params, -5).start).toBe(0)
    expect(decodeStreamOptions(params).start).toBe(0)
  })

  it('clamps negative requested start to 0', () => {
    const params = new URLSearchParams('id=x&t=-30')
    expect(decodeStreamOptions(params, 100).start).toBe(0)
  })

  it('clamps start to 0 when duration is between 0 and 0.25', () => {
    const params = new URLSearchParams('id=x&t=10')
    expect(decodeStreamOptions(params, 0.1).start).toBe(0)
  })

  it('floors audio at 0 and rounds down fractions', () => {
    const params = new URLSearchParams('id=x&a=-2.5')
    expect(decodeStreamOptions(params).audio).toBe(0)
    const params2 = new URLSearchParams('id=x&a=2.9')
    expect(decodeStreamOptions(params2).audio).toBe(2)
  })

  it('defaults hwDecode to true unless hw=0', () => {
    expect(decodeStreamOptions(new URLSearchParams('id=x')).hwDecode).toBe(true)
    expect(decodeStreamOptions(new URLSearchParams('id=x&hw=1')).hwDecode).toBe(true)
    expect(decodeStreamOptions(new URLSearchParams('id=x&hw=0')).hwDecode).toBe(false)
    expect(decodeStreamOptions(new URLSearchParams('id=x&hw=abc')).hwDecode).toBe(true)
  })

  it('treats forceTranscode as true only for tc=1', () => {
    expect(decodeStreamOptions(new URLSearchParams('id=x')).forceTranscode).toBe(false)
    expect(decodeStreamOptions(new URLSearchParams('id=x&tc=1')).forceTranscode).toBe(true)
    expect(decodeStreamOptions(new URLSearchParams('id=x&tc=0')).forceTranscode).toBe(false)
  })

  it('reads keepMultichannel only from ml=1', () => {
    expect(decodeStreamOptions(new URLSearchParams('id=x')).keepMultichannel).toBe(false)
    expect(decodeStreamOptions(new URLSearchParams('id=x&ml=1')).keepMultichannel).toBe(true)
    expect(decodeStreamOptions(new URLSearchParams('id=x&ml=0')).keepMultichannel).toBe(false)
  })
})

describe('withStreamToken', () => {
  it('returns the route unchanged for an empty token', () => {
    expect(withStreamToken('/media/abc', '')).toBe('/media/abc')
  })

  it('appends k=<token> with ? when there is no query', () => {
    expect(withStreamToken('/media/abc', 'tok')).toBe('/media/abc?k=tok')
  })

  it('appends &k=<token> when a query already exists', () => {
    expect(withStreamToken('/stream?id=x&t=0.000', 'tok')).toBe('/stream?id=x&t=0.000&k=tok')
  })

  it('URL-encodes the token', () => {
    expect(withStreamToken('/media/abc', 'a b&c=d')).toBe(`/media/abc?k=${encodeURIComponent('a b&c=d')}`)
  })
})

describe('Routes and RoutePatterns', () => {
  it('STREAM_TOKEN_PARAM is k', () => {
    expect(STREAM_TOKEN_PARAM).toBe('k')
  })

  it('Routes.media output matches RoutePatterns.media', () => {
    const url = Routes.media('my video/id')
    const match = RoutePatterns.media.exec(url)
    expect(match).not.toBeNull()
    expect(decodeURIComponent(match![1]!)).toBe('my video/id')
  })

  it('Routes.thumb output matches RoutePatterns.thumb', () => {
    const url = Routes.thumb('thumb name.png')
    const match = RoutePatterns.thumb.exec(url)
    expect(match).not.toBeNull()
    expect(decodeURIComponent(match![1]!)).toBe('thumb name.png')
  })

  it('Routes.subtitle output matches RoutePatterns.subtitle', () => {
    const url = Routes.subtitle('vid1', 2)
    const match = RoutePatterns.subtitle.exec(url)
    expect(match).not.toBeNull()
    expect(decodeURIComponent(match![1]!)).toBe('vid1')
    expect(match![2]).toBe('2')
  })

  it('Routes.externalSubtitle output matches RoutePatterns.externalSubtitle', () => {
    const url = Routes.externalSubtitle('sub tok')
    const match = RoutePatterns.externalSubtitle.exec(url)
    expect(match).not.toBeNull()
    expect(decodeURIComponent(match![1]!)).toBe('sub tok')
  })

  it('Routes.stream starts with the RoutePatterns.stream prefix', () => {
    const url = Routes.stream('vid1', { start: 5 })
    expect(url.startsWith(RoutePatterns.stream)).toBe(true)
    const [path, query] = url.split('?')
    expect(path).toBe('/stream')
    expect(new URLSearchParams(query!).get('id')).toBe('vid1')
  })

  it('adds k=<token> to tokenless routes', () => {
    expect(Routes.media('v', 'tok')).toContain('k=tok')
    expect(Routes.thumb('t.png', 'tok')).toContain('k=tok')
    expect(Routes.subtitle('v', 1, 'tok')).toContain('k=tok')
    expect(Routes.externalSubtitle('s', 'tok')).toContain('k=tok')
  })

  it('uses &k= on the stream route, which already carries a query', () => {
    const url = Routes.stream('v', undefined, 'tok')
    expect(url).toContain('?id=v')
    expect(url).toContain('&k=tok')
  })

  it('omits the k param entirely when no token is given', () => {
    for (const url of [
      Routes.media('v'),
      Routes.thumb('t.png'),
      Routes.stream('v'),
      Routes.subtitle('v', 0),
      Routes.externalSubtitle('s')
    ]) {
      expect(url).not.toMatch(/[?&]k=/)
    }
  })
})

describe('codec and extension tables', () => {
  it('BITMAP_SUBTITLE_CODECS contains the bitmap subtitle codecs', () => {
    for (const codec of ['hdmv_pgs_subtitle', 'dvd_subtitle', 'dvb_subtitle', 'xsub']) {
      expect(BITMAP_SUBTITLE_CODECS.has(codec)).toBe(true)
    }
  })

  it('NATIVE_VIDEO_CODECS membership spot checks', () => {
    expect(NATIVE_VIDEO_CODECS.has('h264')).toBe(true)
    expect(NATIVE_VIDEO_CODECS.has('vp9')).toBe(true)
    expect(NATIVE_VIDEO_CODECS.has('av1')).toBe(true)
    expect(NATIVE_VIDEO_CODECS.has('hevc')).toBe(false)
  })

  it('NATIVE_AUDIO_CODECS membership spot checks', () => {
    expect(NATIVE_AUDIO_CODECS.has('aac')).toBe(true)
    expect(NATIVE_AUDIO_CODECS.has('opus')).toBe(true)
    expect(NATIVE_AUDIO_CODECS.has('flac')).toBe(false)
  })

  it('NATIVE_AUDIO_ONLY_CODECS membership spot checks', () => {
    expect(NATIVE_AUDIO_ONLY_CODECS.has('pcm_s16le')).toBe(true)
    expect(NATIVE_AUDIO_ONLY_CODECS.has('mp3')).toBe(true)
    expect(NATIVE_AUDIO_ONLY_CODECS.has('aac')).toBe(true)
    expect(NATIVE_AUDIO_ONLY_CODECS.has('h264')).toBe(false)
  })

  it('NATIVE_VIDEO_EXTENSIONS membership spot checks', () => {
    expect(NATIVE_VIDEO_EXTENSIONS.has('mp4')).toBe(true)
    expect(NATIVE_VIDEO_EXTENSIONS.has('webm')).toBe(true)
    expect(NATIVE_VIDEO_EXTENSIONS.has('mkv')).toBe(false)
    expect(NATIVE_VIDEO_EXTENSIONS.has('mp3')).toBe(false)
  })

  it('NATIVE_AUDIO_EXTENSIONS membership spot checks', () => {
    expect(NATIVE_AUDIO_EXTENSIONS.has('flac')).toBe(true)
    expect(NATIVE_AUDIO_EXTENSIONS.has('m4a')).toBe(true)
    expect(NATIVE_AUDIO_EXTENSIONS.has('wav')).toBe(true)
    expect(NATIVE_AUDIO_EXTENSIONS.has('mp4')).toBe(false)
  })

  it('MIME_BY_EXT covers every entry the mimeForFile tests rely on', () => {
    expect(Object.keys(MIME_BY_EXT)).toContain('mp4')
    expect(MIME_BY_EXT['mp4']).toBe('video/mp4')
  })
})
