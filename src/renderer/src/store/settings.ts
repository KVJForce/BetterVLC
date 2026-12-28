import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { HardwareEncodeMode } from '../lib/playback'

export type ThemeMode = 'dark' | 'light' | 'system'
export type Accent = 'lamp' | 'ice' | 'rose' | 'moss' | 'slate'

export interface SubtitleSettings {
  enabled: boolean
  auto: boolean
  language: string
  fontFamily: string
  size: number
  color: string
  background: number
  outline: number
  position: number
  delay: number
}

export interface EqSettings {
  enabled: boolean
  preset: string
  bands: number[]
}

export interface SettingsState {
  theme: ThemeMode
  accent: Accent
  reduceMotion: boolean
  ambientMode: boolean
  volume: number
  autoplay: boolean
  resume: boolean
  skipSeconds: number
  defaultSpeed: number
  maxHeight: number
  deinterlace: boolean
  hwDecode: boolean
  /** Keep surround layouts (up to 5.1+) instead of downmixing to stereo. */
  keepMultichannelAudio: boolean
  /** Render embedded bitmap subtitles (PGS/VobSub) into the video. */
  burnBitmapSubtitles: boolean
  /** Hardware H.264 encoding for transcodes: auto-detect, or off. */
  hwEncode: HardwareEncodeMode
  miniPlayer: boolean
  visualizer: boolean
  subtitle: SubtitleSettings
  eq: EqSettings
  update: (patch: Partial<Omit<SettingsState, 'update' | 'updateSubtitle' | 'updateEq' | 'reset'>>) => void
  updateSubtitle: (patch: Partial<SubtitleSettings>) => void
  updateEq: (patch: Partial<EqSettings>) => void
  reset: () => void
}

export const EQ_FREQUENCIES = [32, 64, 125, 250, 500, 1000, 2000, 4000, 8000, 16000]

export const EQ_PRESETS: Record<string, number[]> = {
  Flat: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  'Bass boost': [7, 6, 4, 2, 0, 0, 0, 0, 0, 0],
  'Treble boost': [0, 0, 0, 0, 0, 0, 2, 4, 6, 7],
  Rock: [5, 4, 2, -1, -2, -1, 2, 4, 5, 5],
  Pop: [-1, 0, 2, 4, 4, 2, 0, -1, -1, -1],
  Jazz: [4, 3, 1, 2, -1, -1, 0, 1, 3, 4],
  Classical: [4, 3, 2, 1, -1, -1, 0, 2, 3, 4],
  Vocal: [-2, -1, 0, 2, 5, 5, 3, 1, 0, -1],
  Electronic: [5, 4, 2, 0, -2, 2, 1, 2, 5, 6],
  'Late night': [-3, -2, -1, 0, 2, 3, 3, 1, -1, -2]
}

const defaultSubtitle: SubtitleSettings = {
  enabled: true,
  auto: true,
  language: '',
  fontFamily: 'Inter Variable',
  size: 100,
  color: '#FFFFFF',
  background: 0.55,
  outline: 1,
  position: 86,
  delay: 0
}

const defaultEq: EqSettings = {
  enabled: false,
  preset: 'Flat',
  bands: [...EQ_PRESETS.Flat]
}

const baseSettings = {
  theme: 'dark' as ThemeMode,
  accent: 'lamp' as Accent,
  reduceMotion: false,
  ambientMode: true,
  volume: 0.8,
  autoplay: true,
  resume: true,
  skipSeconds: 10,
  defaultSpeed: 1,
  maxHeight: 1080,
  deinterlace: false,
  hwDecode: true,
  keepMultichannelAudio: false,
  burnBitmapSubtitles: true,
  hwEncode: 'auto' as HardwareEncodeMode,
  miniPlayer: true,
  visualizer: true,
  subtitle: defaultSubtitle,
  eq: defaultEq
}

export const useSettings = create<SettingsState>()(
  persist(
    (set) => ({
      ...baseSettings,
      update: (patch) => set(patch),
      updateSubtitle: (patch) => set((state) => ({ subtitle: { ...state.subtitle, ...patch } })),
      updateEq: (patch) => set((state) => ({ eq: { ...state.eq, ...patch } })),
      reset: () =>
        set({
          ...baseSettings,
          subtitle: { ...defaultSubtitle },
          eq: { ...defaultEq, bands: [...EQ_PRESETS.Flat] }
        })
    }),
    {
      name: 'bettervlc-settings',
      version: 2,
      migrate: (persisted, version) => {
        const saved = (persisted ?? {}) as Partial<SettingsState>
        const eq = { ...defaultEq, ...(saved.eq ?? {}) }
        if (!Array.isArray(eq.bands) || eq.bands.length !== EQ_FREQUENCIES.length) {
          eq.bands = [...defaultEq.bands]
        }
        const migrated: Partial<SettingsState> = {
          ...saved,
          subtitle: { ...defaultSubtitle, ...(saved.subtitle ?? {}) },
          eq
        }
        if (version < 1) {
          // Version 0 stored the same shape without a version field; the
          // defaults above fill anything that predates a setting.
          migrated.reduceMotion ??= false
        }
        if (version < 2) {
          // Version 1 used generic color names. Keep the nearest equivalent.
          const legacy = String(saved.accent ?? '')
          const renamed: Record<string, Accent> = {
            violet: 'lamp',
            amber: 'lamp',
            cyan: 'ice',
            rose: 'rose',
            emerald: 'moss'
          }
          migrated.accent = renamed[legacy] ?? 'lamp'
        }
        return migrated as SettingsState
      },
      merge: (persisted, current) => {
        const saved = (persisted ?? {}) as Partial<SettingsState>
        return {
          ...current,
          ...saved,
          subtitle: { ...current.subtitle, ...(saved.subtitle ?? {}) },
          eq: { ...current.eq, ...(saved.eq ?? {}) }
        }
      }
    }
  )
)

export function resolveTheme(mode: ThemeMode): 'dark' | 'light' {
  if (mode === 'system') {
    return window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark'
  }
  return mode
}
