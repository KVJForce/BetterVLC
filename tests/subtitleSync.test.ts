import { describe, expect, it } from 'vitest'
import { alignSubtitles, isSpoken, SYNC_RATE, VoiceBandMeter, type Span } from '../src/shared/subtitleSync'

/** Irregular but repeatable line timings, like dialogue. */
function dialogue(count: number, seed = 7): Span[] {
  let state = seed
  const random = (): number => (state = (state * 48271) % 2147483647) / 2147483647
  const spans: Span[] = []
  let time = 5
  for (let i = 0; i < count; i++) {
    const length = 1 + random() * 3
    spans.push([time, time + length])
    time += length + 0.3 + random() * 6
  }
  return spans
}

/** A speech signal that is exactly on wherever a line is spoken. */
function speechFor(spans: Span[]): Float32Array {
  const signal = new Float32Array(Math.ceil((spans[spans.length - 1][1] + 20) * SYNC_RATE))
  for (const [from, to] of spans) signal.fill(1, Math.round(from * SYNC_RATE), Math.round(to * SYNC_RATE))
  return signal
}

const shifted = (spans: Span[], offset: number, ratio = 1): Span[] =>
  spans.map(([from, to]) => [from * ratio + offset, to * ratio + offset])

describe('alignSubtitles', () => {
  const truth = dialogue(120)
  const speech = speechFor(truth)

  it.each([0, 3.5, -4, 95])('finds a shift of %s s', (offset) => {
    const result = alignSubtitles(speech, shifted(truth, offset))
    expect(result.confident).toBe(true)
    expect(result.ratio).toBe(1)
    expect(result.offset).toBeCloseTo(-offset, 1)
  })

  it('undoes drift from a different frame rate', () => {
    const result = alignSubtitles(speech, shifted(truth, 2, 23.976 / 25))
    expect(result.confident).toBe(true)
    expect(result.ratio).toBeCloseTo(25 / 23.976, 5)
  })

  it('handles lines that a large shift has pushed before the start', () => {
    const result = alignSubtitles(speech, shifted(truth, -60))
    expect(result.offset).toBeCloseTo(60, 1)
  })

  it.each([991, 5, 4242, 31337])('refuses subtitles that belong to something else (%s)', (seed) => {
    expect(alignSubtitles(speech, dialogue(120, seed)).confident).toBe(false)
  })

  it('refuses when there is too little to go on', () => {
    expect(alignSubtitles(speech, truth.slice(0, 3)).confident).toBe(false)
  })
})

describe('VoiceBandMeter', () => {
  it('gives the same result however the bytes are chunked', () => {
    const bytes = new Uint8Array(3200).map((_, i) => (i * 37) % 256)
    const whole = new VoiceBandMeter()
    whole.push(bytes)
    const pieces = new VoiceBandMeter()
    for (let i = 0; i < bytes.length; i += 333) pieces.push(bytes.subarray(i, i + 333))
    expect(Array.from(pieces.finish())).toEqual(Array.from(whole.finish()))
  })
})

describe('isSpoken', () => {
  it('skips music and sound descriptions', () => {
    expect(isSpoken('♪ la la ♪')).toBe(false)
    expect(isSpoken('[door slams]')).toBe(false)
    expect(isSpoken('(sighs) Fine.')).toBe(true)
  })
})
