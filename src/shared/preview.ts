/** At most this many preview frames per film, and never closer than 2 s apart. */
const MAX_FRAMES = 150
const MIN_STEP = 2

/** The second whose frame stands in for `time`. */
export function previewSecond(time: number, duration: number): number {
  if (!(duration > 0)) return 0
  const step = Math.max(MIN_STEP, Math.ceil(duration / MAX_FRAMES))
  // Stay short of the very end, where there may be no frame left to decode.
  const clamped = Math.min(Math.max(time || 0, 0), Math.max(duration - 1, 0))
  return Math.floor(clamped / step) * step
}
