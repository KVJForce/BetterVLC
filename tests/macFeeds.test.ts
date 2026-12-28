import { describe, expect, it } from 'vitest'
// @ts-expect-error plain script without type declarations
import { mergeMacFeeds } from '../scripts/merge-mac-feeds.mjs'

const feed = (suffix: string, version = '1.0.9') => ({
  version,
  path: `BetterVLC-${version}${suffix}-mac.zip`,
  files: [{ url: `BetterVLC-${version}${suffix}-mac.zip` }, { url: `BetterVLC-${version}${suffix}.dmg` }]
})

describe('mergeMacFeeds', () => {
  it('keeps the files of both architectures and the Intel fallback path', () => {
    const merged = mergeMacFeeds([feed('-arm64'), feed('')])
    expect(merged.files).toHaveLength(4)
    expect(merged.path).toBe('BetterVLC-1.0.9-mac.zip')
  })

  it('refuses to publish a feed with one architecture or mixed versions', () => {
    expect(() => mergeMacFeeds([feed('-arm64')])).toThrow(/both/)
    expect(() => mergeMacFeeds([feed('')])).toThrow(/both/)
    expect(() => mergeMacFeeds([feed('-arm64'), feed('', '1.0.8')])).toThrow(/versions/)
  })
})
