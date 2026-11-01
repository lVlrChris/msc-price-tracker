import { app, BrowserWindow, screen, type Rectangle } from 'electron';
import fs from 'node:fs';
import path from 'node:path';

// The scan panel: its own narrow window that sits beside the game while you scan.
// It remembers where you put it; the first time it opens at the right of the screen.

const DEFAULT_WIDTH = 360;
const DEFAULT_HEIGHT = 780;

let panel: BrowserWindow | null = null;

function boundsFile(): string {
  return path.join(app.getPath('userData'), 'scan-panel-bounds.json');
}

// The last position, if it is still on a connected screen (a monitor may be gone).
function savedBounds(): Rectangle | null {
  try {
    const bounds = JSON.parse(fs.readFileSync(boundsFile(), 'utf8')) as Rectangle;
    const visible = screen.getAllDisplays().some(({ workArea: a }) =>
      bounds.x < a.x + a.width && bounds.x + bounds.width > a.x && bounds.y < a.y + a.height && bounds.y + bounds.height > a.y,
    );
    return visible ? bounds : null;
  } catch {
    return null;
  }
}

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
    ...(savedBounds() ?? defaultBounds()),
    minWidth: 320,
    minHeight: 420,
    title: 'Scanning · MapleStory Price Tracker',
    backgroundColor: '#1b1512',
    // Stays visible when you click into the game beside it.
    alwaysOnTop: true,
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
  window.on('close', () => {
    fs.writeFileSync(boundsFile(), JSON.stringify(window.getBounds()));
  });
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
