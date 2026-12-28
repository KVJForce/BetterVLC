import { describe, expect, it } from 'vitest'
import { previewSecond } from '../src/shared/preview'

describe('previewSecond', () => {
  it('snaps a short clip to two second steps', () => {
    expect(previewSecond(0, 60)).toBe(0)
    expect(previewSecond(7.9, 60)).toBe(6)
  })

  it('limits a long film to 150 distinct frames', () => {
    const duration = 7200
    const seconds = new Set(Array.from({ length: duration }, (_, t) => previewSecond(t, duration)))
    expect(seconds.size).toBeLessThanOrEqual(150)
  })

  it('never asks for a frame at or past the end', () => {
    expect(previewSecond(999, 60)).toBeLessThan(60)
    expect(previewSecond(-5, 60)).toBe(0)
    expect(previewSecond(10, 0)).toBe(0)
  })
})
