<div align="center">

<img src="resources/icon.png" alt="BetterVLC icon" width="128">

# BetterVLC

**It plays your weird files. It just looks good while doing it.**

A desktop media player with VLC-class appetite and a calmer, more considered interface.

[![Latest release](https://img.shields.io/github/v/release/KVJForce/BetterVLC?style=for-the-badge&color=e0a458&label=release)](https://github.com/KVJForce/BetterVLC/releases/latest)
![Platforms](https://img.shields.io/badge/Windows%20%C2%B7%20macOS%20%C2%B7%20Linux-2c2c31?style=for-the-badge)
![License: MIT](https://img.shields.io/badge/license-MIT-8fae8b?style=for-the-badge)

### [⬇️ Download the latest version](https://github.com/KVJForce/BetterVLC/releases/latest)

[Features](#-what-it-does) · [Shortcuts](#%EF%B8%8F-keyboard-shortcuts) · [Under the hood](#-under-the-hood) · [Build it yourself](#%EF%B8%8F-build-it-yourself)

<br>

<img src="docs/images/player.png" alt="The player showing a sunset over mountains, with a preview frame above the timeline" width="100%">

</div>

<br>

## 🍿 The short version

You have a folder. In it: an `.mkv` with three audio tracks, an `.avi` from 2006,
and subtitles that are four seconds late. You would like to watch something
tonight.

BetterVLC plays the files VLC plays (MKV, AVI, MP4, TS, WebM, MP3, FLAC and
more) and treats your library, player and settings like **one coherent product**
instead of a stack of dialogs.

<br>

## ✨ What it does

<table>
<tr>
<td width="50%" valign="top">

### 🎞️ Eats almost anything
Friendly files play natively with hardware acceleration. MKV, AVI, TS, HEVC,
multi-track audio and other troublemakers go through FFmpeg on the fly.

</td>
<td width="50%" valign="top">

### 👀 Look before you leap
Hover the timeline to see that moment. Turn on ambient glow and the video's
colours spill into the black bars.

</td>
</tr>
<tr>
<td valign="top">

### 💬 Subtitles that fall into place
*Sync to audio* listens for speech and shifts (or re-speeds) the text to match.
No more tapping `+0.1s` forty times.

</td>
<td valign="top">

### 🎨 Subtitles that look right
SRT, ASS, SSA and VTT, embedded or external. Pick the typeface, size, colour,
outline and background, or let auto-selection choose the track.

</td>
</tr>
<tr>
<td valign="top">

### 📚 A real library
Add folders and BetterVLC scans them, watches for changes, remembers where you
stopped, and sorts by recency, title or length.

</td>
<td valign="top">

### 📡 Streams and playlists
HTTP(S), HLS, RTSP, RTMP and UDP URLs, plus M3U/M3U8 and PLS playlists.

</td>
</tr>
<tr>
<td valign="top">

### 🎛️ All the knobs
Chapters, A–B loop, 0.25× to 4× speed, 10-band equalizer, rotation, zoom,
colour filters, snapshots, picture-in-picture and a mini player.

</td>
<td valign="top">

### 🖥️ Behaves like a desktop app
Frameless window, media keys, drag-and-drop, "Open with", single instance, and
it remembers where you left the window.

</td>
</tr>
</table>

<br>

## 📸 Take a look

**Home.** Your files, with pictures. Revolutionary, we know.

<img src="docs/images/home.png" alt="Home screen with a grid of recently added videos" width="100%">

**`Ctrl+K`.** Type what you want. Skip the menu safari.

<img src="docs/images/command-palette.png" alt="Command palette listing playback and navigation actions" width="100%">

Dark and light themes, and five accents: **Lamp**, **Ice**, **Rose**, **Moss**
and **Slate**.

<br>

## 📦 Install

Grab a build from the [latest release](https://github.com/KVJForce/BetterVLC/releases/latest):

| You're on   | Pick this                                |
| ----------- | ---------------------------------------- |
| 🪟 Windows  | `Setup.exe` (installer) or `Portable.exe` |
| 🍎 macOS    | `.dmg` (`arm64` for Apple Silicon)       |
| 🐧 Linux    | `.AppImage` or `.deb`                    |

> [!NOTE]
> Releases are unsigned, so your operating system may warn you the first time.
> On Windows, that is SmartScreen.

**Updates take care of themselves.** Installed builds check GitHub Releases on
launch and every six hours, download in the background, and offer **Restart now**
or **Later** (which installs when you quit). Portable builds run from a
temporary directory and do not update themselves. Builds made before the updater
existed need one last manual install.

<br>

## ⌨️ Keyboard shortcuts

Your mouse can take the evening off.

| Keys           | Action                          |
| -------------- | ------------------------------- |
| `Space`        | Play / pause                    |
| `←` / `→`      | Skip 10 seconds (configurable)  |
| `↑` / `↓`      | Volume up / down                |
| `F`            | Fullscreen                      |
| `M`            | Mute                            |
| `Ctrl+K`       | Command palette                 |

<details>
<summary><b>Show all the others</b></summary>

<br>

| Keys           | Action                           |
| -------------- | -------------------------------- |
| `J` / `L`      | Skip 10 seconds                  |
| `Esc`          | Close panel, drawer or player    |
| `N` / `P`      | Next / previous in the queue     |
| `S`            | Cycle subtitles                  |
| `A`            | Cycle audio tracks               |
| `[` / `]`      | Decrease / increase speed        |
| `Q` / `I`      | Queue / media info drawer        |
| `Ctrl+O`       | Open files                       |
| `Ctrl+Shift+O` | Add a library folder             |
| `Ctrl+U`       | Open a stream URL                |
| `Ctrl+L`       | Jump to the library              |
| `Ctrl+,`       | Settings                         |

</details>

<br>

## 🔧 Under the hood

```mermaid
flowchart LR
    A[Your file] --> B{Can the browser<br>engine play it?}
    B -- Yes --> C[Native playback<br>no remuxing]
    B -- No --> D[FFmpeg<br>remux or transcode]
    D --> E[Fragmented MP4 over<br>Media Source Extensions]
    C --> F((Enjoy))
    E --> F
```

| Layer      | Choice                                                     |
| ---------- | ---------------------------------------------------------- |
| Shell      | Electron 45                                                |
| UI         | React 19, TypeScript, Framer Motion, Lucide                |
| State      | Zustand (settings, library, player, history, UI)           |
| Build      | electron-vite 6, Vite 8                                    |
| Media      | HTML5 `<video>`, Media Source Extensions, FFmpeg / FFprobe |
| Typography | Inter Variable, Space Grotesk Variable (bundled)           |

BetterVLC does **not** bind libVLC. VLC's source and installed binaries were used
as behavioural references for things like A–B loop, chapter navigation, track
selection, playback speed and snapshots.

<br>

## 🛠️ Build it yourself

```bash
npm install
npm run dev        # Electron + Vite with hot reload
npm test           # unit tests
npm run typecheck  # main, preload and renderer type checks
npm run build      # production bundles in out/
npm run dist       # installers for your platform in release/
```

Development uses the FFmpeg and FFprobe binaries from `ffmpeg-static` and
`ffprobe-static`. Packaged builds copy both to `resources/bin`.

<details>
<summary><b>Project layout</b></summary>

```
src/
  main/              Electron main process
    index.ts         window, IPC, media keys, open-with
    updater.ts       GitHub Releases auto-update
    library.ts       recursive scan, persistence, file watching
    probe.ts         ffprobe metadata, playback planning
    streamServer.ts  fMP4 pipeline, range requests, subtitle conversion
    playlists.ts     M3U / PLS parsing
    thumbnails.ts    artwork extraction
  preload/           typed contextBridge API
  renderer/
    src/
      pages/         Home, Library, Queue, Settings
      components/    player, chrome, drawers, palette, cards
      store/         Zustand stores
      lib/           playback controller, subtitles, formatting, actions
      styles/        design tokens and feature styles
  shared/            IPC types and contracts
```

</details>

<details>
<summary><b>How releases happen</b></summary>

<br>

Every push to `main` runs `.github/workflows/release.yml`. It typechecks, tests
and builds for Windows, Linux and macOS into a draft GitHub Release versioned
`1.0.<workflow run number>`. Intel and Apple Silicon Macs are built on separate
machines. The release is published only when every build succeeds; otherwise it
stays a draft that users never see. The version is injected at build time, so
`package.json` does not change for a release.

</details>

<br>

## 🚧 What it doesn't do (on purpose)

<details>
<summary><b>The honest list</b></summary>

<br>

- DRM-protected content and Blu-ray menus are out of scope.
- *Sync to audio* needs a local file and a text subtitle track. It corrects one
  overall shift and frame-rate drift, not timing that changes partway through,
  such as around added or removed scenes.
- Bitmap subtitle formats (PGS, VobSub) are detected but cannot be converted to
  text for the custom overlay.
- Compatibility playback is software-transcoded; very high-bitrate 4K files
  benefit from the resolution cap in Settings.
- Streaming from a URL depends on FFmpeg's protocol support and the source's
  seekability.
- The playback queue is session-only. A restored queue could contain ad-hoc files
  and subtitle tokens that no longer resolve, so the player starts clean.
- Watch history follows filesystem identity (`device:inode`), so renaming a file
  keeps its resume point. Library cards and thumbnails are keyed by path, so a
  rename refreshes those. Removing and re-adding a file starts its history over.

</details>

<br>

---

<div align="center">

**MIT licensed.** Now go watch something. 🍿

<sub>BetterVLC is an independent project inspired by the legendary VLC media player.<br>
It is not affiliated with or endorsed by VideoLAN.</sub>

</div>
