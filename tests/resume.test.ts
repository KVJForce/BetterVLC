import { describe, it, expect } from 'vitest'
import {
  isFinished,
  shouldKeepProgress,
  resumePoint,
  isContinueWatching,
  effectiveDuration,
  RESUME_MIN_POSITION,
  FINISHED_RATIO,
  FINISHED_TAIL_SECONDS,
  CONTINUE_MIN_RATIO
} from '../src/shared/resume'

describe('constants', () => {
  it('matches the documented policy thresholds', () => {
    expect(RESUME_MIN_POSITION).toBe(5)
    expect(FINISHED_RATIO).toBe(0.95)
    expect(FINISHED_TAIL_SECONDS).toBe(2)
    expect(CONTINUE_MIN_RATIO).toBe(0.01)
  })
})

describe('isFinished', () => {
  it('is true when position >= duration - 2 (tail rule)', () => {
    expect(isFinished(98, 100)).toBe(true)
    expect(isFinished(99.9, 100)).toBe(true)
    expect(isFinished(9.9, 10)).toBe(true)
  })

  it('is true when position/duration >= 0.95 (ratio rule) even outside the tail', () => {
    // Long media where 5% is more than 2 seconds: 95.1/1000 = 0.0951 tail,
    // ratio rule fires first.
    expect(isFinished(950, 1000)).toBe(true)
    expect(isFinished(949.9, 1000)).toBe(false)
  })

  it('boundary on duration 100: 94.9 not finished, 95.0 finished', () => {
    expect(isFinished(94.9, 100)).toBe(false)
    expect(isFinished(95.0, 100)).toBe(true)
  })

  it('boundary on duration 10: 7.9 not finished, 8.1 finished (tail rule at 8)', () => {
    expect(isFinished(7.9, 10)).toBe(false)
    expect(isFinished(8, 10)).toBe(true)
    expect(isFinished(8.1, 10)).toBe(true)
  })

  it('is false for non-positive or non-finite positions', () => {
    expect(isFinished(0, 100)).toBe(false)
    expect(isFinished(-5, 100)).toBe(false)
    expect(isFinished(NaN, 100)).toBe(false)
    expect(isFinished(Infinity, 100)).toBe(false)
  })

  it('is false for non-positive or non-finite durations', () => {
    expect(isFinished(50, 0)).toBe(false)
    expect(isFinished(50, -10)).toBe(false)
    expect(isFinished(50, NaN)).toBe(false)
    expect(isFinished(50, Infinity)).toBe(false)
  })

  it('short clips are finished almost immediately (tail rule dominates)', () => {
    // 3s clip: 1.5/3 = 0.5 < 0.95, but 1.5 >= 3-2 = 1 → finished.
    expect(isFinished(1.5, 3)).toBe(true)
    expect(isFinished(0.5, 3)).toBe(false)
  })
})

describe('shouldKeepProgress', () => {
  it('is false below 1 second', () => {
    expect(shouldKeepProgress(0, 100)).toBe(false)
    expect(shouldKeepProgress(0.5, 100)).toBe(false)
    expect(shouldKeepProgress(NaN, 100)).toBe(false)
  })

  it('is false when finished', () => {
    expect(shouldKeepProgress(95, 100)).toBe(false)
    expect(shouldKeepProgress(99, 100)).toBe(false)
  })

  it('is true in the middle of the timeline', () => {
    expect(shouldKeepProgress(1, 100)).toBe(true)
    expect(shouldKeepProgress(50, 100)).toBe(true)
  })

  it('keeps progress on very short unfinished clips (duration 0 is never finished)', () => {
    expect(shouldKeepProgress(5, 0)).toBe(true)
    expect(shouldKeepProgress(5, -1)).toBe(true)
  })
})

describe('resumePoint', () => {
  const item = { duration: 100, isStream: false }

  it('returns 0 when disabled', () => {
    expect(resumePoint({ position: 50, duration: 100 }, item, false)).toBe(0)
  })

  it('returns 0 for streams', () => {
    expect(resumePoint({ position: 50, duration: 100 }, { duration: 100, isStream: true }, true)).toBe(0)
  })

  it('returns 0 when there is no entry', () => {
    expect(resumePoint(undefined, item, true)).toBe(0)
  })

  it(`returns 0 when entry.position <= RESUME_MIN_POSITION (${RESUME_MIN_POSITION})`, () => {
    expect(resumePoint({ position: 4.9, duration: 100 }, item, true)).toBe(0)
    expect(resumePoint({ position: 5, duration: 100 }, item, true)).toBe(0)
    expect(resumePoint({ position: 0, duration: 100 }, item, true)).toBe(0)
  })

  it('returns 0 for a finished entry', () => {
    expect(resumePoint({ position: 95, duration: 100 }, item, true)).toBe(0)
    expect(resumePoint({ position: 99, duration: 100 }, item, true)).toBe(0)
  })

  it('returns entry.position for a mid-timeline entry', () => {
    expect(resumePoint({ position: 6.5, duration: 100 }, item, true)).toBe(6.5)
    expect(resumePoint({ position: 50, duration: 100 }, item, true)).toBe(50)
  })

  it('entry.duration=0 falls back to item.duration for the finished check', () => {
    // NOTE: the acceptance spec's example (position 60 on a 100s item) is
    // actually NOT finished per the code — 60/100 = 0.6 < 0.95 and
    // 60 < 100-2. Position 96 crosses the 95% ratio rule, so it exercises
    // the fallback correctly: finished against the 100s item duration.
    expect(resumePoint({ position: 96, duration: 0 }, { duration: 100, isStream: false }, true)).toBe(0)
    // 96s of a 1000s item → not finished (9.6% < 95%) → resume at 96.
    expect(resumePoint({ position: 96, duration: 0 }, { duration: 1000, isStream: false }, true)).toBe(96)
    // And the spec's literal example: 60s of a 100s item is mid-timeline,
    // so it resumes at 60 (code wins over the spec's "finished → 0").
    expect(resumePoint({ position: 60, duration: 0 }, { duration: 100, isStream: false }, true)).toBe(60)
  })
})

describe('isContinueWatching', () => {
  const item = { duration: 100 }

  it('is false when there is no entry', () => {
    expect(isContinueWatching(undefined, item)).toBe(false)
  })

  it('is false when the effective duration is <= 0', () => {
    expect(isContinueWatching({ position: 50, duration: 0 }, { duration: 0 })).toBe(false)
    expect(isContinueWatching({ position: 50, duration: -1 }, { duration: 0 })).toBe(false)
    expect(isContinueWatching({ position: 50, duration: 5 }, { duration: 100 })).toBe(false)
  })

  it('is false at or below the 1% minimum ratio', () => {
    // 100s duration: 1.0/100 = exactly 1% → not > 1% → false.
    expect(isContinueWatching({ position: 1.0, duration: 100 }, item)).toBe(false)
    expect(isContinueWatching({ position: 0.5, duration: 100 }, item)).toBe(false)
    // Just above 1% → true.
    expect(isContinueWatching({ position: 1.01, duration: 100 }, item)).toBe(true)
  })

  it('is false when finished', () => {
    expect(isContinueWatching({ position: 95, duration: 100 }, item)).toBe(false)
    expect(isContinueWatching({ position: 99, duration: 100 }, item)).toBe(false)
  })

  it('is true in the middle', () => {
    expect(isContinueWatching({ position: 50, duration: 100 }, item)).toBe(true)
  })

  it('prefers entry.duration over item.duration', () => {
    // Entry says 1000s; 50/1000 = 5% → continue watching (item.duration=100
    // would make this finished).
    expect(isContinueWatching({ position: 50, duration: 1000 }, item)).toBe(true)
    // Entry says 0 → falls back to item.duration 100. NOTE: the spec claimed
    // position 60 here would be finished, but 60/100 is mid-timeline per the
    // code (95% ratio / 2s tail), so it IS continue-watching. 96/100 crosses
    // the ratio rule and is finished.
    expect(isContinueWatching({ position: 60, duration: 0 }, item)).toBe(true)
    expect(isContinueWatching({ position: 96, duration: 0 }, item)).toBe(false)
  })
})

describe('effectiveDuration', () => {
  it('uses the item duration when the entry has no positive duration', () => {
    expect(effectiveDuration({ position: 1, duration: 0 }, { duration: 100 })).toBe(100)
    expect(effectiveDuration(undefined, { duration: 100 })).toBe(100)
    expect(effectiveDuration({ position: 1, duration: -3 }, { duration: 100 })).toBe(100)
  })

  it('uses the entry duration when positive', () => {
    expect(effectiveDuration({ position: 1, duration: 500 }, { duration: 100 })).toBe(500)
  })
})
