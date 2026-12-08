import type { AudioTrackInfo, MediaInfo } from '../shared/types'

export interface CopyDecisionOptions {
  deinterlace?: boolean
  forceTranscode?: boolean
}

/**
 * Probe and the stream server must agree on when a video track is copied
 * instead of re-encoded. `videoCopy` already includes the H.264 profile,
 * pixel format and HDR checks; these options only narrow it further.
 */
export function shouldCopyVideo(
  info: Pick<MediaInfo, 'videoCopy' | 'hdr'>,
  options: CopyDecisionOptions = {}
): boolean {
  if (!info.videoCopy || info.hdr) return false
  if (options.deinterlace || options.forceTranscode) return false
  return true
}

export interface AudioCopyDecisionOptions {
  forceTranscode?: boolean
  /**
   * Keep the source channel layout. When false the pipeline downmixes to
   * stereo, which a copy cannot do — multichannel sources then transcode.
   */
  keepMultichannel?: boolean
}

/**
 * Single audio copy-vs-transcode decision, mirroring `shouldCopyVideo`.
 * Copy only when the track is AAC-LC, because that is the codec the MSE
 * mime string declares (`mp4a.40.2`) and the only layout both a copied
 * stream and the transcode output guarantee. A missing profile is treated
 * as "not LC": copying an unknown profile risks declaring the wrong codec,
 * while transcoding is always safe.
 */
export function shouldCopyAudio(
  track: Pick<AudioTrackInfo, 'codec' | 'profile' | 'channels'>,
  options: AudioCopyDecisionOptions = {}
): boolean {
  if (options.forceTranscode) return false
  if (track.codec !== 'aac') return false
  if (!track.profile || !/^lc$/i.test(track.profile)) return false
  if (!options.keepMultichannel && track.channels > 2) return false
  return true
}
