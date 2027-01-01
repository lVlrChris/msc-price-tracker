// Types shared by the main process, preload and renderer.
// A .d.ts file holds types only and emits no JavaScript, so both the Electron
// build and the Vite build can import it without either one compiling it.
import type { PairCode, SyncDevice, SyncKind } from './sync.js';

export type ShellInfo = {
  // This app's version, from package.json (app.getVersion()).
  version: string;
  // False under npm run dev: only the installed app updates itself.
  packaged: boolean;
  electron: string;
  chrome: string;
  node: string;
  platform: string;
};

// A kind of data that has stopped syncing on this device, while the rest goes on.
export type SyncPause = {
  kind: SyncKind;
  // 'newer-format': another device has a newer app. 'unknown-items': it has items or maps that
  // aren't in maplestory.io's lists yet. 'unreadable': a document that isn't what it should be.
  why: 'newer-format' | 'unknown-items' | 'unreadable';
};

export type SyncStatus =
  | { on: false }
  | {
      on: true;
      address: string;
      // 'offline': no answer, so changes wait here. 'not-paired': the server doesn't know this
      // device (removed, or a new server). 'failing': something else, in `error`.
      state: 'starting' | 'syncing' | 'up-to-date' | 'offline' | 'not-paired' | 'failing';
      error: string | null;
      syncedAt: Date | null; // when this device and the server last had the same data
      waiting: number; // changes still to send
      received: number; // documents saved since this round began
      paused: SyncPause[];
    };

// What you typed was refused, with why; or it worked. Not a rejected promise: Electron puts its own
// words around an error's message.
export type SyncSetupResult = { ok: true } | { ok: false; message: string };

// What Check for updates found (electron/app/updater.ts).
export type UpdateCheck =
  // The newest version is the one running.
  | { kind: 'up-to-date' }
  // A newer version is downloading; onUpdateReady fires when it's done.
  | { kind: 'downloading'; version: string }
  // A newer version is downloaded and installs when the app quits.
  | { kind: 'ready'; version: string }
  // Offline, GitHub down, or not the installed app. The details are in the main process's log.
  | { kind: 'failed' };

export type ScanSession = {
  id: number;
  startedAt: Date;
  endedAt: Date | null;
  sourceWindow: string | null;
};

// A session in the scan history, with what it collected.
export type ScanSessionSummary = ScanSession & {
  shops: number; // shop visits
  rows: number; // price records saved
  sold: number; // of those, sold-out listings
};

export type CaptureSource = {
  id: string;
  name: string;
  thumbnail: string; // PNG data URL
};

export type CaptureFrame = {
  sourceId: string;
  width: number;
  height: number;
  capturedAt: Date;
  image: string; // PNG data URL
};

// Raw pixels, 4 bytes each in R, G, B, A order (a canvas's ImageData), row by row.
// Sent between processes instead of PNGs: encoding and decoding those took longer
// than finding the shop.
export type RgbaImage = {
  width: number;
  height: number;
  data: Uint8Array;
};

// A window's latest frame from the capture helper: its client area, RGBA row by row, and how
// long ago the window sent it (a minimised or frozen window stops sending).
export type CapturedPixels = {
  width: number;
  height: number;
  pixels: Uint8Array<ArrayBuffer>; // as IPC delivers it: never a SharedArrayBuffer
  ageMs: number;
  helperMs: number; // how long main waited for the helper's answer, for timing a grab
};

// What one pass of the scan loop did (src/game/scan-timing.ts).
export type LookKind =
  | 'shop-read' // the shop changed, so it was read
  | 'shop-same' // the shop was open and unchanged
  | 'shop-unchanged' // its pixels changed, but none that a reading looks at: main didn't read it
  | 'own-shop' // your own shop: not read, the panel shows selling (docs/selling-plan.md)
  | 'no-shop' // searched for a shop and found none
  | 'glance' // no shop lately: only the place and the open windows checked
  | 'fade'
  | 'frozen'
  | 'error';

// One pass of the scan loop, as Settings → Measure scan speed writes it. Times in ms.
export type LookTiming = {
  at: number; // when its grab was asked for, ms since 1970
  kind: LookKind;
  frameAgeMs: number; // how old the helper's newest frame was when grabbed
  sinceLastGrabMs: number | null; // a change on screen can have waited this long to be grabbed
  steps: Record<string, number>; // in the order they ran; together the time to the next grab
  main?: Record<string, number>; // inside main, for a shop read (ScannedShop.timings)
  shownMs?: number | null; // from the grab to the panel painting the reading; null: no paint
};

// A rectangle in image pixels (not screen pixels).
export type Region = {
  x: number;
  y: number;
  width: number;
  height: number;
};

// What the overlay marks on a shop row (docs/overlay-plan.md): an unsure reading, or a deal
// (cheap; below what an NPC pays; a watched item; a watched item at or below its target). Rows
// read fine and rows covered by a tooltip get nothing.
export type OverlayMarkKind = 'unsure' | 'cheap' | 'npc' | 'watched' | 'target';

// The scan panel's latest reading, for the overlay: which game window, its capture's size,
// where the shop's layout origin is in the capture, and the marks of each row (by slot).
export type OverlayScene = {
  sourceId: string; // the game window's capture source: "window:<handle>:1"
  captureWidth: number;
  captureHeight: number;
  layoutOrigin: Point; // ShopMatch.layoutOrigin, in capture pixels
  rows: { slot: number; marks: OverlayMarkKind[] }[];
};

// A row's marks placed in the overlay window's own pixels: the box is the row's price line,
// and the marks sit at its right end, where the line leaves room.
export type PlacedMark = { kinds: OverlayMarkKind[]; rect: Region };

export type Point = {
  x: number;
  y: number;
};

// What we learned from one calibration: a small image that is always part of the
// shop window (the anchor), and where the whole shop sits relative to it.
export type ShopTemplate = {
  anchor: string; // PNG data URL
  offset: Region; // shop rectangle, with x/y relative to the anchor's top-left corner
  // Where the built-in button image (src/assets/shop-buttons.png) sits relative to
  // the anchor. The item row layout is measured from that exact image.
  layoutOrigin: Point;
};

export type ShopMatch = {
  score: number; // 1 = perfect match, around 0.3 = nothing like it
  anchor: Point; // where the anchor's top-left corner matched best
  region: Region; // where the shop would be, based on the best match
  layoutOrigin: Point; // where the built-in button image is in this frame
};

export type ShopRow = {
  slot: number; // 0 = top visible row
  name: string;
  truncated: boolean; // the game shortens long names with "..."
  soldOut: boolean; // greyed-out row: this item already sold at this price
  bundle: number | null; // the "1" in "1 for 12,999 mesos"
  price: number | null; // null when the price line couldn't be parsed
  rawPrice: string; // exactly what OCR read, kept for checking mistakes
  confidence: number; // OCR's own 0-100 score, the lower of the two lines
  priceConfidence: number; // the price line's score alone
  // The items the row's icon could be: one, or several sharing that art. Empty when the icon
  // says nothing: covered, an item without an icon, or icons still loading. A sold-out row's
  // faded icon is read too, with the fade undone (electron/reading/shop-icons.ts).
  iconIds: number[];
  // What the icon settled when the row was read, for the scan panel (electron/catalog/row-identity.ts):
  // the item, or that it rules out the name's match. Null: the name decides, as without icons.
  // The save works this out again from iconIds rather than trust it.
  byIcon: IconVerdict | null;
};

export type IconVerdict = { kind: 'icon'; itemId: number; name: string } | { kind: 'disputed' };

export type ShopReading = {
  title: string;
  seller: string;
  rows: ShopRow[];
  coveredSlots: number[]; // rows hidden by a tooltip or the cursor; not read this time
  // A hovered row's tooltip: the item's full name, and the slots the cursor could be on.
  tooltip: { title: string; slots: number[] } | null;
};

export type SaveShopInput = {
  sessionId: number; // the running scan's own session
  capturedAt: Date;
  shopTitle: string;
  sellerName: string;
  // The visit the scan last saved to, if that shop's window hasn't closed since.
  openVisitId: number | null;
  imageHash: string; // SHA-256 of the shop crop's pixels, as hex
  rows: ShopRow[];
  tooltip: ShopReading['tooltip'];
  // Where you are as the shop is saved; null for what isn't known right now.
  mapId: number | null;
  mapNameRaw: string | null;
  channel: number | null;
};

// The game panel's two modes: reading shops in the Free Market, training anywhere else. The
// map you're in picks it (src/game/GamePanel.tsx).
export type PanelMode = 'scan' | 'training';

// The minimap's three sizes, which its − and + buttons step through. Full: the map's name on a
// panel above the map. Small: the map alone, no name. Bar: only its title bar, with the name in
// it ("Hidden Street : Free Market <18>").
export type MinimapSize = 'full' | 'small' | 'bar';

// An item's name as the messages at the bottom right of the game can show it (items:names), once
// each, with the item it means.
export type NamedItem = { id: number; name: string };

// What one of the game's quick slots shows (quick-slots:read): how many you have left, null when
// there's no number, and the items with the icon in it, none when it isn't known.
export type QuickSlot = { count: number | null; items: NamedItem[] };

// So many of an item. itemId null: the name isn't on the item list, or could be several items.
export type ItemCount = { itemId: number | null; name: string; count: number };

// What a training session picked up, read from those messages.
export type Loot = {
  mesos: number;
  items: ItemCount[]; // one a name
};

// The EXP bar at one moment, with the mesos the session had picked up by then (null: no message had
// been read).
export type TrainingReading = { at: Date; exp: number; percent: number; mesos: number | null };

// One training session as the panel saves it (training:save). id null: not saved yet.
export type TrainingSave = {
  id: number | null;
  mapId: number | null;
  mapNameRaw: string | null;
  startedAt: Date;
  endedAt: Date;
  expGained: number;
  levelsGained: number;
  deaths: number;
  expLost: number;
  loot: Loot | null; // so far, in all; null: no message was read yet
  used: ItemCount[] | null; // used up so far, one a name; null: the quick slots weren't read yet
  // Only the readings not saved before.
  readings: TrainingReading[];
};

// An earlier training session in a map, to compare this one with.
export type PastTraining = { id: number; startedAt: Date; endedAt: Date; expGained: number };

// The last training session saved, with every reading, so a panel that reloads can carry it on
// (training:latest). `map`: null when it was saved without one.
export type SavedTraining = {
  id: number;
  map: MapReading | null;
  startedAt: Date;
  endedAt: Date;
  loot: Loot | null;
  used: ItemCount[] | null;
  readings: TrainingReading[];
  // The EXP bar in the hour before it ended, in other maps: for what the last hour gained.
  before: { at: Date; exp: number; percent: number }[];
};

// The map the minimap names. A name that isn't in the map list, or a room whose number
// isn't certain ("Free Market <?>"), has no mapId and is shown as it stands.
export type MapReading = {
  mapId: number | null;
  name: string; // to show: the map list's name when it matched
  rawName: string; // what's stored with the visit
};

// Why the scan kept a frame for test data (Settings → Collect test frames, src/game/frame-keeper.ts).
// Some come from a reader's answer; the fades don't need any reader, so they also catch frames
// a reader got wrong.
export type FrameMoment =
  | 'shop-new' // into a shop not seen before in this scan
  | 'shop-tooltip' // a row's tooltip appeared
  | 'shop-unsure' // the shop has a row the scan isn't sure of
  | 'channel-list' // the channel list opened, or another channel was selected in it
  | 'before-fade' // the last frame before a fade: what led to it (a channel change, a portal)
  | 'after-fade' // a frame of where the fade led, once it has settled
  | 'map' // the minimap named a new map
  | 'map-unknown' // the minimap shows a name the map list doesn't know
  | 'inventory' // the inventory opened, or its tab changed
  | 'inventory-scroll' // a grid was read scrolled to another row than before
  | 'storage' // storage opened, or its tab changed
  | 'slot-tooltip' // a slot's tooltip named its item
  | 'slot-missed'; // a slot's tooltip was seen but couldn't be told (SlotHover, GridResult.unplaced)

// What the scan read around a kept frame, to check by eye and turn into a fixture's expected
// answer. Positions are in the frame's pixels.
export type FrameReadings = {
  // The open shop as last read, in test/fixtures/shops/expected.json's shape.
  shop: {
    layoutOrigin: Point;
    region: Region;
    title: string;
    seller: string;
    coveredSlots: number[];
    tooltip: ShopReading['tooltip'];
    rows: Pick<ShopRow, 'slot' | 'name' | 'bundle' | 'price' | 'soldOut' | 'confidence'>[];
  } | null;
  place: { map: MapReading | null; channel: number | null };
  // The minimap as last found: its size, its title label (for the bar: its buttons) and the map's
  // name, null at the size that hides it.
  minimap: { size: MinimapSize; title: Point; name: Region | null } | null;
  // `at`: the list's top-left cell.
  channelList: { yours: number | null; selected: number | null; at: Point } | null;
  windows: Record<'inventory' | 'storage', { at: Point; tab: string | null } | null>;
  // The open windows' grids as last read; `at` is the top-left slot, which is slot `firstSlot`.
  grids: {
    kind: 'inventory' | 'storage';
    owner: 'character' | 'storage';
    tab: string;
    at: Point;
    firstSlot?: number; // missing in frames kept before 2026-11-18
    slots: SlotRead[];
  }[];
  slotTooltip: string | null; // the item a slot's tooltip named
};

// A whole frame kept for test data, saved as a PNG beside a JSON file of the rest.
export type KeptFrame = {
  sessionId: number;
  capturedAt: Date;
  moments: FrameMoment[];
  readings: FrameReadings;
};

export type SavedShop = {
  sessionId: number;
  visitId: number;
  newVisit: boolean; // false = this capture continued the visit you were already in
  snapshotId: number | null; // null when every row was already recorded: nothing saved
  savedRows: number; // rows not seen before in this visit
  savedSlots: number[]; // where those rows are in the shop window, for the panel to mark them
  skippedRows: number; // rows already recorded in this visit
};

// One look at the open shop, as the scan panel sends it with the shop's pixels (scanShop).
export type ScanShopInput = {
  sessionId: number; // the running scan's own session
  capturedAt: Date;
  imageHash: string; // SHA-256 of the shop crop's pixels, as hex
  // The shop's window has stayed open since the scan's last look: then it's still the same
  // shop, whatever OCR reads this time (a sprite over the seller's name).
  stillOpen: boolean;
  // Where you are; null for what isn't known right now.
  mapId: number | null;
  mapNameRaw: string | null;
  channel: number | null;
};

// Something the game panel saw about where you are, for the place log (src/game/place-log.ts).
// `at`: when it happened in the game, which can be a moment before it was known.
export type PlaceEvent = { at: Date } & (
  | { kind: 'start' } // it starts looking, or lost the game: anything may have happened before
  | { kind: 'map'; mapId: number | null; mapNameRaw: string } // you're on another map
  | { kind: 'channel'; channel: number } // your channel is known now
  | { kind: 'channel-unsure' } // you may have changed channel here
);

// A shop row with everything the scan settled about it (electron/scan/shop-visit.ts).
export type SettledRow = {
  row: ShopRow;
  // The item it's a listing of, as the Prices view groups them: the item its tooltip showed, else the
  // one its icon settled, else its name's match, else its raw name.
  item: ItemRef;
  name: string; // to show: the item's name in the item list, or what OCR read when it has none
  nameNote: string | null; // where `name` came from, when it isn't what OCR read
  itemUnknown: boolean; // the name was looked up and no item fits it (or the icon disputes it)
  context: PriceContext | null; // what its price is compared with; null when not compared
  watch: WatchMatch;
};

// What happened in this look that the panel tells you about.
export type ShopEvent =
  | { kind: 'visit'; newVisit: boolean; title: string } // into a shop: new, or back at one
  | { kind: 'hovered'; slot: number; name: string } // a tooltip named a row: its item's name
  | { kind: 'watch'; match: Exclude<WatchMatch, { kind: 'none' }>; row: ShopRow }; // once a visit

// The shop as one look saw it, every row settled.
export type ScannedShop = {
  title: string;
  seller: string;
  rows: SettledRow[];
  coveredSlots: number[]; // rows hidden by a tooltip or the cursor; not read this time
  coveredRows: SettledRow[]; // what earlier looks read in those slots, where known
  tooltip: ShopReading['tooltip']; // a hovered row's tooltip, as read
  saved: SavedShop | null; // null: nothing to save (no rows read), or the save failed
  saveError: string | null; // why the save failed
  events: ShopEvent[];
  warnings: string[]; // extras that failed: the price comparison, the watchlist
  // How long main spent on each part, in ms, for Settings → Measure scan speed. Counts too:
  // ocrLines read, of them ocrCached already known.
  timings?: Record<string, number>;
  // Everything the reading depends on is as it was last look: nothing was read or saved, and the
  // rest is that look's answer again (its events and save were dealt with then).
  unchanged?: boolean;
};

// What the Prices view groups listings by: an item, or a raw name for listings without one (a
// cut-off name that fits several items and wasn't hovered yet). A listing's item is
// the one its tooltip showed, else the one its name was matched to.
export type ItemRef = {
  itemId: number | null; // null: the listings under `name` that have no item
  name: string; // the item's name, or the raw name when itemId is null
};

// What one price figure rests on, for deciding whether to trust it (dataStrength in
// src/prices/data-strength.ts). For an asking price these are for-sale listings, for "Sold
// for" they are sales.
export type DataCounts = {
  count: number; // listings or sales in the recent window
  sellers: number; // distinct sellers of those
  lastSeen: Date | null; // the latest one ever, also before the window; null if never
};

// One listing of an item, with where and when it was seen: a row in the item screen's
// listings table.
export type ItemListing = {
  id: number;
  price: number; // mesos for the whole bundle
  bundle: number | null; // the "100" in "100 for 500,000"; null when not shown
  // How many items `price` is for: `bundle`, or 1 for a single item and for a throwing star
  // stack, which is one item however many it holds (electron/catalog/rechargeable.ts).
  pricedBundle: number;
  soldOut: boolean;
  confidence: number; // OCR's 0-100 score
  rawPrice: string; // exactly what OCR read on the price line
  priceSource: 'ocr' | 'manual'; // 'manual': you corrected price or bundle; rawPrice is still OCR's
  excluded: boolean; // you left it out of the prices
  // Its price is far off the rest this week (electron/prices/outliers.ts), so it's left out of the
  // figures and the chart. Never set on an excluded one, which is out already.
  far: boolean;
  nameRaw: string; // exactly what OCR read as the name
  // How that name became this item: its hover tooltip, its icon, or the name's match.
  // 'disputed': its icon rules out the name's match, so it has no item. Null for a raw name
  // with no item.
  nameSource: 'tooltip' | 'icon' | 'disputed' | 'exact' | 'prefix' | 'fuzzy' | null;
  seenAt: Date;
  seller: string;
  shopTitle: string;
  mapName: string | null; // null when the visit didn't know its map
  channel: number | null; // null when the visit didn't know its channel
  sessionId: number;
  visitId: number;
};

// The shop visit a listing was read in, for the listing drawer.
export type ListingVisit = {
  rows: number; // price records saved in that visit
  startedAt: Date;
  lastSeenAt: Date;
};

// What a scanned price is compared with (docs/price-verdict-plan.md): the item's for-sale
// listings over the last 7 days, from other shop visits than the one being judged.
export type PriceContext = ItemRef & {
  asking: DataCounts; // those listings: how many, from how many sellers
  // Their prices per unit (price / bundle), cheapest first, without the ones far off the rest
  // (electron/prices/outliers.ts).
  unitPrices: number[];
  // The cheapest of those left out below the rest: a misread or a dump. Null when none was.
  farBelow: number | null;
  // What an NPC shop pays for one (maplestory.io); null without an item, or not fetched yet.
  // 0 when an NPC pays nothing.
  npcPrice: number | null;
};

// The item screen's chart ranges: 24 hours by the hour, or 7 or 30 days by the day.
export type ChartRange = '24h' | '7d' | '30d';

// An item's price figures over the recent window (7 days). The Prices list and the item
// card both get them, so both lead with the same number (headline() in src/prices/headline.ts).
// Prices are each: 100 Elixirs for 500,000 count as 5,000.
export type PriceFigures = {
  asking: DataCounts; // for-sale listings
  sales: DataCounts; // sold listings
  lowestAsking: number | null; // cheapest for-sale listing
  medianAsking: number | null; // typical for-sale price
  medianSold: number | null; // typical sold price
  // For when nothing is in the window: the cheapest asking price on the last day it was
  // for sale, or, if it never was, the typical sold price on the last day it sold.
  lastKnown: { price: number; at: Date; sold: boolean } | null;
  stacked: boolean; // some listing came as a stack, so the prices are each
};

// What an item's price can be told from (training:loot-figures): its listings, null when no shop had
// it, and what an NPC pays for one, null when that isn't known.
export type ItemFigures = {
  itemId: number;
  figures: PriceFigures | null;
  npcPrice: number | null;
};

// One line in the Prices list: everything seen of one item (or one unmatched name).
export type ItemSummary = ItemRef &
  PriceFigures & {
    lastSeen: Date;
    truncated: boolean; // the shown name is a raw name that was cut off with "..." in the shop
    // The typical asking price on each of the last days, oldest first; null for a day with
    // no listings. Empty for a name with no item.
    trend: (number | null)[];
  };

// One line in the Prices Unidentified section: a name with no item, and how many it could be.
export type UnidentifiedName = ItemSummary & { candidates: number };

// One item over a recent window, for the item card and its chart.
export type ItemOverview = ItemRef &
  PriceFigures & {
    days: number; // the window, e.g. 7
    bucket: 'hour' | 'day'; // what one entry of `daily` covers: hours for a 24-hour chart
    daysSeen: number; // days in the window with at least one scan of this item
    // For sale only, one entry per bucket with listings; `day` is the bucket's start.
    // Prices each, like the figures; soldPrices too.
    daily: { day: Date; low: number; median: number; high: number; count: number }[];
    soldPrices: { at: Date; price: number }[];
    // Listings in the window priced far off the rest (electron/prices/outliers.ts): a misread, a troll
    // price or a placeholder. Every figure, `daily` and `soldPrices` leave them out; the counts
    // and the listings keep them.
    farCount: number;
    // What an NPC shop pays for one (a whole stack for stars and bullets), as PriceContext has it.
    npcPrice: number | null;
  };

// The item a scanned name was matched to, and how: 'prefix' completed a cut-off name,
// 'fuzzy' corrected a misread one.
export type ResolvedName = {
  nameRaw: string;
  itemId: number;
  itemName: string;
  method: 'exact' | 'prefix' | 'fuzzy';
};

export type DataSummary = {
  listings: number;
  shops: number;
  lastScan: Date | null;
};

// What a watch can be given. Leaving a field out keeps what's stored; null clears it.
export type WatchChanges = {
  targetPrice?: number | null; // mesos per unit
  note?: string | null;
};

// An item on the watchlist, as stored.
export type Watch = {
  itemId: number;
  targetPrice: number | null; // mesos per unit; null when no target was set
  note: string | null;
  addedAt: Date;
};

// A watch with its item's name, for the Watchlist screen.
export type WatchedItem = Watch & {
  name: string;
  category: string;
};

// What a scanned shop row means for the watchlist (watchMatch in electron/scan/watch-match.ts):
// - none: not a watched item (or sold, so there's nothing to buy)
// - maybe: a cut-off name with no item yet that fits one or more watched items; a hover
//   tooltip settles it
// - seen: a watched item, above its target or without one (unitPrice null when the
//   price couldn't be read)
// - below: a watched item at or below its target
export type WatchMatch =
  | { kind: 'none' }
  | { kind: 'maybe'; watches: WatchedItem[] }
  | { kind: 'seen'; watch: WatchedItem; unitPrice: number | null }
  | { kind: 'below'; watch: WatchedItem; unitPrice: number };

// A scanned row as watchMatch needs it, with the item the open shop visit settled for it.
export type WatchMatchInput = {
  row: Pick<ShopRow, 'name' | 'truncated' | 'soldOut' | 'bundle' | 'price'>;
  item: ItemRef;
};

// A watched item with where it stands this week, for the Watchlist screen. Prices are per
// unit, like the target: 100 for 500,000 counts as 5,000.
export type WatchlistEntry = WatchedItem & {
  asking: DataCounts; // for-sale listings in the window, for the Low data mark
  // The cheapest for-sale listing in the window, and where it was; null when there's none.
  cheapest: {
    unitPrice: number;
    price: number; // what the shop asked for the whole bundle
    bundleSize: number | null; // null for a single item
    seller: string;
    shopTitle: string;
    mapName: string | null;
    channel: number | null;
    at: Date;
  } | null;
  npcPrice: number | null; // what an NPC shop pays for one, as PriceContext has it
};

// Why the scan panel closed: End ('scan-ended'; the main window stays as it is), or a
// problem that needs scan setup (the game window or the shop couldn't be found).
export type MainView = 'scan-ended' | 'setup-window' | 'setup-calibrate';

// What happens when you switch to the game: nothing, the scan panel comes up if it's open,
// or it also opens (and starts a scan) when it's closed. It never takes the game's focus.
export type GameFocusMode = 'off' | 'raise' | 'open';

// What the main process needs to know for that. The settings live in the renderer's
// localStorage, so the main window sends this at start and whenever it may have changed.
export type GameFocusConfig = {
  mode: GameFocusMode;
  windowName: string | null; // the game window's title, as picked in setup
  canStartScan: boolean; // calibrated and not in the middle of setup
};

// A crop of one inventory or storage grid, for main to read. `slots` leaves out the ones something
// else may be covering. `tooltip` is the title of a tooltip over the grid, and the slots it can
// belong to.
export type GridRead = {
  owner: 'character' | 'storage';
  tab: string;
  image: RgbaImage;
  slots: number[]; // positions on screen, 0 to 29, as are the tooltip's
  // The slot at position 0: rows scrolled past × 5. Null when the tab was already scrolled as the scan
  // started, so that can't be told: the read then only looks for it (GridResult.foundAt).
  firstSlot: number | null;
  storageNumbers: boolean;
  tooltip: { title: RgbaImage; slots: number[] } | null;
};

// One occupied slot as a grid read saw it: its item by name (null when unknown, or when several
// items share its icon), and its number. `items`: the item, or those sharing its icon, so a
// fixture's test can be given their icons.
export type SlotRead = {
  slot: number; // its position on screen, like GridRead's slots
  item: string | null;
  shared: boolean;
  quantity: number | null;
  items: { id: number; name: string; category: string }[];
};

// What a slot's tooltip told (docs/selling-plan.md): the item, or why it couldn't. `unread`: no
// slot the cursor could be on holds an item the scan knows yet. `no-match`: the title (as read,
// maybe '') fits none of the items there, or more than one.
export type SlotHover =
  | { kind: 'item'; itemId: number; name: string }
  | { kind: 'unread' }
  | { kind: 'no-match'; title: string };

// `slots`: every slot this read looked at that isn't empty. `named`: a shared-icon slot the
// tooltip settled. `hover`: null without a tooltip.
export type GridResult = {
  // The slot at position 0, found by what the slots hold. Only for a read that asked for it.
  foundAt?: number;
  changed: number;
  named: string | null;
  slots: SlotRead[];
  hover: SlotHover | null;
  unplaced?: boolean; // the tooltip told the item, but not which slot it's in, so none was named
};

// An item you have, and its for-sale listings this week.
export type OwnedItem = {
  itemId: number;
  name: string;
  carrying: number;
  stored: number;
  picture: string; // one of its slots as captured, to check the match by eye
  category: string; // Equip, Use, Setup, Etc or Cash, as the item list says
  context: PriceContext; // its for-sale listings this week
  soldPrices: number[]; // its sold listings this week, each, cheapest first
};

// A slot that can't go on the sell list yet. `possible`: how many items share its icon.
export type NeedsLook = {
  owner: string;
  tab: string;
  slot: number;
  state: 'shared' | 'unknown';
  possible: number;
  quantity: number | null;
  picture: string;
  seenAt: Date;
};

export type TabRead = { owner: string; tab: string; readAt: Date };
// As the game's To sell box asks: items in all, items per bundle, and the price of one bundle.
// The price is null until you set one, for an item with no price to start at.
export type ShopListEntry = {
  itemId: number;
  quantity: number;
  bundle: number;
  price: number | null;
};

export type ShopListItem = ShopListEntry & { name: string };

export type InventoryOverview = {
  items: OwnedItem[];
  needsLook: NeedsLook[];
  tabs: TabRead[];
  shopList: ShopListItem[];
};

// Crafting (docs/crafting-plan.md). One craft of a recipe makes result.count of its item and
// uses up each ingredient's count; the journal's Additive (a catalyst) is one, flagged.
export type RecipePart = { itemId: number; name: string; count: number; additive: boolean };

export type Recipe = {
  id: number;
  profession: string; // Smithing, Weaponcrafting, Tailoring, Woodcrafting, Leatherworking, Arcforge
  tier: number; // the profession level it needs
  result: { itemId: number; name: string; count: number };
  meso: number; // per craft
  ingredients: RecipePart[];
};

// A recipe on the craft list, how many times you mean to craft it, and whether with its Additive
// (the catalyst: optional in the game, so off until you tick it).
export type CraftEntry = { recipeId: number; times: number; additive: boolean };
// An ingredient you'll craft yourself, by this recipe, instead of getting it.
export type CraftItself = { itemId: number; recipeId: number };
export type CraftPlan = { entries: CraftEntry[]; craftItself: CraftItself[] };

// How many of an item the last inventory and storage reads saw.
export type OwnedCount = { itemId: number; carrying: number; stored: number };

export type CraftingOverview = {
  recipes: Recipe[];
  plan: CraftPlan;
  owned: OwnedCount[];
  tabs: TabRead[]; // when each inventory tab and storage were last read
  watched: number[]; // item ids on the watchlist
};

// The contract between preload (which implements it) and renderer (which calls it).
export interface ShellApi {
  listWindows: () => Promise<CaptureSource[]>;
  // Capturing a window (src/game/capture.ts): open a capture of a capture source, grab its latest
  // frame, wait for a newer one (true) or not within ms (false), close it.
  openCapture: (sourceId: string) => Promise<number>;
  // `area`: only that part of the window, in its pixels; fails when it's outside the window.
  grabCapture: (capture: number, area?: Region | null) => Promise<CapturedPixels>;
  waitForFrame: (capture: number, ms: number) => Promise<boolean>;
  closeCapture: (capture: number) => Promise<void>;
  // One look at the open shop: read it, save what's new and settle each row.
  scanShop: (
    shopImage: RgbaImage,
    layoutOrigin: Point,
    input: ScanShopInput,
  ) => Promise<ScannedShop>;
  // Adds to the place log. Resolves with how many shops a channel was filled in for.
  logPlace: (event: PlaceEvent) => Promise<number>;
  // The map named in a crop of the minimap's name: its two lines at full size, or the one line
  // of the minimized bar. Null when they don't read as one.
  readMap: (nameImage: RgbaImage, size: 'full' | 'bar') => Promise<MapReading | null>;
  readGrid: (read: GridRead) => Promise<GridResult>;
  // What each of these quick slots shows, from its picture.
  readQuickSlots: (pictures: RgbaImage[]) => Promise<QuickSlot[]>;
  getInventoryOverview: () => Promise<InventoryOverview>;
  getCraftingOverview: () => Promise<CraftingOverview>;
  // A scan saved a change to your inventory or storage. Returns the way to unsubscribe.
  onInventoryChanged: (listener: () => void) => () => void;
  saveCraftPlan: (plan: CraftPlan) => Promise<void>; // replaces the saved one
  setShopListEntry: (entry: ShopListEntry) => Promise<void>;
  removeShopListEntry: (itemId: number) => Promise<void>;
  listItems: (search: string | null) => Promise<ItemSummary[]>;
  listUnidentified: (search: string | null) => Promise<UnidentifiedName[]>;
  getItemCandidates: (name: string) => Promise<ItemRef[]>;
  getDataSummary: () => Promise<DataSummary>;
  // range: the window, for the item screen's chart; the Prices card's week by default.
  getItemOverview: (item: ItemRef, range?: ChartRange) => Promise<ItemOverview>;
  getItemListings: (item: ItemRef, days: number) => Promise<ItemListing[]>;
  getListingVisit: (visitId: number) => Promise<ListingVisit | null>;
  // Your fixes to one reading. Both return false when the reading no longer exists.
  correctListing: (id: number, price: number, bundle: number) => Promise<boolean>;
  setListingExcluded: (id: number, excluded: boolean) => Promise<boolean>;
  openCapturesFolder: () => Promise<void>;
  // The test frames the scan kept: the room they take, in bytes, and deleting them all. Nothing
  // else in the captures folder counts or goes.
  getKeptFramesSize: () => Promise<number>;
  clearKeptFrames: () => Promise<void>;
  // Saves a whole frame and what the scan read from it, for test data.
  keepFrame: (image: RgbaImage, frame: KeptFrame) => Promise<void>;
  // Adds one look of a scan to that session's timing file (Settings → Measure scan speed).
  recordLookTiming: (sessionId: number, look: LookTiming) => Promise<void>;
  watchItem: (itemId: number, changes?: WatchChanges) => Promise<Watch>;
  unwatchItem: (itemId: number) => Promise<boolean>; // false when it wasn't watched
  listWatchlist: () => Promise<WatchedItem[]>;
  getWatchlistOverview: () => Promise<WatchlistEntry[]>;
  getShellInfo: () => Promise<ShellInfo>;
  startSession: (sourceWindow: string | null) => Promise<ScanSession>;
  endSession: (id: number) => Promise<ScanSession>;
  listSessions: () => Promise<ScanSessionSummary[]>;
  // Opens the game panel in `mode`, or in the mode it had last.
  openScanPanel: () => Promise<void>;
  closeScanPanel: (next: MainView) => Promise<void>;
  // Saves a training session and the readings it hasn't saved yet; returns its id.
  saveTraining: (session: TrainingSave) => Promise<number>;
  // Earlier training sessions in this map, the latest first.
  listTrainingInMap: (mapId: number | null, mapNameRaw: string) => Promise<PastTraining[]>;
  // The last training session saved, with its readings; null when there's none.
  latestTraining: () => Promise<SavedTraining | null>;
  // What these items' prices can be told from, for what loot is worth.
  getLootFigures: (itemIds: number[]) => Promise<ItemFigures[]>;
  // Every item's name, for reading the loot messages.
  listItemNames: () => Promise<NamedItem[]>;
  // Main window only: the settings for bringing the panel up when you switch to the game.
  setGameFocus: (config: GameFocusConfig) => Promise<void>;
  // Main window only: called when the scan panel closes. Returns a function that stops listening.
  onMainShow: (listener: (view: MainView) => void) => () => void;
  // From the scan panel: bring the main window forward with this item in Prices.
  openInPrices: (item: ItemRef) => Promise<void>;
  // Main window only: called when the scan panel asks to open an item.
  onOpenItem: (listener: (item: ItemRef) => void) => () => void;
  // Scan panel: what to mark on the game, or null to clear the overlay.
  showOverlay: (scene: OverlayScene | null) => Promise<void>;
  // Overlay window only: the marks in its own pixels. Returns a function that stops listening.
  onOverlayMarks: (listener: (marks: PlacedMark[]) => void) => () => void;
  // Scan panel: the game window it's capturing, so the panel can attach to its side.
  setScanGame: (sourceId: string | null) => Promise<void>;
  // Scan panel: whether it sits against the game window's side and follows it when it moves.
  isPanelDocked: () => Promise<boolean>;
  setPanelDocked: (docked: boolean) => Promise<void>;
  // Scan panel: dragging it away detached it. Returns a function that stops listening.
  onPanelDocked: (listener: (docked: boolean) => void) => () => void;
  // Scan panel: the game it's capturing came to the front (true) or left it (false), and once
  // for each new capture of it. Returns a function that stops listening.
  onGameInFront: (listener: (inFront: boolean) => void) => () => void;
  // The title bar buttons, for a window without a Windows frame. Each acts on the asking window.
  minimizeWindow: () => Promise<void>;
  toggleMaximizeWindow: () => Promise<void>;
  closeWindow: () => Promise<void>;
  isWindowMaximized: () => Promise<boolean>;
  // Main window: it was maximised (true) or restored (false), by any means. Returns a function
  // that stops listening.
  onWindowMaximized: (listener: (maximized: boolean) => void) => () => void;
  // Sync between devices (electron/sync/): how it's going, now and on every change.
  getSyncStatus: () => Promise<SyncStatus>;
  onSyncStatus: (listener: (status: SyncStatus) => void) => () => void;
  // Changes from another device were saved here. Returns a function that stops listening.
  onSyncedData: (listener: (kinds: SyncKind[]) => void) => () => void;
  // This computer's name, to suggest as the device's.
  getDeviceName: () => Promise<string>;
  // The first device, with the server's setup code; and any other, with a code from a paired one.
  setUpSync: (address: string, setupCode: string, deviceName: string) => Promise<SyncSetupResult>;
  joinSync: (address: string, code: string, deviceName: string) => Promise<SyncSetupResult>;
  // This device keeps its data; it just stops sharing it.
  turnOffSync: () => Promise<void>;
  createPairCode: () => Promise<PairCode>;
  listSyncDevices: () => Promise<SyncDevice[]>;
  removeSyncDevice: (id: string) => Promise<void>;
  // The installed app's update (electron/app/updater.ts): the downloaded version waiting to
  // install when the app quits, or null.
  getUpdateReady: () => Promise<string | null>;
  // A new version finished downloading. Returns a function that stops listening.
  onUpdateReady: (listener: (version: string) => void) => () => void;
  // Looks for a newer version now, instead of at the next check (on start, then every half hour).
  // A newer one starts downloading.
  checkForUpdate: () => Promise<UpdateCheck>;
  // Closes the app, installs the downloaded version and starts it.
  installUpdate: () => Promise<void>;
}
