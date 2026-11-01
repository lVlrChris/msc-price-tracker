import type { CaptureSource, ShopTemplate } from '../shared/types'

// What scan setup remembers between scans. Both windows load the app from the same
// origin, so they share this localStorage: setup (main window) writes, the panel reads.

const TEMPLATE_KEY = 'shopTemplate'
const WINDOW_KEY = 'scanWindowName'

export function loadTemplate(): ShopTemplate | null {
  try {
    const parsed = JSON.parse(localStorage.getItem(TEMPLATE_KEY) ?? 'null')
    // Templates saved before row reading existed lack layoutOrigin: calibrate again.
    return parsed?.layoutOrigin ? parsed : null
  } catch {
    return null
  }
}

export function saveTemplate(template: ShopTemplate) {
  localStorage.setItem(TEMPLATE_KEY, JSON.stringify(template))
}

// Window ids change every time the game starts, so the window is remembered by its title.
export function loadWindowName(): string | null {
  return localStorage.getItem(WINDOW_KEY)
}

export function saveWindowName(name: string) {
  localStorage.setItem(WINDOW_KEY, name)
}

export function findWindow(windows: CaptureSource[], name: string | null): CaptureSource | null {
  return windows.find((w) => w.name === name) ?? null
}

const KEEP_CAPTURES_KEY = 'keepCaptures'

// Whether the scan keeps each new shop capture for test fixtures (off by default).
export function loadKeepCaptures(): boolean {
  return localStorage.getItem(KEEP_CAPTURES_KEY) === 'true'
}

export function saveKeepCaptures(keep: boolean) {
  localStorage.setItem(KEEP_CAPTURES_KEY, String(keep))
}

const INTERVAL_KEY = 'scanIntervalSeconds'
export const MIN_INTERVAL_S = 0.2 // faster keeps a CPU core busy and can make the game stutter
export const MAX_INTERVAL_S = 30

export function isValidInterval(seconds: number): boolean {
  return seconds >= MIN_INTERVAL_S && seconds <= MAX_INTERVAL_S
}

// How long the scan waits between looks at the game.
export function loadInterval(): number {
  const seconds = Number(localStorage.getItem(INTERVAL_KEY))
  return isValidInterval(seconds) ? seconds : 2
}

export function saveInterval(seconds: number) {
  localStorage.setItem(INTERVAL_KEY, String(seconds))
}

// Calls `listener` when another window (Settings) changes the interval. The browser
// fires 'storage' only in the *other* windows of the same origin, which is exactly
// what the scan panel needs. Returns a function that stops listening.
export function onIntervalChange(listener: (seconds: number) => void): () => void {
  const handler = (event: StorageEvent) => {
    if (event.key === INTERVAL_KEY) listener(loadInterval())
  }
  window.addEventListener('storage', handler)
  return () => window.removeEventListener('storage', handler)
}
