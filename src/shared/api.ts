import type { Span, SyncResult } from './subtitleSync'
import type {
  AppInfo,
  ExternalSubtitle,
  LibrarySnapshot,
  MediaInfo,
  PlaybackPlan,
  ScanProgress
} from './types'

export interface PlayerPlanOptions {
  start?: number
  audio?: number
  maxHeight?: number
  deinterlace?: boolean
  hwDecode?: boolean
  forceTranscode?: boolean
  /** Keep the source audio layout (up to 5.1+) instead of downmixing to stereo. */
  keepMultichannel?: boolean
  /** Allow hardware H.264 encoding for transcodes; false forces libx264. */
  hwEncode?: boolean
  /** Per-type subtitle track index to burn into the video (bitmap tracks). */
  burnSubtitle?: number
}

export interface BetterVlcApi {  baseUrl: string
  /**
   * Per-session token the stream server requires on every media route.
   * Handed over the same way as the port: argv argument with a synchronous
   * IPC fallback (see H03 in HARDENING_PLAN.md).
   */
  mediaToken: string
  platform: string
  app: {
    info(): Promise<AppInfo>
    rendererReady(): Promise<void>
  }
  window: {
    minimize(): Promise<void>
    maximize(): Promise<boolean>
    close(): Promise<void>
    isMaximized(): Promise<boolean>
    setFullscreen(value: boolean): Promise<boolean>
  }
  dialog: {
    openFiles(): Promise<string[]>
    openFolder(): Promise<string | null>
    openSubtitle(): Promise<string | null>
  }
  library: {
    get(): Promise<LibrarySnapshot>
    addFolder(folder: string): Promise<LibrarySnapshot>
    removeFolder(folder: string): Promise<LibrarySnapshot>
    removeItem(id: string): Promise<LibrarySnapshot>
    rescan(): Promise<LibrarySnapshot>
    reveal(file: string): Promise<void>
  }
  media: {
    probePaths(paths: string[]): Promise<MediaInfo[]>
    probeUrl(url: string): Promise<MediaInfo>
    openDropped(paths: string[]): Promise<{ items: MediaInfo[]; folders: string[] }>
    plan(id: string, options?: PlayerPlanOptions): Promise<PlaybackPlan>
    subtitleUrl(id: string, trackIndex: number): Promise<string | null>
    /** Start WebVTT extraction in the background; false when not applicable. */
    prewarmSubtitle(id: string, trackIndex: number): Promise<boolean>
    addSubtitle(file: string): Promise<ExternalSubtitle>
    syncSubtitle(id: string, audioIndex: number, spans: Span[]): Promise<SyncResult>
    saveSnapshot(dataUrl: string, suggested: string): Promise<string | null>
    sourceId(source: string): Promise<string>
  }
  paths: {
    forFile(file: File): string
  }
  on: {
    libraryProgress(cb: (progress: ScanProgress) => void): () => void
    libraryItem(cb: (item: MediaInfo) => void): () => void
    libraryRemove(cb: (item: MediaInfo) => void): () => void
    mediaKey(cb: (action: string) => void): () => void
    openPaths(cb: (paths: string[]) => void): () => void
    fullscreen(cb: (value: boolean) => void): () => void
  }
}

declare global {
  interface Window {
    api: BetterVlcApi
  }
}
