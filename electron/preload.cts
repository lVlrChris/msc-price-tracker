import { contextBridge, ipcRenderer } from 'electron';
import type { IpcRendererEvent } from 'electron';
import type { SyncKind } from '../shared/sync.js';
import type { ItemRef, MainView, PlacedMark, ShellApi, SyncStatus } from '../shared/types.js';

const shellApi: ShellApi = {
  getShellInfo: () => ipcRenderer.invoke('app:get-shell-info'),
  startSession: (sourceWindow) => ipcRenderer.invoke('sessions:start', sourceWindow),
  endSession: (id) => ipcRenderer.invoke('sessions:end', id),
  listSessions: () => ipcRenderer.invoke('sessions:list'),
  openScanPanel: () => ipcRenderer.invoke('scan:open-panel'),
  closeScanPanel: (next) => ipcRenderer.invoke('scan:close-panel', next),
  saveTraining: (session) => ipcRenderer.invoke('training:save', session),
  listTrainingInMap: (mapId, mapNameRaw) =>
    ipcRenderer.invoke('training:in-map', mapId, mapNameRaw),
  latestTraining: () => ipcRenderer.invoke('training:latest'),
  getLootFigures: (itemIds) => ipcRenderer.invoke('training:loot-figures', itemIds),
  listItemNames: () => ipcRenderer.invoke('items:names'),
  setGameFocus: (config) => ipcRenderer.invoke('game-focus:set', config),
  // A message the main process sends, not a request: subscribe, and hand back the way
  // to unsubscribe (a React effect calls it in its cleanup).
  onMainShow: (listener) => {
    const handler = (_event: IpcRendererEvent, view: MainView) => listener(view);
    ipcRenderer.on('main:show', handler);
    return () => ipcRenderer.removeListener('main:show', handler);
  },
  openInPrices: (item) => ipcRenderer.invoke('prices:open-item', item),
  onOpenItem: (listener) => {
    const handler = (_event: IpcRendererEvent, item: ItemRef) => listener(item);
    ipcRenderer.on('main:open-item', handler);
    return () => ipcRenderer.removeListener('main:open-item', handler);
  },
  showOverlay: (scene) => ipcRenderer.invoke('overlay:show', scene),
  onOverlayMarks: (listener) => {
    const handler = (_event: IpcRendererEvent, marks: PlacedMark[]) => listener(marks);
    ipcRenderer.on('overlay:marks', handler);
    return () => ipcRenderer.removeListener('overlay:marks', handler);
  },
  setScanGame: (sourceId) => ipcRenderer.invoke('scan:game-window', sourceId),
  isPanelDocked: () => ipcRenderer.invoke('scan:is-docked'),
  setPanelDocked: (docked) => ipcRenderer.invoke('scan:set-docked', docked),
  onPanelDocked: (listener) => {
    const handler = (_event: IpcRendererEvent, docked: boolean) => listener(docked);
    ipcRenderer.on('scan:docked', handler);
    return () => ipcRenderer.removeListener('scan:docked', handler);
  },
  onGameInFront: (listener) => {
    const handler = (_event: IpcRendererEvent, inFront: boolean) => listener(inFront);
    ipcRenderer.on('scan:game-in-front', handler);
    return () => ipcRenderer.removeListener('scan:game-in-front', handler);
  },
  listWindows: () => ipcRenderer.invoke('capture:list-windows'),
  openCapture: (sourceId) => ipcRenderer.invoke('capture:open', sourceId),
  grabCapture: (capture, area) => ipcRenderer.invoke('capture:grab', capture, area ?? null),
  waitForFrame: (capture, ms) => ipcRenderer.invoke('capture:wait', capture, ms),
  closeCapture: (capture) => ipcRenderer.invoke('capture:close', capture),
  logPlace: (event) => ipcRenderer.invoke('place:log', event),
  scanShop: (shopImage, layoutOrigin, input) =>
    ipcRenderer.invoke('shops:scan', shopImage, layoutOrigin, input),
  readMap: (nameImage, size) => ipcRenderer.invoke('ocr:read-map', nameImage, size),
  listItems: (search) => ipcRenderer.invoke('items:list', search),
  listUnidentified: (search) => ipcRenderer.invoke('items:unidentified', search),
  getItemCandidates: (name) => ipcRenderer.invoke('items:candidates', name),
  getDataSummary: () => ipcRenderer.invoke('items:summary'),
  getItemOverview: (item, range) => ipcRenderer.invoke('items:overview', item, range ?? '7d'),
  getItemListings: (item, days) => ipcRenderer.invoke('items:listings', item, days),
  getListingVisit: (visitId) => ipcRenderer.invoke('items:listing-visit', visitId),
  correctListing: (id, price, bundle) => ipcRenderer.invoke('listings:correct', id, price, bundle),
  setListingExcluded: (id, excluded) => ipcRenderer.invoke('listings:exclude', id, excluded),
  readGrid: (read) => ipcRenderer.invoke('inventory:read', read),
  readQuickSlots: (pictures) => ipcRenderer.invoke('quick-slots:read', pictures),
  getInventoryOverview: () => ipcRenderer.invoke('inventory:overview'),
  getCraftingOverview: () => ipcRenderer.invoke('crafting:overview'),
  onInventoryChanged: (listener) => {
    const handler = () => listener();
    ipcRenderer.on('inventory:changed', handler);
    return () => ipcRenderer.removeListener('inventory:changed', handler);
  },
  saveCraftPlan: (plan) => ipcRenderer.invoke('crafting:save-plan', plan),
  setShopListEntry: (entry) => ipcRenderer.invoke('shop-list:set', entry),
  removeShopListEntry: (itemId) => ipcRenderer.invoke('shop-list:remove', itemId),
  openCapturesFolder: () => ipcRenderer.invoke('captures:open-folder'),
  getKeptFramesSize: () => ipcRenderer.invoke('captures:size'),
  clearKeptFrames: () => ipcRenderer.invoke('captures:clear'),
  keepFrame: (image, frame) => ipcRenderer.invoke('captures:keep-frame', image, frame),
  recordLookTiming: (sessionId, look) => ipcRenderer.invoke('scan:look-timing', sessionId, look),
  watchItem: (itemId, changes) => ipcRenderer.invoke('watchlist:watch', itemId, changes),
  unwatchItem: (itemId) => ipcRenderer.invoke('watchlist:unwatch', itemId),
  listWatchlist: () => ipcRenderer.invoke('watchlist:list'),
  getWatchlistOverview: () => ipcRenderer.invoke('watchlist:overview'),
  minimizeWindow: () => ipcRenderer.invoke('window:minimize'),
  toggleMaximizeWindow: () => ipcRenderer.invoke('window:toggle-maximize'),
  closeWindow: () => ipcRenderer.invoke('window:close'),
  isWindowMaximized: () => ipcRenderer.invoke('window:is-maximized'),
  onWindowMaximized: (listener) => {
    const handler = (_event: IpcRendererEvent, maximized: boolean) => listener(maximized);
    ipcRenderer.on('window:maximized', handler);
    return () => ipcRenderer.removeListener('window:maximized', handler);
  },
  getSyncStatus: () => ipcRenderer.invoke('sync:status'),
  onSyncStatus: (listener) => {
    const handler = (_event: IpcRendererEvent, status: SyncStatus) => listener(status);
    ipcRenderer.on('sync:status', handler);
    return () => ipcRenderer.removeListener('sync:status', handler);
  },
  onSyncedData: (listener) => {
    const handler = (_event: IpcRendererEvent, kinds: SyncKind[]) => listener(kinds);
    ipcRenderer.on('sync:data', handler);
    return () => ipcRenderer.removeListener('sync:data', handler);
  },
  getDeviceName: () => ipcRenderer.invoke('sync:device-name'),
  setUpSync: (address, setupCode, deviceName) =>
    ipcRenderer.invoke('sync:set-up', address, setupCode, deviceName),
  joinSync: (address, code, deviceName) =>
    ipcRenderer.invoke('sync:join', address, code, deviceName),
  turnOffSync: () => ipcRenderer.invoke('sync:turn-off'),
  createPairCode: () => ipcRenderer.invoke('sync:pair-code'),
  listSyncDevices: () => ipcRenderer.invoke('sync:devices'),
  removeSyncDevice: (id) => ipcRenderer.invoke('sync:remove-device', id),
  getUpdateReady: () => ipcRenderer.invoke('update:ready'),
  onUpdateReady: (listener) => {
    const handler = (_event: IpcRendererEvent, version: string) => listener(version);
    ipcRenderer.on('update:ready', handler);
    return () => ipcRenderer.removeListener('update:ready', handler);
  },
  checkForUpdate: () => ipcRenderer.invoke('update:check'),
  installUpdate: () => ipcRenderer.invoke('update:install'),
};

contextBridge.exposeInMainWorld('shellApi', shellApi);
