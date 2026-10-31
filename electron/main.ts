import { app, BrowserWindow, ipcMain } from 'electron';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { checkDbHealth } from './db.js';
import { runMigrations } from './migrate.js';
import { listWindows } from './capture.js';
import { readShop } from './ocr.js';
import { isShopRow, saveShopSnapshot } from './shop-snapshots.js';
import { getDataSummary, getItemOverview, listItems } from './lookup.js';
import { listSessions, startSession, endSession } from './scan-sessions.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

let mainWindow: BrowserWindow | null = null;

dotenv.config();

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 1100,
    minHeight: 700,
    backgroundColor: '#0d1117',
    title: 'MapleStory Price Tracker',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      // Scan mode runs while this window is behind the game. By default Chromium
      // slows timers in hidden windows (eventually to once a minute).
      backgroundThrottling: false,
    },
  });

  const devServerUrl = process.env.VITE_DEV_SERVER_URL ?? 'http://localhost:5173';

  if (!app.isPackaged) {
    void mainWindow.loadURL(devServerUrl);
    mainWindow.webContents.openDevTools({ mode: 'detach' });
    return;
  }

  void mainWindow.loadFile(path.join(__dirname, '../dist/index.html'));
}

void app.whenReady().then(() => {
  // Don't block the window on this: if the DB is down, the app should still open
  // and the "Check DB connection" button will show why.
  runMigrations(path.join(__dirname, '../migrations'))
    .then((applied) => {
      if (applied.length > 0) console.log('Applied migrations:', applied);
    })
    .catch((error) => console.error(error));

  ipcMain.handle('app:get-shell-info', () => {
    return {
      electron: process.versions.electron,
      chrome: process.versions.chrome,
      node: process.versions.node,
      platform: process.platform,
    };
  });

  ipcMain.handle('db:check-health', () => checkDbHealth());

  ipcMain.handle('app:get-uptime', () => process.uptime());

  // Arguments from the renderer are untrusted input: check them before use.
  ipcMain.handle('sessions:start', (_event, sourceWindow: unknown) => {
    if (sourceWindow !== null && typeof sourceWindow !== 'string') {
      throw new Error('sourceWindow must be a string or null');
    }
    return startSession(sourceWindow);
  });

  ipcMain.handle('sessions:list', () => listSessions());
  ipcMain.handle('sessions:end', (_event, id: unknown) => {
    if (typeof id !== 'number' || !Number.isInteger(id)) {
      throw new Error('id must be an integer');
    }
    return endSession(id);
  });

  ipcMain.handle('capture:list-windows', () => listWindows(mainWindow?.getMediaSourceId()));

  ipcMain.handle('ocr:read-shop', (_event, frameImage: unknown, origin: unknown) => {
    if (typeof frameImage !== 'string' || !frameImage.startsWith('data:image/png;base64,')) {
      throw new Error('frameImage must be a PNG data URL');
    }
    if (
      typeof origin !== 'object' || origin === null ||
      !('x' in origin) || !('y' in origin) ||
      !Number.isInteger(origin.x) || !Number.isInteger(origin.y)
    ) {
      throw new Error('origin must be { x, y } integers');
    }
    return readShop(frameImage, { x: origin.x as number, y: origin.y as number });
  });

  ipcMain.handle('items:list', (_event, search: unknown) => {
    if (search !== null && (typeof search !== 'string' || search.length > 100)) {
      throw new Error('search must be null or a string of at most 100 characters');
    }
    return listItems(search?.trim() || null);
  });

  ipcMain.handle('items:summary', () => getDataSummary());

  ipcMain.handle('items:overview', (_event, name: unknown) => {
    if (typeof name !== 'string' || name.length === 0 || name.length > 200) {
      throw new Error('name must be a non-empty string of at most 200 characters');
    }
    return getItemOverview(name, 7, Intl.DateTimeFormat().resolvedOptions().timeZone);
  });

  ipcMain.handle('shops:save', (_event, input: unknown) => {
    if (typeof input !== 'object' || input === null) throw new Error('input must be an object');
    const { capturedAt, shopTitle, sellerName, shopImage, rows } = input as Record<string, unknown>;
    if (!(capturedAt instanceof Date) || Number.isNaN(capturedAt.getTime())) {
      throw new Error('capturedAt must be a valid Date');
    }
    if (typeof shopTitle !== 'string' || typeof sellerName !== 'string') {
      throw new Error('shopTitle and sellerName must be strings');
    }
    if (typeof shopImage !== 'string') throw new Error('shopImage must be a string');
    if (!Array.isArray(rows) || rows.length === 0 || !rows.every(isShopRow)) {
      throw new Error('rows must be a non-empty list of shop rows');
    }
    return saveShopSnapshot({ capturedAt, shopTitle, sellerName, shopImage, rows });
  });

  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
