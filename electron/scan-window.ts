import { BrowserWindow, screen, type Rectangle } from 'electron';
import { rememberBounds, savedWindow } from './window-bounds.js';

// The scan panel: its own narrow window that sits beside the game while you scan.
// It opens where you last put it; the first time, at the right of the screen.

const DEFAULT_WIDTH = 360;
const DEFAULT_HEIGHT = 780;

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
};

export function openScanPanel({ preload, load, onClosed }: OpenOptions): BrowserWindow {
  if (panel) {
    panel.show();
    panel.focus();
    return panel;
  }

  panel = new BrowserWindow({
    ...(savedWindow('scanPanel')?.bounds ?? defaultBounds()),
    minWidth: 320,
    minHeight: 420,
    title: 'Scanning · MapleStory Price Tracker',
    backgroundColor: '#1b1512',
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
