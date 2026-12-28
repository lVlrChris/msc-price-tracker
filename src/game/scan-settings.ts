import type { CaptureSource, ShopTemplate } from '../../shared/types';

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

export const OVERLAY_KEY = 'overlayOnGame';

// Whether the scan marks shop rows on the game itself (src/scan/overlay.ts). On by default.
export function loadOverlayOn(): boolean {
  return localStorage.getItem(OVERLAY_KEY) !== 'false';
}

export function saveOverlayOn(on: boolean) {
  localStorage.setItem(OVERLAY_KEY, String(on));
}

const COLLECT_FRAMES_KEY = 'collectTestFrames';

// Whether the scan keeps a frame now and then for test data (src/game/frame-keeper.ts). Off by default.
export function loadCollectFrames(): boolean {
  return localStorage.getItem(COLLECT_FRAMES_KEY) === 'true';
}

export function saveCollectFrames(collect: boolean) {
  localStorage.setItem(COLLECT_FRAMES_KEY, String(collect));
}

const MEASURE_SPEED_KEY = 'measureScanSpeed';

// Whether the scan writes how long each look takes (src/game/scan-timing.ts). Off by default.
export function loadMeasureSpeed(): boolean {
  return localStorage.getItem(MEASURE_SPEED_KEY) === 'true';
}

export function saveMeasureSpeed(measure: boolean) {
  localStorage.setItem(MEASURE_SPEED_KEY, String(measure));
}
