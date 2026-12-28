import type { OverlayScene } from '../../shared/types';
import { loadOverlayOn, OVERLAY_KEY } from '../game/scan-settings';

// The marks on the game window (docs/overlay-plan.md), unless Settings → Game → "Overlay on game"
// is off. The scan keeps saying what to mark either way: a shop whose pixels stay the same isn't
// read again, so turning the overlay on has only the last scene to show.
let latest: OverlayScene | null = null;

// The overlay is extra: a failed message mustn't stop the scan.
function send() {
  window.shellApi.showOverlay(loadOverlayOn() ? latest : null).catch(() => {});
}

export function showOverlay(scene: OverlayScene | null) {
  latest = scene;
  send();
}

// While scanning: a change in Settings counts at once. It's made in the main window, and `storage`
// is how the panel's window hears of it. Returns a function that stops listening.
export function followOverlaySetting(): () => void {
  const onStorage = (event: StorageEvent) => {
    if (event.key === OVERLAY_KEY) send();
  };
  window.addEventListener('storage', onStorage);
  return () => window.removeEventListener('storage', onStorage);
}
