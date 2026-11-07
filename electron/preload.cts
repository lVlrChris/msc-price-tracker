import { contextBridge, ipcRenderer } from 'electron';
import type { IpcRendererEvent } from 'electron';
import type { ItemRef, MainView, PlacedMark, ShellApi } from '../shared/types.js';

const shellApi: ShellApi = {
  getShellInfo: () => ipcRenderer.invoke('app:get-shell-info'),
  checkDbHealth: () => ipcRenderer.invoke('db:check-health'),
  getUptime: () => ipcRenderer.invoke('app:get-uptime'),
  startSession: (sourceWindow) => ipcRenderer.invoke('sessions:start', sourceWindow),
  endSession: (id) => ipcRenderer.invoke('sessions:end', id),
  listSessions: () => ipcRenderer.invoke('sessions:list'),
  openScanPanel: () => ipcRenderer.invoke('scan:open-panel'),
  closeScanPanel: (next) => ipcRenderer.invoke('scan:close-panel', next),
  setGameFocus: (config) => ipcRenderer.invoke('game-focus:set', config),
  // A message the main process sends, not a request: subscribe, and hand back the way
  // to unsubscribe (a React effect calls it in its cleanup).
  onMainShow: (listener) => {
    const handler = (_event: IpcRendererEvent, view: MainView) => listener(view);
    ipcRenderer.on('main:show', handler);
    return () => ipcRenderer.removeListener('main:show', handler);
  },
  openInLookup: (item) => ipcRenderer.invoke('lookup:open-item', item),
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
  listWindows: () => ipcRenderer.invoke('capture:list-windows'),
  readShop: (frameImage, layoutOrigin) =>
    ipcRenderer.invoke('ocr:read-shop', frameImage, layoutOrigin),
  readMap: (nameImage) => ipcRenderer.invoke('ocr:read-map', nameImage),
  saveShop: (input) => ipcRenderer.invoke('shops:save', input),
  listItems: (search) => ipcRenderer.invoke('items:list', search),
  listUnidentified: (search) => ipcRenderer.invoke('items:unidentified', search),
  getItemCandidates: (name) => ipcRenderer.invoke('items:candidates', name),
  getDataSummary: () => ipcRenderer.invoke('items:summary'),
  getItemOverview: (item, range) => ipcRenderer.invoke('items:overview', item, range ?? '7d'),
  getItemListings: (item, days) => ipcRenderer.invoke('items:listings', item, days),
  getListingVisit: (visitId) => ipcRenderer.invoke('items:listing-visit', visitId),
  correctListing: (id, price, bundle) => ipcRenderer.invoke('listings:correct', id, price, bundle),
  setListingExcluded: (id, excluded) => ipcRenderer.invoke('listings:exclude', id, excluded),
  resolveNames: (names) => ipcRenderer.invoke('items:resolve-names', names),
  getPriceContext: (items, excludeVisitId) =>
    ipcRenderer.invoke('items:price-context', items, excludeVisitId),
  readGrid: (read) => ipcRenderer.invoke('inventory:read', read),
  getInventoryOverview: () => ipcRenderer.invoke('inventory:overview'),
  setShopListEntry: (entry) => ipcRenderer.invoke('shop-list:set', entry),
  removeShopListEntry: (itemId) => ipcRenderer.invoke('shop-list:remove', itemId),
  keepCapture: (input) => ipcRenderer.invoke('captures:keep', input),
  openCapturesFolder: () => ipcRenderer.invoke('captures:open-folder'),
  watchItem: (itemId, changes) => ipcRenderer.invoke('watchlist:watch', itemId, changes),
  unwatchItem: (itemId) => ipcRenderer.invoke('watchlist:unwatch', itemId),
  listWatchlist: () => ipcRenderer.invoke('watchlist:list'),
  getWatchlistOverview: () => ipcRenderer.invoke('watchlist:overview'),
  matchWatches: (rows) => ipcRenderer.invoke('watchlist:match', rows),
};

contextBridge.exposeInMainWorld('shellApi', shellApi);
