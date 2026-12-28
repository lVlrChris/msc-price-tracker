import type { CaptureSource, SyncStatus } from '../../shared/types';
import { findWindow } from '../game/scan-settings';

// The Settings menu: its pages in order, and the line under each name that says how that part is
// doing now, so you only open the page you need. '…' while the answer isn't in yet.

export type SettingsPage = 'game' | 'alerts' | 'appearance' | 'sync' | 'about' | 'developer';

export const SETTINGS_PAGES: { id: SettingsPage; label: string }[] = [
  { id: 'game', label: 'Game' },
  { id: 'alerts', label: 'Alerts' },
  { id: 'appearance', label: 'Appearance' },
  { id: 'sync', label: 'Sync' },
  { id: 'about', label: 'About' },
  { id: 'developer', label: 'Developer' },
];

// `windows`: the open windows, or null while they're being listed.
export function gameLine(
  windows: CaptureSource[] | null,
  windowName: string | null,
  calibrated: boolean,
): string {
  if (windows === null) return '…';
  if (windowName === null || !calibrated) return 'Needs setup';
  return findWindow(windows, windowName) ? 'Ready to scan' : 'Game not open';
}

export function alertsLine(soundLabel: string | null, volume: number): string {
  return soundLabel === null ? 'Off' : `${soundLabel} · ${Math.round(volume * 100)}%`;
}

const SYNC_LINES: Record<Extract<SyncStatus, { on: true }>['state'], string> = {
  starting: 'Connecting…',
  syncing: 'Syncing…',
  'up-to-date': 'Up to date',
  offline: 'Server not reached',
  'not-paired': 'Not paired anymore',
  failing: 'Has a problem',
};

export function syncLine(status: SyncStatus | null): string {
  if (status === null) return '…';
  if (!status.on) return 'Off';
  // Everything else is in, but a kind that's on hold isn't: "Up to date" would hide that.
  if (status.state === 'up-to-date' && status.paused.length > 0) return 'Partly on hold';
  return SYNC_LINES[status.state];
}

// `ready`: the newer version that's downloaded and waits for a restart.
export function aboutLine(version: string | null, ready: string | null): string {
  if (ready !== null) return `Update ${ready} is ready`;
  return version === null ? '…' : `Version ${version}`;
}

export function developerLine(collectFrames: boolean, measureSpeed: boolean): string {
  if (collectFrames && measureSpeed) return 'Frames and timings on';
  if (collectFrames) return 'Test frames on';
  return measureSpeed ? 'Timings on' : 'Off';
}
