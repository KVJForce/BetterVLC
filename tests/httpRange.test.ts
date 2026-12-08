import { describe, it, expect } from 'vitest'
import { parseRangeHeader } from '../src/shared/httpRange'

describe('parseRangeHeader', () => {
  it('returns full when the header is undefined', () => {
    expect(parseRangeHeader(undefined, 1000)).toEqual({ mode: 'full' })
  })

  it('parses bytes=0-99 on a 1000-byte file as 0..99 inclusive', () => {
    expect(parseRangeHeader('bytes=0-99', 1000)).toEqual({ mode: 'bytes', start: 0, end: 99 })
  })

  it('parses the open-ended range bytes=500- as 500..size-1', () => {
    expect(parseRangeHeader('bytes=500-', 1000)).toEqual({ mode: 'bytes', start: 500, end: 999 })
  })

  it('parses the suffix range bytes=-500 as the last 500 bytes', () => {
    expect(parseRangeHeader('bytes=-500', 1000)).toEqual({ mode: 'bytes', start: 500, end: 999 })
  })

  it('clamps a suffix larger than the file to 0..size-1', () => {
    expect(parseRangeHeader('bytes=-5000', 1000)).toEqual({ mode: 'bytes', start: 0, end: 999 })
  })

  it('clamps end to size-1 for bytes=0-5000 on a 1000-byte file', () => {
    expect(parseRangeHeader('bytes=0-5000', 1000)).toEqual({ mode: 'bytes', start: 0, end: 999 })
  })

  it('returns unsatisfiable when start >= size', () => {
    expect(parseRangeHeader('bytes=1000-', 1000)).toEqual({ mode: 'unsatisfiable' })
    expect(parseRangeHeader('bytes=1001-2000', 1000)).toEqual({ mode: 'unsatisfiable' })
  })

  it('returns unsatisfiable when end < start', () => {
    expect(parseRangeHeader('bytes=50-10', 1000)).toEqual({ mode: 'unsatisfiable' })
  })

  it('returns unsatisfiable for any range on a size-0 file', () => {
    expect(parseRangeHeader('bytes=0-', 0)).toEqual({ mode: 'unsatisfiable' })
    expect(parseRangeHeader('bytes=0-0', 0)).toEqual({ mode: 'unsatisfiable' })
    expect(parseRangeHeader('bytes=-500', 0)).toEqual({ mode: 'unsatisfiable' })
  })

  // Lenient fallback: the header is deliberately permissive. Anything that
  // does not match /bytes=(\d*)-(\d*)/ (or matches with both parts empty,
  // like the bare 'bytes=-') falls back to serving the whole file instead of
  // erroring — matching what media elements expect from a lenient server.
  it('falls back to full for unparseable headers', () => {
    expect(parseRangeHeader('bytes=abc', 1000)).toEqual({ mode: 'full' })
    expect(parseRangeHeader('items=0-1', 1000)).toEqual({ mode: 'full' })
    expect(parseRangeHeader('bytes=-', 1000)).toEqual({ mode: 'full' })
    expect(parseRangeHeader('', 1000)).toEqual({ mode: 'full' })
  })

  it('parses bytes=0-0 as a single first byte', () => {
    expect(parseRangeHeader('bytes=0-0', 1000)).toEqual({ mode: 'bytes', start: 0, end: 0 })
  })

  it('honours only the first range of a multi-range header', () => {
    expect(parseRangeHeader('bytes=0-9, 20-29', 1000)).toEqual({ mode: 'bytes', start: 0, end: 9 })
  })
})
