import { describe, it, expect, vi } from 'vitest'
import path from 'node:path'

vi.mock('electron', () => ({
  app: {
    isPackaged: false,
    getAppPath: () => process.cwd(),
    getPath: () => process.cwd()
  }
}))

const { ffprobeStaticDir, resolveBinaryPath } = await import('../src/main/config')

describe('ffprobeStaticDir', () => {
  it('maps every layout the ffprobe-static package actually ships', () => {
    expect(ffprobeStaticDir('win32', 'x64')).toBe('win32/x64')
    expect(ffprobeStaticDir('win32', 'ia32')).toBe('win32/ia32')
    expect(ffprobeStaticDir('linux', 'x64')).toBe('linux/x64')
    expect(ffprobeStaticDir('linux', 'ia32')).toBe('linux/ia32')
    expect(ffprobeStaticDir('darwin', 'x64')).toBe('darwin/x64')
    expect(ffprobeStaticDir('darwin', 'arm64')).toBe('darwin/arm64')
  })

  it('returns null for combinations upstream does not ship', () => {
    // No win32/arm64 or linux/arm64 binaries exist in ffprobe-static; the
    // resolver must fail loudly instead of embedding a foreign-arch binary.
    expect(ffprobeStaticDir('win32', 'arm64')).toBeNull()
    expect(ffprobeStaticDir('linux', 'arm64')).toBeNull()
    expect(ffprobeStaticDir('darwin', 'ia32')).toBeNull()
    expect(ffprobeStaticDir('freebsd', 'x64')).toBeNull()
    expect(ffprobeStaticDir('win32', 'ppc64')).toBeNull()
  })
})

describe('resolveBinaryPath', () => {
  // Expected paths go through path.join so the assertions hold on any host.
  it('resolves dev (node_modules) layouts per platform', () => {
    expect(resolveBinaryPath('ffmpeg', {
      isPackaged: false, appPath: '/root', platform: 'win32', arch: 'x64'
    })).toBe(path.join('/root', 'node_modules', 'ffmpeg-static', 'ffmpeg.exe'))
    expect(resolveBinaryPath('ffmpeg', {
      isPackaged: false, appPath: '/root', platform: 'linux', arch: 'x64'
    })).toBe(path.join('/root', 'node_modules', 'ffmpeg-static', 'ffmpeg'))
    expect(resolveBinaryPath('ffprobe', {
      isPackaged: false, appPath: '/root', platform: 'darwin', arch: 'arm64'
    })).toBe(path.join('/root', 'node_modules', 'ffprobe-static', 'bin', 'darwin', 'arm64', 'ffprobe'))
  })

  it('resolves packaged layouts under resources/bin', () => {
    expect(resolveBinaryPath('ffmpeg', {
      isPackaged: true, appPath: '/app', resourcesPath: '/app/res', platform: 'win32', arch: 'x64'
    })).toBe(path.join('/app', 'res', 'bin', 'ffmpeg.exe'))
    expect(resolveBinaryPath('ffprobe', {
      isPackaged: true, appPath: '/app', resourcesPath: '/app/res', platform: 'darwin', arch: 'x64'
    })).toBe(path.join('/app', 'res', 'bin', 'ffprobe'))
  })

  it('throws instead of returning a foreign-arch ffprobe', () => {
    expect(() =>
      resolveBinaryPath('ffprobe', {
        isPackaged: false, appPath: '/root', platform: 'linux', arch: 'arm64'
      })
    ).toThrow(/linux\/arm64/)
  })
})