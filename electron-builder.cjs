// electron-builder configuration as JS so the bundled binary resources can
// follow the build host's platform (the config is evaluated where the build
// runs, so CI matrix jobs pick their own resources). The dev-time equivalent
// of the binary layout lives in src/main/config.ts (resolveBinaryPath) —
// keep the two tables in sync.
const isWin = process.platform === 'win32'
const exe = isWin ? '.exe' : ''

const ffprobeDir = (() => {
  const platform = process.platform === 'darwin' ? 'darwin' : process.platform === 'linux' ? 'linux' : 'win32'
  const arch = process.arch === 'arm64' ? 'arm64' : process.arch === 'ia32' ? 'ia32' : 'x64'
  const table = {
    'win32/x64': 'win32/x64',
    'win32/ia32': 'win32/ia32',
    'linux/x64': 'linux/x64',
    'linux/ia32': 'linux/ia32',
    'darwin/x64': 'darwin/x64',
    'darwin/arm64': 'darwin/arm64'
  }
  const dir = table[`${platform}/${arch}`]
  if (!dir) throw new Error(`electron-builder: no bundled ffprobe for ${platform}/${arch}`)
  return dir
})()

module.exports = {
  appId: 'com.bettervlc.app',
  productName: 'BetterVLC',
  copyright: 'Copyright © 2026 BetterVLC',
  directories: {
    output: 'release',
    buildResources: 'resources'
  },
  files: ['out/**/*', 'package.json'],
  publish: {
    provider: 'github',
    owner: 'KVJForce',
    repo: 'BetterVLC',
    // CI publishes the draft once every platform has uploaded (release.yml).
    releaseType: 'draft'
  },
  extraResources: [
    {
      from: `node_modules/ffmpeg-static/ffmpeg${exe}`,
      to: `bin/ffmpeg${exe}`
    },
    {
      from: `node_modules/ffprobe-static/bin/${ffprobeDir}/ffprobe${exe}`,
      to: `bin/ffprobe${exe}`
    },
    {
      from: 'resources/icon.png',
      to: 'icon.png'
    }
  ],
  win: {
    icon: 'resources/icon.ico',
    target: [
      {
        target: 'nsis',
        arch: ['x64']
      },
      {
        target: 'portable',
        arch: ['x64']
      }
    ]
  },
  nsis: {
    oneClick: false,
    perMachine: false,
    allowToChangeInstallationDirectory: true,
    artifactName: '${productName}-${version}-Setup.${ext}'
  },
  portable: {
    artifactName: '${productName}-${version}-Portable.${ext}'
  },
  // Host architecture only: the ffmpeg binaries above are the build machine's.
  mac: {
    icon: 'resources/icon.png',
    category: 'public.app-category.video',
    target: [
      {
        target: 'dmg',
        arch: [process.arch]
      },
      {
        target: 'zip',
        arch: [process.arch]
      }
    ]
  },
  linux: {
    icon: 'resources/icon.png',
    category: 'Video',
    // Required for the .deb; package.json's author has no address.
    maintainer: 'BetterVLC <KVJForce@users.noreply.github.com>',
    target: [{ target: 'AppImage' }, { target: 'deb' }]
  }
}