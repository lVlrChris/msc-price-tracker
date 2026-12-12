import { app, screen, type BrowserWindow, type Rectangle } from 'electron';
import fs from 'node:fs';
import path from 'node:path';

// Where each window was, so it opens there again. Saved right after every move or
// resize, not on close: in development the app is usually killed (Ctrl+C, a nodemon
// restart), and then no close event ever runs.

type Saved = { bounds: Rectangle; maximized: boolean };
type WindowName = 'main' | 'scanPanel';
// Also kept here: whether the scan panel is attached to the game window (panel-dock.ts).
type Stored = Partial<Record<WindowName, Saved>> & { scanPanelDocked?: boolean };

function file(): string {
  return path.join(app.getPath('userData'), 'window-bounds.json');
}

function readAll(): Stored {
  try {
    return JSON.parse(fs.readFileSync(file(), 'utf8'));
  } catch {
    return {}; // first start, or an unreadable file: use the defaults
  }
}

// Only if it is still on a connected screen (a monitor may have been unplugged).
function onScreen(bounds: Rectangle): boolean {
  return screen
    .getAllDisplays()
    .some(
      ({ workArea: a }) =>
        bounds.x < a.x + a.width &&
        bounds.x + bounds.width > a.x &&
        bounds.y < a.y + a.height &&
        bounds.y + bounds.height > a.y,
    );
}

export function savedWindow(name: WindowName): Saved | null {
  const saved = readAll()[name];
  return saved && onScreen(saved.bounds) ? saved : null;
}

export function savedPanelDocked(): boolean {
  return readAll().scanPanelDocked === true;
}

export function savePanelDocked(docked: boolean): void {
  const all = readAll();
  all.scanPanelDocked = docked;
  fs.writeFileSync(file(), JSON.stringify(all));
}

export function rememberBounds(window: BrowserWindow, name: WindowName): void {
  let timer: NodeJS.Timeout | undefined;
  const save = () => {
    // A drag fires 'move' many times a second: write once it has settled.
    clearTimeout(timer);
    timer = setTimeout(() => {
      if (window.isDestroyed() || window.isMinimized()) return;
      // getNormalBounds: the size it returns to when un-maximised.
      const all = readAll();
      all[name] = { bounds: window.getNormalBounds(), maximized: window.isMaximized() };
      fs.writeFileSync(file(), JSON.stringify(all));
    }, 400);
  };
  window.on('move', save);
  window.on('resize', save);
  window.on('maximize', save);
  window.on('unmaximize', save);
}
