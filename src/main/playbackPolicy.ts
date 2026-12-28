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

/** H.264 High profile limits: [level_idc, macroblocks/frame, macroblocks/s]. */
const H264_LEVELS: Array<[number, number, number]> = [
  [41, 8192, 245760],
  [42, 8704, 522240],
  [50, 22080, 589824],
  [51, 36864, 983040],
  [52, 36864, 2073600],
  [60, 139264, 4177920]
]

/**
 * Level (as level_idc, e.g. 51 for 5.1) for a transcode capped at
 * `maxHeight`. Never below 4.1, the baseline for 1080p30.
 */
export function transcodeLevel(
  source: Pick<MediaInfo, 'width' | 'height' | 'fps'>,
  maxHeight: number
): number {
  const height = Math.min(maxHeight, source.height || maxHeight)
  const width =
    source.width && source.height ? (source.width * height) / source.height : (height * 16) / 9
  const frame = Math.ceil(width / 16) * Math.ceil(height / 16)
  const rate = frame * (source.fps || 30)
  const match = H264_LEVELS.find(([, maxFrame, maxRate]) => frame <= maxFrame && rate <= maxRate)
  return match ? match[0] : 60
}

/** MSE codec string for the H.264 stream a transcode at `level` produces. */
export function transcodeMime(level: number, hasAudio: boolean): string {
  const video = `avc1.6400${level.toString(16).padStart(2, '0')}`
  return `video/mp4; codecs="${video}${hasAudio ? ',mp4a.40.2' : ''}"`
}
