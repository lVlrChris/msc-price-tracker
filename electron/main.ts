import { app, BrowserWindow, ipcMain, protocol, shell } from 'electron';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { checkDbHealth, whenMigrated } from './db.js';
import { importItemsIfEmpty } from './item-import.js';
import {
  getCandidatesOf,
  identifyListing,
  matchNewNames,
  resolveNames,
  withIconVerdicts,
} from './item-matching.js';
import {
  getInventoryOverview,
  isShopListEntry,
  removeShopListEntry,
  setShopListEntry,
} from './inventory-overview.js';
import { createInventoryReader, iconItemIds, isGridRead } from './inventory-read.js';
import { createIconStore, fetchMissingIcons, ICON_SCHEME, iconIdFromUrl } from './item-icons.js';
import { listWindows } from './capture.js';
import { getMapCatalog, importMapsIfEmpty } from './map-import.js';
import { mapFromLines } from './map-matching.js';
import { readMapLines, readShop } from './ocr.js';
import { forgetIconList, useIconCache } from './icon-presence.js';
import { iconStrip } from './shop-icons.js';
import { isShopRow, saveShopSnapshot } from './shop-snapshots.js';
import { hoveredListing, isShopTooltip, rememberRows, type SlotMemory } from './hovered-listing.js';
import type { SavedShop } from '../shared/types.js';
import { getDataSummary, getItemOverview, listItems, listUnidentified } from './lookup.js';
import {
  correctListing,
  getItemListings,
  getListingVisit,
  setListingExcluded,
} from './item-listings.js';
import { getPriceContext, isItemRef, isItemRefList } from './price-context.js';
import { isWatchMatchInputList, watchMatch } from './watch-match.js';
import { closeStaleSessions, listSessions, startSession, endSession } from './scan-sessions.js';
import { getScanPanel, openScanPanel, raiseScanPanel } from './scan-window.js';
import { isOverlayScene, Overlay } from './overlay.js';
import { GameFocus, isGameFocusConfig } from './game-focus.js';
import { WindowLocator } from './window-locator.js';
import { rememberBounds, savedWindow } from './window-bounds.js';
import { capturesFolder, isKeepCaptureInput, keepCapture } from './captures.js';
import { isRgbaImage, toNativeImage } from './rgba-image.js';
import type { MainView } from '../shared/types.js';
import {
  getWatchlistOverview,
  listWatchlist,
  MAX_MESOS,
  unwatchItem,
  watchItem,
} from './watchlist.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const preload = path.join(__dirname, 'preload.cjs');

let mainWindow: BrowserWindow | null = null;
// The session the scan panel is running, so closing the panel (even with its ✕) ends it.
let panelSessionId: number | null = null;
// Asks Windows where the game is and which window is in front (one PowerShell helper).
const locator = new WindowLocator();
// Marks on the game while scanning; its window opens with the first marks.
const overlay = new Overlay({
  preload,
  load: (window) => loadRenderer(window, 'overlay'),
  ownWindows: () => [mainWindow, getScanPanel()],
  locator,
});
// Brings the scan panel up when you switch to the game, without taking its focus.
const gameFocus = new GameFocus({
  locator,
  panelOpen: () => getScanPanel() !== null,
  raisePanel: raiseScanPanel,
  openPanel: () => showScanPanel({ inactive: true }),
});
// Why the panel closed, for the main window: End, or a problem that needs setup.
let afterPanel: MainView = 'scan-ended';
// The last reading of each slot in the current shop visit, to tell which listing a
// tooltip belongs to (hovered-listing.ts). Scans save one capture at a time.
let slotMemory: SlotMemory | null = null;

dotenv.config();

// One copy of the app at a time: a second launch just brings the first window forward.
// Startup relies on this too: any scan session still open at launch must be a leftover.
if (!app.requestSingleInstanceLock()) {
  app.exit(0);
}
app.on('second-instance', () => {
  if (!mainWindow) return;
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.focus();
});

// item-icon:// serves item icons to the renderer. Declared before the app is ready, as
// Electron requires; `standard` makes it parse like http (item-icon://item/2000000).
protocol.registerSchemesAsPrivileged([
  { scheme: ICON_SCHEME, privileges: { standard: true, secure: true } },
]);

function createWindow() {
  const saved = savedWindow('main');
  mainWindow = new BrowserWindow({
    width: 1400,
    height: 900,
    ...saved?.bounds, // where you left it last time
    minWidth: 1100,
    minHeight: 700,
    backgroundColor: '#171917',
    title: 'MapleStory Price Tracker',
    webPreferences: {
      preload,
      contextIsolation: true,
      nodeIntegration: false,
      // Scan mode runs while this window is behind the game. By default Chromium
      // slows timers in hidden windows (eventually to once a minute).
      backgroundThrottling: false,
    },
  });

  if (saved?.maximized) mainWindow.maximize();
  rememberBounds(mainWindow, 'main');

  // Closing the main window quits the app, so a scan panel left open would be orphaned.
  mainWindow.on('closed', () => {
    mainWindow = null;
    gameFocus.stop();
    locator.stop();
    getScanPanel()?.close();
  });

  loadRenderer(mainWindow);
}

// Both windows run the same React app; the hash picks the screen (#scan = scan panel).
function loadRenderer(window: BrowserWindow, hash?: string) {
  if (!app.isPackaged) {
    const devServerUrl = process.env.VITE_DEV_SERVER_URL ?? 'http://localhost:5173';
    void window.loadURL(hash ? `${devServerUrl}#${hash}` : devServerUrl);
    // Not for the narrow panel: Ctrl+Shift+I opens its DevTools when needed.
    if (!hash) window.webContents.openDevTools({ mode: 'detach' });
    return;
  }
  void window.loadFile(path.join(__dirname, '../dist/index.html'), { hash });
}

// inactive: opened because you switched to the game, so the game keeps the keyboard.
function showScanPanel({ inactive = false } = {}) {
  afterPanel = 'scan-ended';
  openScanPanel({
    preload,
    load: (panel) => loadRenderer(panel, 'scan'),
    onClosed: scanPanelClosed,
    inactive,
  });
}

function scanPanelClosed() {
  overlay.stop();
  gameFocus.panelClosed();
  // Normally the panel ended its session before closing; this covers the ✕ and crashes.
  if (panelSessionId !== null) {
    endSession(panelSessionId).catch(() => {}); // already ended is fine
    panelSessionId = null;
  }
  if (!mainWindow) return;
  mainWindow.webContents.send('main:show', afterPanel);
  // Problems that need setup bring the main window forward; after End it just updates.
  if (afterPanel !== 'scan-ended') {
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
  }
}

// Like ipcMain.handle, for handlers that query the database: they wait until the
// migrations have run, so a first query on a fresh install never hits a missing table.
function handleDb(channel: string, listener: Parameters<typeof ipcMain.handle>[1]) {
  ipcMain.handle(channel, async (event, ...args) => {
    await whenMigrated();
    return listener(event, ...args);
  });
}

// Closes sessions left open by a crash, once per start. A new scan must wait for this,
// or the cleanup could close that scan's brand-new session too.
let staleSessionsClosed: Promise<void> | null = null;
function whenStaleSessionsClosed(): Promise<void> {
  staleSessionsClosed ??= whenMigrated()
    .then(closeStaleSessions)
    .then((closed) => {
      if (closed > 0) console.log(`Closed ${closed} scan session(s) left open by an earlier run`);
    })
    .catch((error: unknown) => {
      staleSessionsClosed = null; // try again next time (e.g. the database was down)
      throw error;
    });
  return staleSessionsClosed;
}

// Brings the schema up to date, closes leftover sessions, downloads the item and map lists
// on the first start, and matches scanned names that don't have an item yet.
async function prepareDatabase() {
  await whenMigrated();
  await whenStaleSessionsClosed();
  const imported = await importItemsIfEmpty();
  if (imported !== null) console.log(`Imported ${imported} items from maplestory.io`);
  const matched = await matchNewNames();
  if (matched > 0) console.log(`Matched ${matched} scanned names to items`);
  // Without the map list shops still save, with the map names as read: it tries again next start.
  const importedMaps = await importMapsIfEmpty().catch((error) => console.error(error));
  if (importedMaps) console.log(`Imported ${importedMaps} maps from maplestory.io`);
}

void app.whenReady().then(() => {
  // Don't block the window on this: if the DB is down, the app should still open
  // and the "Check DB connection" button will show why.
  prepareDatabase().catch((error) => console.error(error));

  // Icons are cached in the app's own data folder (%APPDATA%/ms-price-tracker/item-icons).
  const iconCache = path.join(app.getPath('userData'), 'item-icons');
  const icons = createIconStore(iconCache);
  useIconCache(iconCache);
  protocol.handle(ICON_SCHEME, async (request) => {
    const id = iconIdFromUrl(request.url);
    const icon = id === null ? null : await icons.getIcon(id).catch(() => null);
    if (!icon) return new Response(null, { status: 404 });
    // Icons never change, so the renderer may keep them as long as it likes.
    return new Response(new Uint8Array(icon), {
      headers: { 'Content-Type': 'image/png', 'Cache-Control': 'max-age=31536000, immutable' },
    });
  });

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
  handleDb('sessions:start', async (event, sourceWindow: unknown) => {
    if (sourceWindow !== null && typeof sourceWindow !== 'string') {
      throw new Error('sourceWindow must be a string or null');
    }
    await whenStaleSessionsClosed();
    const session = await startSession(sourceWindow);
    if (event.sender === getScanPanel()?.webContents) panelSessionId = session.id;
    return session;
  });

  handleDb('sessions:list', () => listSessions());
  handleDb('sessions:end', (_event, id: unknown) => {
    if (typeof id !== 'number' || !Number.isInteger(id)) {
      throw new Error('id must be an integer');
    }
    if (id === panelSessionId) panelSessionId = null;
    return endSession(id);
  });

  ipcMain.handle('scan:open-panel', () => showScanPanel());
  // The main window holds the settings; only it may change them.
  ipcMain.handle('game-focus:set', (event, config: unknown) => {
    if (event.sender !== mainWindow?.webContents) return;
    if (!isGameFocusConfig(config)) {
      throw new Error(
        "config must be a mode ('off', 'raise' or 'open'), a window title or null, and canStartScan",
      );
    }
    gameFocus.configure(config);
  });
  // From the panel: End, or a problem that needs setup (pick the window again, recalibrate).
  ipcMain.handle('scan:close-panel', (_event, next: unknown) => {
    if (next !== 'scan-ended' && next !== 'setup-window' && next !== 'setup-calibrate') {
      throw new Error('next must be scan-ended, setup-window or setup-calibrate');
    }
    afterPanel = next;
    getScanPanel()?.close();
  });

  // From the panel: show an item in the main window's Lookup. Only the main process can
  // bring a window forward, so the request comes through here.
  ipcMain.handle('lookup:open-item', (_event, item: unknown) => {
    if (!isItemRef(item)) throw new Error('item must be an item id (or null) and a name');
    if (!mainWindow) return;
    mainWindow.webContents.send('main:open-item', item);
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
  });

  ipcMain.handle('captures:keep', (_event, input: unknown) => {
    if (!isKeepCaptureInput(input))
      throw new Error('input must be a shop capture with its reading');
    return keepCapture(input);
  });

  ipcMain.handle('captures:open-folder', async () => {
    await fs.mkdir(capturesFolder(), { recursive: true });
    const error = await shell.openPath(capturesFolder()); // '' when it worked
    if (error) throw new Error(error);
  });

  ipcMain.handle('capture:list-windows', () => {
    const own = [mainWindow, getScanPanel(), overlay.getWindow()].flatMap((window) =>
      window ? [window.getMediaSourceId()] : [],
    );
    return listWindows(own);
  });

  // One icon worker serves the inventory, storage and shop rows.
  const { readGrid, readShopIcons, reloadIcons } = createInventoryReader(iconCache);

  ipcMain.handle('ocr:read-shop', async (_event, shopImage: unknown, origin: unknown) => {
    if (!isRgbaImage(shopImage)) throw new Error('shopImage must be RGBA pixels with their size');
    if (
      typeof origin !== 'object' ||
      origin === null ||
      !('x' in origin) ||
      !('y' in origin) ||
      !Number.isInteger(origin.x) ||
      !Number.isInteger(origin.y)
    ) {
      throw new Error('origin must be { x, y } integers');
    }
    const at = { x: origin.x as number, y: origin.y as number };
    const strip = iconStrip(shopImage, at);
    const reading = await readShop(
      toNativeImage(shopImage),
      at,
      strip ? (slots) => readShopIcons(strip, slots) : undefined,
    );
    // Extra, like the icons themselves: without the database the rows go by their names.
    try {
      return { ...reading, rows: await withIconVerdicts(reading.rows) };
    } catch (err) {
      console.error('Settling shop rows by their icons failed:', err);
      return reading;
    }
  });

  handleDb('ocr:read-map', async (_event, nameImage: unknown) => {
    if (!isRgbaImage(nameImage)) throw new Error('nameImage must be RGBA pixels with their size');
    const lines = await readMapLines(toNativeImage(nameImage));
    return mapFromLines(lines, await getMapCatalog());
  });

  // A fresh install has no icons, and reading slots needs them all. Fetched in the background.
  void whenMigrated()
    .then(iconItemIds)
    .then((ids) => fetchMissingIcons(icons, iconCache, ids))
    .then((fetched) => {
      if (fetched === 0) return;
      console.log(`Fetched ${fetched} item icons`);
      reloadIcons();
      forgetIconList();
    })
    .catch((err: unknown) => console.error('Fetching item icons failed:', err));
  handleDb('inventory:read', (_event, read: unknown) => {
    if (!isGridRead(read)) throw new Error('read must be a grid crop with its owner and tab');
    return readGrid(read);
  });

  handleDb('inventory:overview', () => getInventoryOverview());
  handleDb('shop-list:set', (_event, entry: unknown) => {
    if (!isShopListEntry(entry)) throw new Error('entry must be an item, a quantity and a price');
    return setShopListEntry(entry);
  });
  handleDb('shop-list:remove', (_event, itemId: unknown) => {
    if (!Number.isInteger(itemId)) throw new Error('itemId must be an integer');
    return removeShopListEntry(itemId as number);
  });

  handleDb('items:list', (_event, search: unknown) => {
    if (search !== null && (typeof search !== 'string' || search.length > 100)) {
      throw new Error('search must be null or a string of at most 100 characters');
    }
    return listItems(search?.trim() || null);
  });

  handleDb('items:unidentified', (_event, search: unknown) => {
    if (search !== null && (typeof search !== 'string' || search.length > 100)) {
      throw new Error('search must be null or a string of at most 100 characters');
    }
    return listUnidentified(search?.trim() || null);
  });

  handleDb('items:candidates', async (_event, name: unknown) => {
    if (typeof name !== 'string' || name.length > 200) {
      throw new Error('name must be a string of at most 200 characters');
    }
    const candidatesOf = await getCandidatesOf();
    return candidatesOf(name).map((item) => ({ itemId: item.id, name: item.name }));
  });

  handleDb('items:summary', () => getDataSummary());

  handleDb('items:resolve-names', (_event, names: unknown) => {
    if (
      !Array.isArray(names) ||
      names.length > 50 ||
      !names.every((name) => typeof name === 'string' && name.length <= 200)
    ) {
      throw new Error('names must be a list of at most 50 strings');
    }
    return resolveNames(names as string[]);
  });

  handleDb('items:price-context', (_event, items: unknown, excludeVisitId: unknown) => {
    if (!isItemRefList(items)) {
      throw new Error('items must be a list of at most 50 { itemId, name } objects');
    }
    if (excludeVisitId !== null && !Number.isInteger(excludeVisitId)) {
      throw new Error('excludeVisitId must be null or an integer');
    }
    return getPriceContext(items, excludeVisitId as number | null);
  });

  handleDb('items:listings', (_event, item: unknown, days: unknown) => {
    if (!isItemRef(item)) throw new Error('item must be an item id (or null) and a name');
    if (!Number.isInteger(days) || (days as number) < 1 || (days as number) > 90) {
      throw new Error('days must be a whole number from 1 to 90');
    }
    return getItemListings(item, days as number);
  });

  handleDb('listings:correct', (_event, id: unknown, price: unknown, bundle: unknown) => {
    if (!Number.isInteger(id)) throw new Error('id must be an integer');
    if (!Number.isInteger(price) || (price as number) < 1 || (price as number) > MAX_MESOS) {
      throw new Error(`price must be a whole number of mesos from 1 to ${MAX_MESOS}`);
    }
    if (!Number.isInteger(bundle) || (bundle as number) < 1 || (bundle as number) > 10_000) {
      throw new Error('bundle must be a whole number from 1 to 10,000');
    }
    return correctListing(id as number, price as number, bundle as number);
  });

  handleDb('listings:exclude', (_event, id: unknown, excluded: unknown) => {
    if (!Number.isInteger(id)) throw new Error('id must be an integer');
    if (typeof excluded !== 'boolean') throw new Error('excluded must be true or false');
    return setListingExcluded(id as number, excluded);
  });

  ipcMain.handle('overlay:show', (event, scene: unknown) => {
    // Only the scan panel marks the game.
    if (event.sender !== getScanPanel()?.webContents) return;
    if (scene !== null && !isOverlayScene(scene))
      throw new Error('scene must be an overlay scene or null');
    overlay.setScene(scene);
  });

  handleDb('items:listing-visit', (_event, visitId: unknown) => {
    if (!Number.isInteger(visitId)) throw new Error('visitId must be an integer');
    return getListingVisit(visitId as number);
  });

  handleDb('items:overview', (_event, item: unknown, range: unknown) => {
    if (typeof item !== 'object' || item === null) throw new Error('item must be an object');
    const { itemId, name } = item as Record<string, unknown>;
    if (itemId !== null && !(typeof itemId === 'number' && Number.isInteger(itemId))) {
      throw new Error('itemId must be null or an integer');
    }
    if (typeof name !== 'string' || name.length === 0 || name.length > 200) {
      throw new Error('name must be a non-empty string of at most 200 characters');
    }
    const ranges = { '24h': [1, 'hour'], '7d': [7, 'day'], '30d': [30, 'day'] } as const;
    if (typeof range !== 'string' || !(range in ranges)) {
      throw new Error("range must be '24h', '7d' or '30d'");
    }
    const [days, bucket] = ranges[range as keyof typeof ranges];
    const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    return getItemOverview({ itemId, name }, days, timeZone, bucket);
  });

  handleDb('watchlist:unwatch', async (_event, itemId: unknown) => {
    if (typeof itemId !== 'number' || !Number.isInteger(itemId)) {
      throw new Error('itemId must be an integer');
    }
    return unwatchItem(itemId);
  });

  // undefined (left out) keeps the stored value, null clears it; see WatchChanges.
  handleDb('watchlist:watch', (_event, itemId: unknown, changes: unknown) => {
    if (typeof itemId !== 'number' || !Number.isInteger(itemId)) {
      throw new Error('itemId must be an integer');
    }
    if (changes === undefined) return watchItem(itemId);
    if (typeof changes !== 'object' || changes === null)
      throw new Error('changes must be an object');
    const { targetPrice, note } = changes as Record<string, unknown>;
    if (
      targetPrice !== undefined &&
      targetPrice !== null &&
      !(
        typeof targetPrice === 'number' &&
        Number.isInteger(targetPrice) &&
        targetPrice >= 0 &&
        targetPrice <= MAX_MESOS
      )
    ) {
      throw new Error(
        `targetPrice must be left out, null, or a whole number from 0 to ${MAX_MESOS}`,
      );
    }
    if (note !== undefined && note !== null && !(typeof note === 'string' && note.length <= 500)) {
      throw new Error('note must be left out, null, or a string of at most 500 characters');
    }
    return watchItem(itemId, { targetPrice, note });
  });

  handleDb('watchlist:list', () => listWatchlist());

  handleDb('watchlist:overview', () => getWatchlistOverview());

  // The scan panel asks which of a shop's rows are watched items, as it reads them.
  handleDb('watchlist:match', async (_event, rows: unknown) => {
    if (!isWatchMatchInputList(rows)) {
      throw new Error('rows must be a list of at most 50 scanned rows, each with its item');
    }
    const watchlist = await listWatchlist();
    return rows.map(({ row, item }) => watchMatch(row, item, watchlist));
  });

  handleDb('shops:save', async (_event, input: unknown) => {
    if (typeof input !== 'object' || input === null) throw new Error('input must be an object');
    const {
      sessionId,
      capturedAt,
      shopTitle,
      sellerName,
      openVisitId,
      imageHash,
      rows,
      tooltip,
      mapId,
      mapNameRaw,
      channel,
    } = input as Record<string, unknown>;
    if (typeof sessionId !== 'number' || !Number.isInteger(sessionId)) {
      throw new Error('sessionId must be an integer');
    }
    if (!(capturedAt instanceof Date) || Number.isNaN(capturedAt.getTime())) {
      throw new Error('capturedAt must be a valid Date');
    }
    if (typeof shopTitle !== 'string' || typeof sellerName !== 'string') {
      throw new Error('shopTitle and sellerName must be strings');
    }
    if (openVisitId !== null && !Number.isInteger(openVisitId)) {
      throw new Error('openVisitId must be null or an integer');
    }
    if (typeof imageHash !== 'string' || !/^[0-9a-f]{64}$/.test(imageHash)) {
      throw new Error('imageHash must be a SHA-256 in hex');
    }
    if (!Array.isArray(rows) || rows.length === 0 || !rows.every(isShopRow)) {
      throw new Error('rows must be a non-empty list of shop rows');
    }
    if (tooltip !== null && !isShopTooltip(tooltip))
      throw new Error('tooltip must be null or a shop tooltip');
    if (mapId !== null && !Number.isInteger(mapId)) throw new Error('mapId must be an integer');
    if (mapNameRaw !== null && typeof mapNameRaw !== 'string') {
      throw new Error('mapNameRaw must be a string');
    }
    if (channel !== null && !Number.isInteger(channel)) {
      throw new Error('channel must be an integer');
    }
    const saved = await saveShopSnapshot({
      sessionId,
      capturedAt,
      shopTitle,
      sellerName,
      openVisitId: openVisitId as number | null,
      imageHash,
      rows,
      tooltip,
      mapId: mapId as number | null,
      mapNameRaw,
      channel: channel as number | null,
    });
    // Match new names right away, without holding up the save or failing it.
    matchNewNames().catch((error) => console.error(error));

    // The hovered row is hidden in this frame, so look it up among earlier readings.
    slotMemory = rememberRows(slotMemory, saved.visitId, rows);
    const hovered = tooltip ? hoveredListing(tooltip, slotMemory.rows) : null;
    if (!hovered || !tooltip) return { ...saved, hovered: null } satisfies SavedShop;

    // Storing the item is extra: if it fails, the save still counts.
    const itemId = await identifyListing(saved.visitId, hovered, tooltip.title).catch((error) => {
      console.error(error);
      return null;
    });
    return {
      ...saved,
      hovered: { slot: hovered.slot, name: hovered.name, title: tooltip.title, itemId },
    } satisfies SavedShop;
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
