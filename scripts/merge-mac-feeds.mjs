// The Intel and Apple Silicon builds run on separate machines and each writes
// its own latest-mac.yml under the same name. Combine them so the published
// feed offers both. Usage: merge-mac-feeds.mjs <out> <feed>...
import fs from 'node:fs'
import { pathToFileURL } from 'node:url'
import yaml from 'js-yaml'

export function mergeMacFeeds(feeds) {
  const isArm = (file) => file.url.includes('arm64')
  const files = feeds.flatMap((feed) => feed.files ?? [])
  const zips = files.filter((file) => file.url.endsWith('.zip'))
  if (!zips.some(isArm) || !zips.some((file) => !isArm(file))) {
    throw new Error('Expected both an arm64 and an x64 zip in the macOS feeds')
  }
  if (new Set(feeds.map((feed) => feed.version)).size !== 1) {
    throw new Error('The macOS feeds are for different versions')
  }
  // The top-level path/sha512 are a legacy fallback; keep the Intel ones.
  const base = feeds.find((feed) => !isArm({ url: feed.path ?? '' })) ?? feeds[0]
  return { ...base, files }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [out, ...inputs] = process.argv.slice(2)
  const feeds = inputs.map((file) => yaml.load(fs.readFileSync(file, 'utf8')))
  fs.writeFileSync(out, yaml.dump(mergeMacFeeds(feeds), { lineWidth: -1 }))
}
