import { screen, type BrowserWindow } from 'electron'
import path from 'node:path'
import fs from 'node:fs'
import { userDir } from './config'
import { resolveWindowState, type WindowState } from './windowBounds'

const stateFile = (): string => path.join(userDir(), 'window-state.json')

export function loadWindowState(): WindowState {
  let saved: unknown
  try {
    saved = JSON.parse(fs.readFileSync(stateFile(), 'utf8'))
  } catch {
    /* First launch, or an unreadable file: use the defaults. */
  }
  return resolveWindowState(
    saved,
    screen.getAllDisplays().map((display) => display.workArea)
  )
}

export function saveWindowState(window: BrowserWindow): void {
  try {
    // Normal bounds, so leaving maximised or fullscreen returns to the old size.
    const state: WindowState = {
      bounds: window.getNormalBounds(),
      maximized: window.isMaximized()
    }
    fs.writeFileSync(stateFile(), JSON.stringify(state))
  } catch (error) {
    console.warn('Could not save the window state', error)
  }
}
