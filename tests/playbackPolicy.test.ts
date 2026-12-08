import { describe, expect, it } from 'vitest'
import { shouldCopyAudio, shouldCopyVideo } from '../src/main/playbackPolicy'

describe('shouldCopyVideo', () => {
  it('copies when videoCopy is true and there is no HDR', () => {
    expect(shouldCopyVideo({ videoCopy: true, hdr: false })).toBe(true)
  })

  it('treats missing options as all-false defaults (copy allowed)', () => {
    expect(shouldCopyVideo({ videoCopy: true, hdr: false }, {})).toBe(true)
    expect(shouldCopyVideo({ videoCopy: true, hdr: false })).toBe(true)
  })

  it('refuses to copy HDR video', () => {
    expect(shouldCopyVideo({ videoCopy: true, hdr: true })).toBe(false)
  })

  it('refuses to copy when the probe said not to copy', () => {
    expect(shouldCopyVideo({ videoCopy: false, hdr: false })).toBe(false)
  })

  it('refuses to copy when deinterlacing is needed', () => {
    expect(shouldCopyVideo({ videoCopy: true, hdr: false }, { deinterlace: true })).toBe(false)
  })

  it('interlace case: deinterlace:true returns false even when videoCopy is true', () => {
    // videoCopy true here already implies deinterlace is the narrowing option;
    // the policy must still refuse the copy.
    expect(shouldCopyVideo({ videoCopy: true, hdr: false }, { deinterlace: true })).toBe(false)
  })

  it('forceTranscode wins over everything', () => {
    expect(shouldCopyVideo({ videoCopy: true, hdr: false }, { forceTranscode: true })).toBe(false)
    expect(
      shouldCopyVideo({ videoCopy: true, hdr: false }, { deinterlace: false, forceTranscode: true })
    ).toBe(false)
  })
})

describe('shouldCopyAudio', () => {
  const aacLc2 = { codec: 'aac', profile: 'LC', channels: 2 }

  it('copies AAC-LC stereo', () => {
    expect(shouldCopyAudio(aacLc2)).toBe(true)
  })

  it('profile matching is case-insensitive ("lc")', () => {
    expect(shouldCopyAudio({ codec: 'aac', profile: 'lc', channels: 2 })).toBe(true)
    expect(shouldCopyAudio({ codec: 'aac', profile: 'Lc', channels: 2 })).toBe(true)
  })

  it('does not copy 6-channel AAC-LC by default (downmix would be needed)', () => {
    expect(shouldCopyAudio({ codec: 'aac', profile: 'LC', channels: 6 })).toBe(false)
  })

  it('copies 6-channel AAC-LC when keepMultichannel is true', () => {
    expect(shouldCopyAudio({ codec: 'aac', profile: 'LC', channels: 6 }, { keepMultichannel: true })).toBe(true)
  })

  it('does not copy non-AAC codecs', () => {
    expect(shouldCopyAudio({ codec: 'ac3', profile: 'LC', channels: 2 })).toBe(false)
    expect(shouldCopyAudio({ codec: 'mp3', profile: 'LC', channels: 2 })).toBe(false)
  })

  it('does not copy HE-AAC', () => {
    expect(shouldCopyAudio({ codec: 'aac', profile: 'HE-AAC', channels: 2 })).toBe(false)
  })

  it('does not copy the Main profile', () => {
    expect(shouldCopyAudio({ codec: 'aac', profile: 'Main', channels: 2 })).toBe(false)
  })

  it('does not copy when the profile is missing or undefined', () => {
    expect(shouldCopyAudio({ codec: 'aac', channels: 2 })).toBe(false)
    expect(shouldCopyAudio({ codec: 'aac', profile: undefined, channels: 2 })).toBe(false)
  })

  it('forceTranscode wins over everything', () => {
    expect(shouldCopyAudio(aacLc2, { forceTranscode: true })).toBe(false)
    expect(
      shouldCopyAudio(aacLc2, { forceTranscode: true, keepMultichannel: true })
    ).toBe(false)
  })
})
