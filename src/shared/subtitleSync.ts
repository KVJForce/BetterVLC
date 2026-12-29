/**
 * Lines a subtitle file up with the speech in the audio.
 *
 * Both are turned into a signal over time: how speech-like the sound is, and
 * whether a line is on screen. The shift where the two agree best is the
 * answer, found by cross-correlation. Subtitles made for another frame rate
 * also drift, so the same search runs once per plausible speed.
 */

/** Frames per second of both signals. */
export const SYNC_RATE = 50
export const SYNC_SAMPLE_RATE = 8000
const FRAME = SYNC_SAMPLE_RATE / SYNC_RATE
const FFT_SIZE = 256
const MAX_OFFSET_SECONDS = 600

/** The speed changes that mismatched frame rates produce. */
const RATIOS = [1, 25 / 23.976, 23.976 / 25, 25 / 24, 24 / 25, 24 / 23.976, 23.976 / 24]

export type Span = [start: number, end: number]

export interface SyncResult {
  /** A corrected time is `time * ratio + offset`. */
  ratio: number
  offset: number
  confident: boolean
  /** Agreement at the chosen shift; its height over the other shifts and the runner-up. */
  value: number
  strength: number
  margin: number
}

/** In-place radix-2 FFT; the length must be a power of two. */
export function fft(re: Float64Array, im: Float64Array, inverse = false): void {
  const n = re.length
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1
    for (; j & bit; bit >>= 1) j ^= bit
    j |= bit
    if (i < j) {
      let t = re[i]; re[i] = re[j]; re[j] = t
      t = im[i]; im[i] = im[j]; im[j] = t
    }
  }
  for (let size = 2; size <= n; size <<= 1) {
    const step = ((inverse ? 2 : -2) * Math.PI) / size
    const half = size >> 1
    for (let k = 0; k < half; k++) {
      const wr = Math.cos(step * k)
      const wi = Math.sin(step * k)
      for (let a = k; a < n; a += size) {
        const b = a + half
        const tr = re[b] * wr - im[b] * wi
        const ti = re[b] * wi + im[b] * wr
        re[b] = re[a] - tr
        im[b] = im[a] - ti
        re[a] += tr
        im[a] += ti
      }
    }
  }
}

/** Collects the loudness of the voice band from 16-bit mono PCM, chunk by chunk. */
export class VoiceBandMeter {
  private frame = new Float64Array(FRAME)
  private filled = 0
  private odd: number | null = null
  private levels: number[] = []
  private re = new Float64Array(FFT_SIZE)
  private im = new Float64Array(FFT_SIZE)

  push(chunk: Uint8Array): void {
    let i = 0
    if (this.odd !== null && chunk.length) {
      this.sample(this.odd | (chunk[0] << 8))
      this.odd = null
      i = 1
    }
    for (; i + 1 < chunk.length; i += 2) this.sample(chunk[i] | (chunk[i + 1] << 8))
    if (i < chunk.length) this.odd = chunk[i]
  }

  /** Decibels in 250–3500 Hz, one value per frame. */
  finish(): Float32Array {
    return Float32Array.from(this.levels)
  }

  private sample(word: number): void {
    this.frame[this.filled++] = ((word << 16) >> 16) / 32768
    if (this.filled < FRAME) return
    this.filled = 0
    this.re.fill(0)
    this.im.fill(0)
    for (let n = 0; n < FRAME; n++) {
      this.re[n] = this.frame[n] * (0.5 - 0.5 * Math.cos((2 * Math.PI * n) / (FRAME - 1)))
    }
    fft(this.re, this.im)
    const bin = SYNC_SAMPLE_RATE / FFT_SIZE
    let energy = 0
    for (let k = Math.ceil(250 / bin); k <= Math.floor(3500 / bin); k++) {
      energy += this.re[k] * this.re[k] + this.im[k] * this.im[k]
    }
    this.levels.push(10 * Math.log10(energy + 1e-9))
  }
}

/**
 * How speech-like each frame is, 0–1. Speech is louder than the background
 * around it and rises and falls with every syllable; a held chord or a fan is
 * loud but steady.
 */
export function speechScore(levels: Float32Array): Float32Array {
  const n = levels.length
  const score = new Float32Array(n)
  if (!n) return score

  // Background level: a low percentile of each ten seconds.
  const block = SYNC_RATE * 10
  const floors: number[] = []
  for (let start = 0; start < n; start += block) {
    const sorted = levels.slice(start, start + block).sort()
    floors.push(sorted[Math.floor(sorted.length * 0.15)])
  }

  const sum = new Float64Array(n + 1)
  const squares = new Float64Array(n + 1)
  for (let i = 0; i < n; i++) {
    sum[i + 1] = sum[i] + levels[i]
    squares[i + 1] = squares[i] + levels[i] * levels[i]
  }
  const half = Math.round(SYNC_RATE * 0.4)
  for (let i = 0; i < n; i++) {
    const b = Math.floor(i / block)
    const floor = Math.min(floors[b], floors[b - 1] ?? Infinity, floors[b + 1] ?? Infinity)
    const from = Math.max(0, i - half)
    const to = Math.min(n, i + half + 1)
    const mean = (sum[to] - sum[from]) / (to - from)
    const spread = Math.sqrt(Math.max((squares[to] - squares[from]) / (to - from) - mean * mean, 0))
    const loud = Math.min(Math.max((levels[i] - floor - 6) / 18, 0), 1)
    const lively = Math.min(Math.max((spread - 2) / 8, 0), 1)
    score[i] = loud * (0.25 + 0.75 * lively)
  }
  return score
}

/** Lines that are not spoken would only mislead the match. */
export function isSpoken(text: string): boolean {
  if (/[♪♫]/.test(text)) return false
  return text.replace(/\[[^\]]*\]|\([^)]*\)/g, '').trim().length > 0
}

function lineSignal(spans: Span[], ratio: number): Float32Array {
  const end = spans.reduce((latest, span) => Math.max(latest, span[1]), 0) * ratio
  const signal = new Float32Array(Math.ceil(end * SYNC_RATE) + 1)
  for (const [from, to] of spans) {
    // A negative index would count from the end, so both edges are clamped.
    const frame = (time: number): number => Math.max(0, Math.round(time * ratio * SYNC_RATE))
    signal.fill(1, frame(from), frame(to))
  }
  return signal
}

function centred(signal: Float32Array, size: number): { values: Float64Array; norm: number } {
  let mean = 0
  for (const v of signal) mean += v
  mean /= signal.length || 1
  const values = new Float64Array(size)
  let norm = 0
  for (let i = 0; i < signal.length; i++) {
    values[i] = signal[i] - mean
    norm += values[i] * values[i]
  }
  return { values, norm: Math.sqrt(norm) || 1 }
}

interface Peak {
  ratio: number
  lag: number
  value: number
  strength: number
  margin: number
}

function bestShift(speech: Float32Array, lines: Float32Array, ratio: number): Peak {
  let size = 1
  while (size < speech.length + lines.length) size <<= 1
  const a = centred(speech, size)
  const b = centred(lines, size)
  const aIm = new Float64Array(size)
  const bIm = new Float64Array(size)
  fft(a.values, aIm)
  fft(b.values, bIm)
  // a times the conjugate of b, then back: entry k is the agreement at shift k.
  const re = new Float64Array(size)
  const im = new Float64Array(size)
  for (let i = 0; i < size; i++) {
    re[i] = a.values[i] * b.values[i] + aIm[i] * bIm[i]
    im[i] = aIm[i] * b.values[i] - a.values[i] * bIm[i]
  }
  fft(re, im, true)

  const scale = 1 / (size * a.norm * b.norm)
  const limit = MAX_OFFSET_SECONDS * SYNC_RATE
  const from = -Math.min(limit, lines.length - 1)
  const to = Math.min(limit, speech.length - 1)
  const at = (lag: number): number => re[lag < 0 ? lag + size : lag] * scale

  let lag = 0
  let value = -Infinity
  let total = 0
  let squares = 0
  for (let k = from; k <= to; k++) {
    const v = at(k)
    total += v
    squares += v * v
    if (v > value) {
      value = v
      lag = k
    }
  }
  const count = to - from + 1
  const mean = total / count
  const deviation = Math.sqrt(Math.max(squares / count - mean * mean, 1e-12))
  let runnerUp = -Infinity
  for (let k = from; k <= to; k++) {
    if (Math.abs(k - lag) > SYNC_RATE * 4) runnerUp = Math.max(runnerUp, at(k))
  }
  return {
    ratio,
    lag,
    value,
    strength: (value - mean) / deviation,
    margin: runnerUp > 0 ? value / runnerUp : 10
  }
}

export function alignSubtitles(speech: Float32Array, spans: Span[]): SyncResult {
  const none: SyncResult = { ratio: 1, offset: 0, confident: false, value: 0, strength: 0, margin: 0 }
  if (spans.length < 8 || speech.length < SYNC_RATE * 30) return none
  const peaks = RATIOS.map((ratio) => bestShift(speech, lineSignal(spans, ratio), ratio))
  let best = peaks[0]
  // Changing speed has to earn it: near-equal speeds score almost the same.
  for (const peak of peaks.slice(1)) {
    if (peak.value > best.value && peak.value > peaks[0].value * 1.01) best = peak
  }
  return {
    ratio: best.ratio,
    offset: best.lag / SYNC_RATE,
    // Measured on synthetic films: wrong subtitles stay below 4.2 and 1.3.
    confident: best.strength > 4.5 && best.margin > 1.45,
    value: best.value,
    strength: best.strength,
    margin: best.margin
  }
}
