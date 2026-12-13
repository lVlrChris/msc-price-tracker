import { BrowserWindow, screen, type Rectangle } from 'electron';
import { windowIcon } from './app-icon.js';
import { rememberBounds, savedWindow } from './window-bounds.js';

// The game panel: its own narrow window that sits beside the game while you scan shops or train
// (src/scan/ScanPanel.tsx, src/training/TrainingPanel.tsx; main.ts picks which).
// It opens where you last put it; the first time, at the right of the screen. It can also be
// attached to the side of the game window (panel-dock.ts).

const DEFAULT_WIDTH = 520;
const DEFAULT_HEIGHT = 860;
// Wide enough for a shop row's name and price side by side without crowding.
const MIN_WIDTH = 480;
export const PANEL_MIN_HEIGHT = 420;

let panel: BrowserWindow | null = null;

function defaultBounds(): Rectangle {
  const { workArea } = screen.getPrimaryDisplay();
  const height = Math.min(DEFAULT_HEIGHT, workArea.height);
  return {
    width: DEFAULT_WIDTH,
    height,
    x: workArea.x + workArea.width - DEFAULT_WIDTH - 16,
    y: workArea.y + Math.round((workArea.height - height) / 2),
  };
}

type OpenOptions = {
  preload: string;
  load: (window: BrowserWindow) => void;
  onClosed: () => void;
  // A new panel window was made (not called when it was already open).
  onCreated: (window: BrowserWindow) => void;
  // Opened because you switched to the game: show it without taking the game's focus.
  inactive?: boolean;
};

// Shows the panel above the game but leaves the keyboard with the game. showInactive shows
// (or un-minimises) a window without activating it, but leaves it where it was in the
// window order, often behind the game. moveTop can't fix that: from an app that isn't in
// front, Windows reports success and leaves the window where it is (seen on the real game,
// 2026-11-07). Making it always-on-top lifts it above everything, and switching that off
// again leaves it at the top of the normal windows: above the game, still not active.
export function raiseScanPanel(): void {
  if (!panel) return;
  panel.showInactive();
  panel.setAlwaysOnTop(true);
  panel.setAlwaysOnTop(false);
}

export function openScanPanel({
  preload,
  load,
  onClosed,
  onCreated,
  inactive,
}: OpenOptions): BrowserWindow {
  if (panel) {
    if (inactive) raiseScanPanel();
    else {
      panel.show();
      panel.focus();
    }
    return panel;
  }

  panel = new BrowserWindow({
    ...(savedWindow('scanPanel')?.bounds ?? defaultBounds()),
    // A new window shows itself, and takes focus, as it is created. When it must not take
    // focus, it starts hidden and is shown inactive once its first paint is ready.
    show: !inactive,
    minWidth: MIN_WIDTH,
    minHeight: PANEL_MIN_HEIGHT,
    // Until its page names its mode.
    title: 'Game panel · MapleStory Price Tracker',
    icon: windowIcon(),
    backgroundColor: '#171917',
    // No Windows title bar: the panel's header is its title bar (drag it by the header), and
    // End is its close, so it has no window buttons of its own.
    frame: false,
    // A side panel has no use for the whole screen, and a double-click on the header would
    // otherwise maximise it.
    maximizable: false,
    webPreferences: {
      preload,
      contextIsolation: true,
      nodeIntegration: false,
      // The scan loop runs here and must keep its pace while the game has focus.
      backgroundThrottling: false,
    },
  });

  const window = panel;
  rememberBounds(window, 'scanPanel');
  onCreated(window);
  if (inactive) window.once('ready-to-show', raiseScanPanel);
  window.on('closed', () => {
    panel = null;
    onClosed();
  });

  load(window);
  return window;
}

export function getScanPanel(): BrowserWindow | null {
  return panel;
}
