import { describe, it, expect } from 'vitest'
import { DEFAULT_SIZE, MIN_SIZE, resolveWindowState } from '../src/main/windowBounds'

const screens = [{ x: 0, y: 0, width: 1920, height: 1040 }]

describe('resolveWindowState', () => {
  it('uses the default size on first launch or with junk', () => {
    for (const saved of [undefined, null, 'x', {}, { bounds: { width: 'a' } }]) {
      expect(resolveWindowState(saved, screens)).toEqual({ bounds: DEFAULT_SIZE, maximized: false })
    }
  })

  it('restores a reachable position and the maximised flag', () => {
    const saved = { bounds: { x: 100, y: 50, width: 1200, height: 800 }, maximized: true }
    expect(resolveWindowState(saved, screens)).toEqual(saved)
  })

  it('drops the position when its monitor is gone', () => {
    const saved = { bounds: { x: 2500, y: 50, width: 1200, height: 800 } }
    expect(resolveWindowState(saved, screens).bounds).toEqual({ width: 1200, height: 800 })
  })

  it('never restores below the minimum size', () => {
    const saved = { bounds: { x: 0, y: 0, width: 10, height: 10 } }
    expect(resolveWindowState(saved, screens).bounds).toEqual({ x: 0, y: 0, ...MIN_SIZE })
  })
})
