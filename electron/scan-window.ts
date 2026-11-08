import { BrowserWindow, screen, type Rectangle } from 'electron';
import { rememberBounds, savedWindow } from './window-bounds.js';

// The scan panel: its own narrow window that sits beside the game while you scan.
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
// (or un-minimises) a window without activating it; on its own, Windows may leave it
// behind the window in front, so moveTop lifts it, also without activating it.
export function raiseScanPanel(): void {
  if (!panel) return;
  panel.showInactive();
  panel.moveTop();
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
    title: 'Scanning · MapleStory Price Tracker',
    backgroundColor: '#171917',
    autoHideMenuBar: true,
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
