/** Pure window-placement rules; kept free of Electron so they can be tested. */

export interface Rect {
  x: number
  y: number
  width: number
  height: number
}

export interface WindowState {
  bounds: { x?: number; y?: number; width: number; height: number }
  maximized: boolean
}

export const DEFAULT_SIZE = { width: 1420, height: 900 }
export const MIN_SIZE = { width: 1040, height: 680 }

/** How much of the title bar must be on a screen for the window to be draggable. */
const GRAB_WIDTH = 120
const GRAB_HEIGHT = 30

export function resolveWindowState(saved: unknown, workAreas: Rect[]): WindowState {
  const state = (saved ?? {}) as Partial<WindowState>
  const { x, y, width, height } = (state.bounds ?? {}) as Partial<Rect>
  const maximized = state.maximized === true
  if (!Number.isFinite(width) || !Number.isFinite(height)) {
    return { bounds: { ...DEFAULT_SIZE }, maximized }
  }
  const size = {
    width: Math.max(width as number, MIN_SIZE.width),
    height: Math.max(height as number, MIN_SIZE.height)
  }
  if (!Number.isFinite(x) || !Number.isFinite(y)) return { bounds: size, maximized }
  const left = x as number
  const top = y as number
  // A monitor that has since been unplugged must not strand the window.
  const reachable = workAreas.some(
    (area) =>
      Math.min(left + size.width, area.x + area.width) - Math.max(left, area.x) >= GRAB_WIDTH &&
      top >= area.y - 8 &&
      top <= area.y + area.height - GRAB_HEIGHT
  )
  return { bounds: reachable ? { x: left, y: top, ...size } : size, maximized }
}
