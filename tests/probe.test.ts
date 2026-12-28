import { describe, expect, it, vi } from 'vitest'

// probe.ts -> ./config -> electron. Mock Electron BEFORE probe is imported.
vi.mock('electron', () => ({
  app: { isPackaged: false, getAppPath: () => process.cwd(), getPath: () => process.cwd() }
}))

// Static import is safe: vi.mock is hoisted above imports by Vitest.
import { avcCodecString, cleanTitle, sourceId } from '../src/main/probe'

describe('avcCodecString', () => {
  it('maps Baseline to the 42 hex prefix', () => {
    expect(avcCodecString('Baseline', 41)).toBe('avc1.420029')
    expect(avcCodecString('Baseline')).toBe('avc1.42001f')
  })

  it('maps Main to the 4d hex prefix', () => {
    expect(avcCodecString('Main', 41)).toBe('avc1.4d0029')
  })

  it('maps High to the 64 hex prefix', () => {
    expect(avcCodecString('High', 41)).toBe('avc1.640029')
  })

  it('excludes 10-bit and 4:2:2 / 4:4:4 High variants', () => {
    expect(avcCodecString('High 10', 41)).toBeNull()
    expect(avcCodecString('High 4:2:2', 41)).toBeNull()
    expect(avcCodecString('High 4:4:4 Intra', 41)).toBeNull()
    expect(avcCodecString('High 10', undefined)).toBeNull()
  })

  it('returns null for missing or empty profiles', () => {
    expect(avcCodecString(undefined, 41)).toBeNull()
    expect(avcCodecString('', 41)).toBeNull()
  })

  it('matches "Constrained Baseline" via the loose /baseline/i test (yields 42)', () => {
    // Actual behaviour: the regex is not anchored, so any profile containing
    // "baseline" copies as Baseline.
    expect(avcCodecString('Constrained Baseline', 41)).toBe('avc1.420029')
  })

  it('falls back to level 1f for level 0 or undefined', () => {
    expect(avcCodecString('High', 0)).toBe('avc1.64001f')
    expect(avcCodecString('High', undefined)).toBe('avc1.64001f')
    expect(avcCodecString('High')).toBe('avc1.64001f')
  })

  it('formats the level as two-digit lowercase hex', () => {
    expect(avcCodecString('High', 41)).toBe('avc1.640029') // 41 = 0x29
    expect(avcCodecString('High', 5)).toBe('avc1.640005') // zero-padded
    expect(avcCodecString('High', 31)).toBe('avc1.64001f') // 31 = 0x1f
  })
})

describe('cleanTitle', () => {
  it('strips the extension and turns dots into spaces', () => {
    expect(cleanTitle('some.movie.2020.mkv')).toBe('some movie 2020')
  })

  it('turns underscores into spaces', () => {
    expect(cleanTitle('some_movie_2020.mp4')).toBe('some movie 2020')
  })

  it('keeps " - " separators tidy', () => {
    expect(cleanTitle('Title - Part1.avi')).toBe('Title - Part1')
    // The /\s*-\s*/g replacement pads even a bare dash with spaces.
    expect(cleanTitle('loose-part1.avi')).toBe('loose - part1')
  })

  it('collapses multiple spaces', () => {
    expect(cleanTitle('my   movie    title.mkv')).toBe('my movie title')
  })

  // A backslash is an ordinary filename character outside Windows.
  it.runIf(process.platform === 'win32')('handles Windows backslash paths via path.basename', () => {
    expect(cleanTitle('C:\\Videos\\Movies\\some.movie.2020.mkv')).toBe('some movie 2020')
  })

  it('handles forward-slash paths too', () => {
    expect(cleanTitle('C:/Videos/Movies/some.movie.2020.mkv')).toBe('some movie 2020')
  })

  it('handles empty-ish names', () => {
    expect(cleanTitle('')).toBe('')
    expect(cleanTitle('movie')).toBe('movie') // no extension
    expect(cleanTitle('.mkv')).toBe('mkv') // dotfile quirk: extname(".mkv") is ""
  })
})

describe('sourceId', () => {
  it('is deterministic', () => {
    expect(sourceId('C:\\media\\film.mkv')).toBe(sourceId('C:\\media\\film.mkv'))
  })

  it('returns 16 lowercase hex characters', () => {
    expect(sourceId('anything')).toMatch(/^[0-9a-f]{16}$/)
    expect(sourceId('http://example.com/stream.mp4')).toMatch(/^[0-9a-f]{16}$/)
    expect(sourceId('C:\\media\\film.mkv')).toMatch(/^[0-9a-f]{16}$/)
  })

  it('differs for different inputs', () => {
    expect(sourceId('film.mkv')).not.toBe(sourceId('film2.mkv'))
    expect(sourceId('http://a/x.mp4')).not.toBe(sourceId('http://b/x.mp4'))
  })

  it('works for URLs and Windows paths', () => {
    expect(typeof sourceId('rtsp://192.168.1.10:554/live')).toBe('string')
    expect(typeof sourceId('\\\\nas\\share\\movie.mkv')).toBe('string')
  })
})
