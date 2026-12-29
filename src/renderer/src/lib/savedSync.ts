/** Remembers the automatic timing of a subtitle track between sessions. */
export interface Timing {
  ratio: number
  offset: number
}

const KEY = 'bettervlc-subtitle-sync'
const LIMIT = 500

function read(): Record<string, Timing> {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? '{}') as Record<string, Timing>
  } catch {
    return {}
  }
}

export function savedTiming(track: string): Timing | null {
  return read()[track] ?? null
}

export function saveTiming(track: string, timing: Timing | null): void {
  const all = read()
  delete all[track]
  if (timing) all[track] = timing
  // Insertion order is age order, so the oldest go first.
  const entries = Object.entries(all).slice(-LIMIT)
  localStorage.setItem(KEY, JSON.stringify(Object.fromEntries(entries)))
}
