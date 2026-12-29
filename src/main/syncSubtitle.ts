/// <reference types="electron-vite/node" />
import createSyncWorker from './syncWorker?nodeWorker'
import { readVoiceLevels } from './audioLevels'
import type { Span, SyncResult } from '../shared/subtitleSync'
import type { MediaInfo } from '../shared/types'

export async function syncSubtitle(info: MediaInfo, audioIndex: number, spans: Span[]): Promise<SyncResult> {
  if (info.isStream || !info.audioTracks.length) throw new Error('This source has no audio to listen to')
  const index = Math.min(Math.max(Math.floor(audioIndex) || 0, 0), info.audioTracks.length - 1)
  const levels = await readVoiceLevels(info.path, index)
  return new Promise((resolve, reject) => {
    const worker = createSyncWorker({ workerData: { levels, spans } })
    worker.once('message', (result: SyncResult) => {
      resolve(result)
      void worker.terminate()
    })
    worker.once('error', reject)
  })
}
