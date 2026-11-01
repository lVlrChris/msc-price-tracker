import type { CaptureSource, ShopTemplate } from '../shared/types';

// What scan setup remembers between scans. Both windows load the app from the same
// origin, so they share this localStorage: setup (main window) writes, the panel reads.

const TEMPLATE_KEY = 'shopTemplate';
const WINDOW_KEY = 'scanWindowName';

export function loadTemplate(): ShopTemplate | null {
  try {
    const parsed = JSON.parse(localStorage.getItem(TEMPLATE_KEY) ?? 'null');
    // Templates saved before row reading existed lack layoutOrigin: calibrate again.
    return parsed?.layoutOrigin ? parsed : null;
  } catch {
    return null;
  }
}

export function saveTemplate(template: ShopTemplate) {
  localStorage.setItem(TEMPLATE_KEY, JSON.stringify(template));
}

// Window ids change every time the game starts, so the window is remembered by its title.
export function loadWindowName(): string | null {
  return localStorage.getItem(WINDOW_KEY);
}

export function saveWindowName(name: string) {
  localStorage.setItem(WINDOW_KEY, name);
}

export function findWindow(windows: CaptureSource[], name: string | null): CaptureSource | null {
  return windows.find((w) => w.name === name) ?? null;
}

const KEEP_CAPTURES_KEY = 'keepCaptures';

// Whether the scan keeps each new shop capture for test fixtures (off by default).
export function loadKeepCaptures(): boolean {
  return localStorage.getItem(KEEP_CAPTURES_KEY) === 'true';
}

export function saveKeepCaptures(keep: boolean) {
  localStorage.setItem(KEEP_CAPTURES_KEY, String(keep));
}
