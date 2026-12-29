import {
  app,
  BrowserWindow,
  ipcMain,
  protocol,
  safeStorage,
  shell,
  type IpcMainInvokeEvent,
  type WebContents,
} from 'electron';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { windowIcon } from './app/app-icon.js';
import { closeDatabase, inTransaction, query, setDatabaseFolder, whenMigrated } from './db/db.js';
import { fetchMissingNpcPrices, importItems, importItemsIfEmpty } from './catalog/item-import.js';
import {
  getCandidatesOf,
  listItemNames,
  identifyListing,
  rematchNames,
  resolveNames,
  withIconVerdicts,
} from './catalog/item-matching.js';
import {
  getCraftingOverview,
  importRecipes,
  importRecipesIfEmpty,
  isCraftPlan,
  saveCraftPlan,
} from './prices/crafting.js';
import {
  getInventoryOverview,
  isShopListEntry,
  removeShopListEntry,
  setShopListEntry,
} from './prices/inventory-overview.js';
import { createInventoryReader, iconItemIds, isGridRead } from './reading/inventory-read.js';
import { isQuickSlotPictures } from './reading/quick-slots.js';
import {
  createIconStore,
  fetchMissingIcons,
  ICON_SCHEME,
  iconIdFromUrl,
} from './catalog/item-icons.js';
import { createSeasonArt, seasonArtFromUrl } from './catalog/season-art.js';
import { listWindows } from './game/capture.js';
import { CaptureHelper, isArea } from './game/capture-helper.js';
import {
  getMapCatalog,
  importMaps,
  importMapsIfEmpty,
  rematchTrainingMaps,
} from './catalog/map-import.js';
import { mapFromLines } from './catalog/map-matching.js';
import { ocrCounters, readMapBar, readMapLines, readShop } from './reading/ocr.js';
import { isPlaceEvent, logPlace } from './scan/place-log.js';
import { isLookTiming, recordLookTiming } from './scan/scan-timings.js';
import { forgetIconList, useIconCache } from './reading/icon-presence.js';
import { iconStrip } from './reading/shop-icons.js';
import { shopReadingKey } from './reading/shop-reading-key.js';
import { saveShopSnapshot } from './scan/shop-snapshots.js';
import { createShopVisit, isScanShopInput } from './scan/shop-visit.js';
import {
  getDataSummary,
  getItemFigures,
  getItemOverview,
  listItems,
  listUnidentified,
} from './prices/prices.js';
import {
  correctListing,
  getItemListings,
  getListingVisit,
  setListingExcluded,
} from './prices/item-listings.js';
import { getPriceContext, isItemRef } from './prices/price-context.js';
import {
  closeStaleSessions,
  listSessions,
  startSession,
  endSession,
} from './scan/scan-sessions.js';
import {
  getScanPanel,
  openScanPanel,
  PANEL_MIN_HEIGHT,
  raiseScanPanel,
} from './app/scan-window.js';
import { PanelDock } from './app/panel-dock.js';
import { isOverlayScene, Overlay } from './app/overlay.js';
import { GameFocus, isGameFocusConfig } from './game/game-focus.js';
import { checkForUpdateNow, installUpdateNow, startUpdater, updateReady } from './app/updater.js';
import { GameFront } from './game/game-front.js';
import { handleFromSourceId, WindowLocator } from './game/window-locator.js';
import {
  rememberBounds,
  savedPanelDocked,
  savedWindow,
  savePanelDocked,
} from './app/window-bounds.js';
import {
  isTrainingSave,
  latestTraining,
  listTrainingInMap,
  saveTraining,
} from './scan/training.js';
import { capturesFolder, keepFrame } from './game/captures.js';
import { clearKeptFrames, keptFramesSize } from './game/kept-files.js';
import { isKeptFrame } from './game/kept-frame.js';
import { isRgbaImage, toNativeImage } from './game/rgba-image.js';
import { linkFile } from './sync/link.js';
import { Sync } from './sync/sync.js';
import type { MainView, ScannedShop } from '../shared/types.js';
import {
  getWatchlistOverview,
  listWatchlist,
  MAX_MESOS,
  unwatchItem,
  watchItem,
} from './prices/watchlist.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const preload = path.join(__dirname, 'preload.cjs');

let mainWindow: BrowserWindow | null = null;
// The session the scan panel is running, so closing the panel (even with its ✕) ends it.
let panelSessionId: number | null = null;
// Asks Windows where the game is and which window is in front (one PowerShell helper).
const locator = new WindowLocator();
// Captures the game for the scan and for setup (capture-helper/, built by npm run build:capture).
// Installed, it ships in resources/, outside app.asar: Windows can't run an exe from inside it.
const captureHelper = new CaptureHelper(
  app.isPackaged
    ? path.join(process.resourcesPath, 'capture-helper', 'CaptureHelper.exe')
    : path.join(app.getAppPath(), 'capture-helper', 'out', 'CaptureHelper.exe'),
);
// Which renderer opened each capture: one may only use its own, and they close when it goes away
// (a reload or a crash doesn't close them itself).
const captureOwners = new Map<number, number>();
const watchedRenderers = new Set<number>();

function ownCapture(sender: WebContents, capture: unknown): number {
  if (typeof capture !== 'number' || captureOwners.get(capture) !== sender.id) {
    throw new Error('Not a capture this window opened.');
  }
  return capture;
}

function closeCapture(capture: number) {
  captureOwners.delete(capture);
  captureHelper.close(capture).catch(() => {}); // a stopped helper closed it already
}

// Closes a renderer's captures when it reloads or goes away. Once per renderer.
function watchRenderer(sender: WebContents) {
  if (watchedRenderers.has(sender.id)) return;
  watchedRenderers.add(sender.id);
  const id = sender.id;
  const closeAll = () => {
    for (const [capture, owner] of captureOwners) if (owner === id) closeCapture(capture);
  };
  sender.on('did-navigate', closeAll);
  sender.once('destroyed', () => {
    closeAll();
    watchedRenderers.delete(id);
  });
}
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
// Keeps the scan panel against the side of the game window, when that's switched on.
const panelDock = new PanelDock({
  locator,
  panel: getScanPanel,
  minHeight: PANEL_MIN_HEIGHT,
  load: savedPanelDocked,
  save: savePanelDocked,
  onDetached: () => getScanPanel()?.webContents.send('scan:docked', false),
});
// Tells the scan panel when the game comes to the front or leaves it: it captures slowly when not.
const gameFront = new GameFront({
  foreground: () => locator.foreground(),
  onChange: (inFront) => getScanPanel()?.webContents.send('scan:game-in-front', inFront),
});
// Why the panel closed, for the main window: End, or a problem that needs setup.
let afterPanel: MainView = 'scan-ended';
// What the scan has settled about the shop it's looking at (shop-visit.ts). One scan runs at a
// time, and it looks at one capture at a time.
const shopVisit = createShopVisit({
  save: async (input) => {
    await whenMigrated(); // shops:scan isn't behind handleDb, so wait here
    return saveShopSnapshot(input);
  },
  identifyListing,
  resolveNames,
  priceContext: (items, excludeVisitId) => getPriceContext(items, excludeVisitId),
  watchlist: listWatchlist,
});

// One copy of the app at a time: a second launch just brings the first window forward.
// Startup relies on this too: any scan session still open at launch must be a leftover.
// The database depends on it as well: only one process may open its folder.
if (!app.requestSingleInstanceLock()) {
  app.exit(0);
}

// The database lives in the app's data folder (%APPDATA%/ms-price-tracker/database), so a copy
// started with --user-data-dir has its own.
setDatabaseFolder(path.join(app.getPath('userData'), 'database'));

// Keeps this device's data the same as your other devices' (electron/sync/sync.ts). Made once the
// app is ready, because reading its key needs Windows' encryption.
let sync: Sync | null = null;

// The last changes go to the sync service, and then the database closes, so everything is written
// to disk.
async function closeData(): Promise<void> {
  await sync?.finish().catch((error: unknown) => console.error(error));
  await closeDatabase().catch((error: unknown) => console.error(error));
}

// Quitting waits for it.
let databaseClosed = false;
app.on('will-quit', (event) => {
  if (databaseClosed) return;
  event.preventDefault();
  void closeData().finally(() => {
    databaseClosed = true;
    app.quit();
  });
});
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
    icon: windowIcon(),
    // No Windows title bar or buttons: the top bar is the title bar, with the app's own
    // minimise, maximise and close (src/ui/WindowControls.tsx). Resizing, the shadow, snapping
    // and double-click to maximise still come from Windows. See
    // docs/learning/e8-overlay-and-frameless-windows.md.
    frame: false,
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

  // The maximise button shows "restore" while maximised, however that happened: the button,
  // a double-click on the top bar, Win+Up, or dragging to the top of the screen.
  const window = mainWindow;
  const sendMaximized = () => window.webContents.send('window:maximized', window.isMaximized());
  window.on('maximize', sendMaximized);
  window.on('unmaximize', sendMaximized);

  // Closing the main window quits the app, so a scan panel left open would be orphaned.
  mainWindow.on('closed', () => {
    mainWindow = null;
    gameFocus.stop();
    gameFront.setGame(null);
    locator.stop();
    captureHelper.stop();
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
    onCreated: (panel) => panelDock.watch(panel),
    inactive,
  });
}

function scanPanelClosed() {
  overlay.stop();
  gameFocus.panelClosed();
  panelDock.panelClosed();
  gameFront.setGame(null);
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
// on the first start, and matches scanned names without an item, and training without a map.
async function prepareDatabase() {
  await whenMigrated();
  await whenStaleSessionsClosed();
  const imported = await importItemsIfEmpty();
  if (imported !== null) console.log(`Imported ${imported} items from maplestory.io`);
  // Not awaited: a first run takes minutes. Until then, a row just has no NPC price to compare.
  void fetchMissingNpcPrices()
    .then((saved) => {
      if (saved > 0) console.log(`Fetched ${saved} NPC prices from maplestory.io`);
    })
    .catch((error: unknown) => console.error('Fetching NPC prices failed:', error));
  // The item list or the matching rules may have changed since: listings whose item came from
  // their name follow them.
  const rematched = await rematchNames();
  if (rematched > 0) console.log(`Matched ${rematched} saved listings to items again`);
  // Without the map list shops still save, with the map names as read: it tries again next start.
  const importedMaps = await importMapsIfEmpty().catch((error) => console.error(error));
  if (importedMaps) console.log(`Imported ${importedMaps} maps from maplestory.io`);
  const mapped = await rematchTrainingMaps();
  if (mapped > 0) console.log(`Matched ${mapped} saved training sessions to maps again`);
  // The recipes need the items (their ingredients are items). Without them only Crafting is empty.
  const importedRecipes = await importRecipesIfEmpty().catch((error) => console.error(error));
  if (importedRecipes) console.log(`Imported ${importedRecipes} recipes from maplestory.io`);
}

void app.whenReady().then(() => {
  // Don't block the window on this: if the DB is down, the app should still open
  // and the "Check DB connection" button will show why.
  const prepared = prepareDatabase().catch((error) => console.error(error));

  const tell = (channel: 'sync:status' | 'sync:data', message: unknown) => {
    for (const window of [mainWindow, getScanPanel()]) {
      if (window && !window.isDestroyed()) window.webContents.send(channel, message);
    }
  };
  const opening = Sync.open({
    db: { query, transaction: inTransaction },
    link: linkFile(path.join(app.getPath('userData'), 'sync.json'), safeStorage),
    learn: async ({ items, maps, recipes }) => {
      if (items.length > 0) await importItems();
      if (maps.length > 0) await importMaps();
      if (recipes.length > 0) await importRecipes();
    },
    onStatus: (status) => tell('sync:status', status),
    onData: (kinds) => tell('sync:data', kinds),
  });
  void opening.then(async (opened) => {
    sync = opened;
    // Also when preparing failed: without the item list, the first document downloads it again.
    await prepared;
    opened.start();
  });

  ipcMain.handle('sync:status', async () => (await opening).getStatus());
  ipcMain.handle('sync:device-name', () => os.hostname());
  const typed = (...values: unknown[]) => {
    if (!values.every((value) => typeof value === 'string' && value.trim() && value.length <= 200))
      throw new Error('Expected short texts.');
    return values.map((value) => (value as string).trim());
  };
  handleDb('sync:set-up', async (_event, address: unknown, setupCode: unknown, name: unknown) => {
    const [to, code, deviceName] = typed(address, setupCode, name);
    return (await opening).setUp(to, code, deviceName);
  });
  handleDb('sync:join', async (_event, address: unknown, pairCode: unknown, name: unknown) => {
    const [to, code, deviceName] = typed(address, pairCode, name);
    return (await opening).join(to, code, deviceName);
  });
  handleDb('sync:turn-off', async () => (await opening).turnOff());
  ipcMain.handle('sync:pair-code', async () => (await opening).pairCode());
  ipcMain.handle('sync:devices', async () => (await opening).devices());
  ipcMain.handle('sync:remove-device', async (_event, id: unknown) => {
    const [device] = typed(id);
    return (await opening).removeDevice(device);
  });

  // Icons are cached in the app's own data folder (%APPDATA%/ms-price-tracker/item-icons).
  const iconCache = path.join(app.getPath('userData'), 'item-icons');
  const icons = createIconStore(iconCache);
  useIconCache(iconCache);
  // The New Year's fireworks, on the same scheme (item-icon://season/firework-0-4).
  const seasonArt = createSeasonArt(path.join(app.getPath('userData'), 'season-art'));
  protocol.handle(ICON_SCHEME, async (request) => {
    const id = iconIdFromUrl(request.url);
    const art = seasonArtFromUrl(request.url);
    const icon = await (
      id !== null ? icons.getIcon(id) : art !== null ? seasonArt.get(art) : Promise.resolve(null)
    ).catch(() => null);
    if (!icon) return new Response(null, { status: 404 });
    // Icons never change, so the renderer may keep them as long as it likes.
    return new Response(new Uint8Array(icon), {
      headers: { 'Content-Type': 'image/png', 'Cache-Control': 'max-age=31536000, immutable' },
    });
  });

  ipcMain.handle('app:get-shell-info', () => {
    return {
      version: app.getVersion(),
      packaged: app.isPackaged,
      electron: process.versions.electron,
      chrome: process.versions.chrome,
      node: process.versions.node,
      platform: process.platform,
    };
  });

  // The title bar buttons of a window without a Windows frame. Each acts on the window
  // whose page asked.
  const asking = (event: IpcMainInvokeEvent) => BrowserWindow.fromWebContents(event.sender);
  ipcMain.handle('window:minimize', (event) => asking(event)?.minimize());
  ipcMain.handle('window:toggle-maximize', (event) => {
    const window = asking(event);
    if (window?.isMaximized()) window.unmaximize();
    else window?.maximize();
  });
  ipcMain.handle('window:close', (event) => asking(event)?.close());
  ipcMain.handle('window:is-maximized', (event) => asking(event)?.isMaximized() ?? false);

  // Updates (electron/app/updater.ts): only the installed app has a version to update.
  ipcMain.handle('update:ready', () => updateReady());
  ipcMain.handle('update:check', () =>
    app.isPackaged ? checkForUpdateNow() : ({ kind: 'failed' } as const),
  );
  ipcMain.handle('update:install', async () => {
    if (updateReady() === null) return;
    // The installer force-closes the app soon after it starts, so the database closes first.
    await closeData();
    databaseClosed = true;
    installUpdateNow();
  });
  if (app.isPackaged) {
    startUpdater({
      onReady: (version) => mainWindow?.webContents.send('update:ready', version),
      // The database is already closed, so the app can't go on: quit, and the update
      // installs on quit, or at the next start's check.
      onRestartFailed: () => app.quit(),
    });
  }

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

  handleDb('training:save', (_event, session: unknown) => {
    if (!isTrainingSave(session)) throw new Error('Not a training session.');
    return saveTraining(session);
  });
  handleDb('training:in-map', (_event, mapId: unknown, mapNameRaw: unknown) => {
    if (mapId !== null && !Number.isInteger(mapId)) throw new Error('mapId must be an integer');
    if (typeof mapNameRaw !== 'string' || mapNameRaw.length > 200) {
      throw new Error('mapNameRaw must be a short string');
    }
    return listTrainingInMap(mapId as number | null, mapNameRaw);
  });
  handleDb('training:latest', () => latestTraining());
  handleDb('training:loot-figures', (_event, itemIds: unknown) => {
    if (!Array.isArray(itemIds) || itemIds.length > 1000 || !itemIds.every(Number.isInteger)) {
      throw new Error('itemIds must be a list of at most 1000 item ids');
    }
    return getItemFigures(itemIds as number[]);
  });
  handleDb('items:names', () => listItemNames());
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

  // From the panel: show an item in the main window's Prices tab. Only the main process can
  // bring a window forward, so the request comes through here.
  ipcMain.handle('prices:open-item', (_event, item: unknown) => {
    if (!isItemRef(item)) throw new Error('item must be an item id (or null) and a name');
    if (!mainWindow) return;
    mainWindow.webContents.send('main:open-item', item);
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
  });

  ipcMain.handle('captures:open-folder', async () => {
    await fs.mkdir(capturesFolder(), { recursive: true });
    const error = await shell.openPath(capturesFolder()); // '' when it worked
    if (error) throw new Error(error);
  });

  ipcMain.handle('captures:size', () => keptFramesSize(capturesFolder()));
  ipcMain.handle('captures:clear', () => clearKeptFrames(capturesFolder()));

  // A whole frame the scan keeps for test data (src/game/frame-keeper.ts). The scan sends the pixels
  // back rather than main keeping its last frames: the inventory's tooltip is named seconds after
  // its frame, and holding every frame that long would take hundreds of MB.
  ipcMain.handle('captures:keep-frame', async (_event, image: unknown, frame: unknown) => {
    if (!isRgbaImage(image)) throw new Error('image must be RGBA pixels with their size');
    if (!isKeptFrame(frame))
      throw new Error('frame must be a session, a time, moments and readings');
    await keepFrame(image, frame);
  });

  ipcMain.handle('capture:list-windows', () => {
    const own = [mainWindow, getScanPanel(), overlay.getWindow()].flatMap((window) =>
      window ? [window.getMediaSourceId()] : [],
    );
    return listWindows(own);
  });

  // A window's pixels for the scan and setup, through the capture helper. The renderer opens a
  // capture of a window (by its capture source id), grabs frames from it, and closes it.
  ipcMain.handle('capture:open', async (event, sourceId: unknown) => {
    if (typeof sourceId !== 'string' || sourceId.length > 100) {
      throw new Error('sourceId must be a capture source id');
    }
    const handle = handleFromSourceId(sourceId);
    if (!handle) throw new Error('Only a window can be captured.');
    const capture = await captureHelper.open(handle);
    captureOwners.set(capture, event.sender.id);
    watchRenderer(event.sender);
    return capture;
  });
  ipcMain.handle('capture:grab', async (event, capture: unknown, area: unknown) => {
    if (area !== undefined && area !== null && !isArea(area)) {
      throw new Error('area must be null or { x, y, width, height } in whole pixels');
    }
    const asked = performance.now();
    const frame = await captureHelper.grab(ownCapture(event.sender, capture), area ?? null);
    const helperMs = Math.round((performance.now() - asked) * 10) / 10;
    return {
      width: frame.width,
      height: frame.height,
      pixels: frame.pixels,
      ageMs: frame.ageMs,
      helperMs,
    };
  });
  ipcMain.handle('capture:wait', async (event, capture: unknown, ms: unknown) => {
    if (typeof ms !== 'number' || !Number.isInteger(ms) || ms < 0 || ms > 5000) {
      throw new Error('ms must be a whole number of milliseconds up to 5000');
    }
    return captureHelper.waitForFrame(ownCapture(event.sender, capture), ms);
  });
  ipcMain.handle('capture:close', (event, capture: unknown) => {
    closeCapture(ownCapture(event.sender, capture));
  });

  // One icon worker serves the inventory, storage, shop rows and quick slots.
  const { readGrid, readShopIcons, readQuickSlots, reloadIcons } = createInventoryReader(iconCache);

  // The last look that was read in full, by its reading key (shop-reading-key.ts) and where it
  // was. A look at the same shop with the same key would read the same: it's answered with
  // `unchanged` instead of being read and saved again.
  let lastRead: { key: string; scanned: ScannedShop } | null = null;

  // One look at the open shop: read it, save what's new and settle each row (shop-visit.ts).
  // Not behind handleDb: with the database down the shop is still read and shown.
  ipcMain.handle('shops:scan', async (_event, image: unknown, origin: unknown, input: unknown) => {
    if (!isRgbaImage(image)) throw new Error('image must be RGBA pixels with their size');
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
    if (!isScanShopInput(input)) {
      throw new Error('input must be a session, a time, an image hash, the place and flags');
    }
    // Timed for Settings → Measure scan speed: cheap enough to do on every read.
    const timings: Record<string, number> = {};
    let lap = performance.now();
    const time = (name: string) => {
      const now = performance.now();
      timings[name] = Math.round((now - lap) * 10) / 10;
      lap = now;
    };
    const ocrBefore = ocrCounters();
    const at = { x: origin.x as number, y: origin.y as number };
    const strip = iconStrip(image, at);
    const frame = toNativeImage(image);
    time('prepare');
    const { width, height } = image;
    // What the look depends on besides the pixels: a place read since changes what's saved.
    const key = [
      shopReadingKey({ width, height, data: frame.toBitmap() }, at),
      input.sessionId,
      input.mapId,
      input.mapNameRaw,
      input.channel,
    ].join('|');
    time('key');
    if (input.stillOpen && lastRead?.key === key) {
      return { ...lastRead.scanned, unchanged: true, timings } satisfies ScannedShop;
    }
    // Only a complete reading is remembered: one whose icons or settling weren't ready yet
    // (the icons still loading) must be read again.
    let complete = true;
    let reading = await readShop(
      frame,
      at,
      strip
        ? async (slots) => {
            const started = performance.now();
            const icons = await readShopIcons(strip, slots);
            timings.icons = Math.round((performance.now() - started) * 10) / 10;
            if (!icons) complete = false;
            return icons;
          }
        : undefined,
    );
    time('read'); // OCR, with the icons alongside
    const ocrAfter = ocrCounters();
    timings.ocrLines = ocrAfter.lines - ocrBefore.lines;
    timings.ocrCached = ocrAfter.cached - ocrBefore.cached;
    timings.ocrPrep = Math.round(ocrAfter.prepMs - ocrBefore.prepMs);
    timings.ocrWait = Math.round(ocrAfter.waitMs - ocrBefore.waitMs);
    // Extra, like the icons themselves: without the database the rows go by their names.
    try {
      reading = { ...reading, rows: await withIconVerdicts(reading.rows) };
    } catch (err) {
      console.error('Settling shop rows by their icons failed:', err);
      complete = false;
    }
    time('verdicts');
    const scanned = await shopVisit.record(input, reading);
    time('record'); // saving, and what the database says about each row
    // A failed save is tried again on the next look, so it isn't remembered either.
    lastRead = complete && !scanned.saveError ? { key, scanned } : null;
    return { ...scanned, timings };
  });

  handleDb('place:log', (_event, event: unknown) => {
    if (!isPlaceEvent(event)) throw new Error('event must be something seen about your place');
    return inTransaction((tx) => logPlace(tx, event));
  });

  ipcMain.handle('scan:look-timing', (_event, sessionId: unknown, look: unknown) => {
    if (!Number.isInteger(sessionId)) throw new Error('sessionId must be an integer');
    if (!isLookTiming(look)) throw new Error('look must be one look of the scan, timed');
    return recordLookTiming(sessionId as number, look);
  });

  handleDb('ocr:read-map', async (_event, nameImage: unknown, size: unknown) => {
    if (!isRgbaImage(nameImage)) throw new Error('nameImage must be RGBA pixels with their size');
    if (size !== 'full' && size !== 'bar') throw new Error("size must be 'full' or 'bar'");
    const image = toNativeImage(nameImage);
    const lines = await (size === 'bar' ? readMapBar(image) : readMapLines(image));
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
  handleDb('inventory:read', async (_event, read: unknown) => {
    if (!isGridRead(read)) throw new Error('read must be a grid crop with its owner and tab');
    const result = await readGrid(read);
    // Only when a slot changed or a tooltip named one, not on every look: the Crafting page
    // and the scan panel's selling view reload what you have on this.
    if (result.changed > 0 || result.named !== null) {
      for (const window of [mainWindow, getScanPanel()]) {
        if (window && !window.isDestroyed()) window.webContents.send('inventory:changed');
      }
    }
    return result;
  });

  handleDb('quick-slots:read', (_event, pictures: unknown) => {
    if (!isQuickSlotPictures(pictures)) throw new Error('pictures must be quick slots');
    return readQuickSlots(pictures);
  });

  handleDb('inventory:overview', () => getInventoryOverview());
  handleDb('crafting:overview', () => getCraftingOverview());
  handleDb('crafting:save-plan', (_event, plan: unknown) => {
    if (!isCraftPlan(plan)) {
      throw new Error('plan must be recipes with how many times, and crafted ingredients');
    }
    return saveCraftPlan(plan);
  });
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

  // From the scan panel: the game window it's reading, so it can attach to that window's side,
  // and hear when that window comes to the front or leaves it.
  ipcMain.handle('scan:game-window', (event, sourceId: unknown) => {
    if (event.sender !== getScanPanel()?.webContents) return;
    if (sourceId !== null && (typeof sourceId !== 'string' || sourceId.length > 100)) {
      throw new Error('sourceId must be a capture source id or null');
    }
    panelDock.setGame(sourceId);
    gameFront.setGame(sourceId);
  });
  ipcMain.handle('scan:is-docked', () => panelDock.isDocked());
  ipcMain.handle('scan:set-docked', (event, docked: unknown) => {
    if (event.sender !== getScanPanel()?.webContents) return;
    if (typeof docked !== 'boolean') throw new Error('docked must be true or false');
    panelDock.setDocked(docked);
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
