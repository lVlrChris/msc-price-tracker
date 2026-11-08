import { useEffect, useRef, useState, type Dispatch, type SetStateAction } from 'react';
import type {
  OverlayMarkKind,
  OverlayScene,
  CaptureSource,
  ItemRef,
  MainView,
  Point,
  PriceContext,
  ResolvedName,
  SavedShop,
  ScanSession,
  ShopReading,
  ShopRow,
  WatchMatch,
  WatchMatchInput,
} from '../shared/types';
import { openCapture, type CaptureStream } from './capture';
import { formatMesos, formatMesosShort, formatPlace, roundMesos } from './format';
import { BellIcon, CoveredIcon, StopIcon, WarningIcon } from './icons';
import { clipRegion, cropPixels, hashPixels, samePixels, toRgbaImage } from './image';
import { ItemIcon } from './ItemIcon';
import { itemKey } from './item-ref';
import { NO_PLACE, placeWarning, type Place } from './location';
import { MesoGlyph } from './MesoGlyph';
import { isUnsure, LOW_CONFIDENCE } from './ocr-confidence';
import { isFade } from './place-reading';
import { createPlaceWatcher } from './place-watcher';
import { createGridReader } from './grid-reader';
import { createGridWatcher, windowChanges } from './grid-watcher';
import { findWindow, loadKeepCaptures, loadTemplate, loadWindowName } from './scan-settings';
import { coveredRows, rememberRows, type SlotMemory } from './slot-memory';
import { SoldCoin } from './SoldCoin';
import { findShop, MATCH_THRESHOLD } from './template-match';
import { typicalPrice, verdict } from './verdict';
import { VerdictMark } from './VerdictMark';
import { playWatchSound } from './watch-sound';

// Not finding a shop for this long usually means the calibration no longer fits.
const NO_MATCH_ALERT_MS = 2 * 60 * 1000;
// The game animates all the time; no new frame for this long means it's minimised.
const FROZEN_MS = 10_000;
// How often to look for the game window again after losing it.
const WINDOW_RETRY_MS = 3000;
// With no shop open, every look searches the whole window, the slowest step there is.
// Searching once a second is quick enough to catch a shop as you open it.
const NO_SHOP_WAIT_MS = 1000;
// With no shop open, how often to check for the fade of a map or channel change and for the
// channel you select in the list. Cheap, and quick enough to see a selection you confirm
// right away, which a look once a second would miss.
const GLANCE_MS = 100;
// After an error, so a lasting one (shop partly off-screen) can't flood the log.
const ERROR_WAIT_MS = 1000;
// The longest to wait for the game's next frame. A minimised game sends none; the
// frozen check notices that.
const FRAME_WAIT_MS = 500;
// What OCR gets is the shop plus this much to its right and below: a hovered row's
// tooltip can open past the shop window's edge.
const TOOLTIP_MARGIN = 100;
const LOG_LENGTH = 4;
// After a scan starts or a fade, how long before the panel warns about a missing place: a
// map is read about a second after you arrive, and walking shouldn't flash a warning.
const SETTLE_MS = 3000;

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

// Waits, but wakes up early when the scan is stopped, so End never has to wait it out.
function sleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal.aborted) return resolve();
    const onAbort = () => {
      clearTimeout(timer);
      resolve();
    };
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    signal.addEventListener('abort', onAbort, { once: true });
  });
}

function elapsed(from: Date, now: Date): string {
  const seconds = Math.max(0, Math.floor((now.getTime() - from.getTime()) / 1000));
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = String(seconds % 60).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`;
}

function clock(date: Date): string {
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

// What needs the user. The scan keeps going through all of these except not-calibrated.
type Problem =
  | { kind: 'no-shop' } // no shop open right now
  | { kind: 'no-match' } // no shop for minutes: calibration may be off
  | { kind: 'frozen' } // the game window stopped updating: minimised?
  | { kind: 'window-lost' } // the game window is gone; looking for it again
  | { kind: 'not-calibrated' } // can't start without setup
  | { kind: 'error'; message: string };

// Problems that mean the shop on screen is no longer what the game shows.
const STALE: Problem['kind'][] = ['no-shop', 'no-match', 'frozen', 'window-lost'];

type Visit = { id: number; title: string; seller: string; newRows: number };

// A reading as the panel shows it: with the rows a tooltip hides, from earlier readings.
type ShownReading = ShopReading & { coveredRows: ShopRow[] };

// What the scan knows about the names it read: the item each name was matched to, the
// full name (and its item) hover tooltips showed for listings in the current shop, and,
// per item, what this shop's prices are compared with (keyed by itemKey).
type Names = {
  matched: Record<string, ResolvedName>;
  asked: Set<string>; // names already looked up, found or not
  hovered: Record<string, { title: string; itemId: number | null }>;
  contexts: Record<string, PriceContext>;
  watches: Record<string, WatchMatch>; // per listing (listingKey), in the current shop visit
};

// The item a row is a listing of, as Lookup groups them: the item its tooltip showed,
// else the item its icon settled, else its name's match, else its raw name. An icon that
// rules out the name's match leaves the raw name, as Lookup does.
function rowItem(row: ShopRow, names: Names): ItemRef {
  const tooltip = names.hovered[listingKey(row)];
  if (tooltip?.itemId != null) return { itemId: tooltip.itemId, name: tooltip.title };
  if (row.byIcon?.kind === 'icon') return { itemId: row.byIcon.itemId, name: row.byIcon.name };
  if (row.byIcon?.kind === 'disputed') return { itemId: null, name: row.name };
  const match = names.matched[row.name];
  if (match) return { itemId: match.itemId, name: match.itemName };
  return { itemId: null, name: row.name };
}

// A row is drawn before its name is looked up, and a name not asked about yet isn't unknown.
function rowIsUnsure(row: ShopRow, names: Names): boolean {
  return isUnsure(row, names.asked.has(row.name) && rowItem(row, names).itemId === null);
}

// What the overlay marks on each read row (docs/overlay-plan.md): only what needs a look.
// An unsure reading, a cheap price, a watched item (at or below its target, or not). Rows
// read fine get nothing; covered rows aren't in `reading.rows`, so they get nothing either.
function overlayRows(reading: ShopReading, names: Names): OverlayScene['rows'] {
  return reading.rows.flatMap((row) => {
    const marks: OverlayMarkKind[] = [];
    if (rowIsUnsure(row, names)) marks.push('unsure');
    else if (!row.soldOut && row.price !== null) {
      const context = names.contexts[itemKey(rowItem(row, names))];
      if (context && verdict(row.price / (row.bundle ?? 1), context) === 'cheap') {
        marks.push('cheap');
      }
    }
    const watch = names.watches[listingKey(row)];
    if (watch?.kind === 'below') marks.push('target');
    else if (watch?.kind === 'seen') marks.push('watched');
    return marks.length > 0 ? [{ slot: row.slot, marks }] : [];
  });
}

// The overlay is extra: a failed message mustn't stop the scan.
function showOverlay(scene: OverlayScene | null) {
  window.shellApi.showOverlay(scene).catch(() => {});
}

// One listing, the same way the main process tells listings apart.
function listingKey(row: ShopRow): string {
  return `${row.name}|${row.bundle}|${row.price ?? row.rawPrice}`;
}
type LogEntry = { id: number; at: Date; text: string; tone?: 'warn' | 'error' };

// A price each, as the log says it: "899", or "5,000 each" for a stack.
function priceEach(unitPrice: number | null, row: ShopRow): string {
  if (unitPrice === null) return 'price not read';
  const price = formatMesos(roundMesos(unitPrice));
  return row.bundle !== null && row.bundle > 1 ? `${price} each` : price;
}

// Tells you about a watched listing: a log line, and for one at or below its target a
// Windows notification and the alert sound too, so it's noticed while the game covers the
// panel. The notification itself is silent: the sound is the one chosen in Settings.
function announceWatch(
  match: WatchMatch,
  row: ShopRow,
  reading: ShopReading,
  where: string | null,
  ui: ScanUi,
) {
  const shop = reading.seller ? `${reading.seller}'s shop` : 'this shop';
  if (match.kind === 'maybe') {
    ui.addLog(`Maybe watched: ${row.name} (hover it to check)`);
  } else if (match.kind === 'seen') {
    ui.addLog(`Watched: ${match.watch.name}, ${priceEach(match.unitPrice, row)} at ${shop}`);
  } else if (match.kind === 'below') {
    const price = priceEach(match.unitPrice, row);
    const target = formatMesos(match.watch.targetPrice!);
    ui.addLog(`At your target: ${match.watch.name}, ${price} at ${shop}`);
    playWatchSound();
    try {
      new Notification(`${match.watch.name} at ${price}`, {
        body: `Your target is ${target}.
${[reading.seller, where ?? reading.title].filter(Boolean).join(' · ')}`,
        silent: true,
      });
    } catch {
      // No notifications on this system: the panel and its log still say it.
    }
  }
}
type Phase = 'starting' | 'scanning' | 'stopped' | 'ending';

// What the scan loop reports to the panel (all React state setters, in the end).
type ScanUi = {
  setProblem: (problem: Problem | null) => void;
  setReading: (reading: ShownReading) => void;
  setSession: (session: ScanSession) => void;
  setNow: (now: Date) => void;
  setPhase: Dispatch<SetStateAction<Phase>>;
  addLog: (text: string, tone?: LogEntry['tone']) => void;
  recordSave: (saved: SavedShop, reading: ShopReading) => void;
  setNames: (names: Names) => void;
  setPlace: (place: Place) => void;
};

// One scan, from finding the game window to ending the session. It lives outside the
// component: it runs for minutes or hours and only reports to the screen through `ui`.
async function runScan(stop: AbortSignal, ui: ScanUi) {
  const template = loadTemplate();
  const windowName = loadWindowName();
  const keepCaptures = loadKeepCaptures(); // for this whole scan
  if (!template) {
    ui.setProblem({ kind: 'not-calibrated' });
    ui.setPhase('stopped');
    return;
  }

  let stream: CaptureStream | null = null;
  let started: ScanSession | null = null;
  let lost = false; // the window went missing at some point; say so when it's back
  let previousShop: ImageData | null = null; // the shop's pixels when it was last read
  let lastAnchor: Point | null = null; // where the shop was last found; kept while it's closed
  let lastMatchAt = Date.now();
  let currentVisit: number | null = null;
  // The visit last saved to, while its shop stays open: what OCR reads in it can vary
  // (a sprite over the seller's name), but the shop can't change without closing.
  let openVisit: number | null = null;
  const matched: Names['matched'] = {};
  const asked = new Set<string>(); // names already looked up (matched or not)
  let hovered: Names['hovered'] = {};
  // Per shop visit: the visit's own listings are left out of its comparisons.
  let contexts: Names['contexts'] = {};
  // The last reading of each slot in this shop: the hovered row is hidden by its own
  // tooltip, so its listing comes from an earlier capture.
  let slotMemory: SlotMemory | null = null;
  let seenShop = false;
  // Per shop visit: which listings are watched items, the item each was last asked with
  // (asked again when a tooltip settles it), and what the log already said about them.
  let watches: Names['watches'] = {};
  let watchAskedFor = new Map<string, string>();
  let announced = new Set<string>();

  // The game window's capture source, for the overlay to find the window on screen.
  let sourceId: string | null = null;

  let lastShopSearch = 0;
  let saidChannel: number | null = null;
  const watcher = createPlaceWatcher((place) => {
    ui.setPlace(place);
    if (place.channel !== null && place.channel !== saidChannel) {
      ui.addLog(`Channel ${place.channel}`);
    }
    if (!place.fadedFrom) saidChannel = place.channel;
  });
  const grids = createGridWatcher((windows, before) => {
    for (const line of windowChanges(before, windows)) ui.addLog(line);
  });
  // Where you are and what's open are extra: failing to read them mustn't stop the scan.
  let placeFailed = false;
  let gridsFailed = false;
  const gridFailed = (err: unknown) => {
    if (!gridsFailed) ui.addLog(`Couldn't read the inventory: ${errorText(err)}`, 'warn');
    gridsFailed = true;
  };
  const gridReader = createGridReader((grid, { changed, named }) => {
    gridsFailed = false;
    if (changed > 0) ui.addLog(`${grid.tab}: ${changed} ${changed === 1 ? 'slot' : 'slots'} read`);
    if (named) ui.addLog(`Tooltip: ${named}`);
  }, gridFailed);
  const lookAround = async (pixels: ImageData, shopOpen: boolean) => {
    try {
      await watcher.look(pixels, shopOpen);
    } catch (err) {
      if (!placeFailed) ui.addLog(`Couldn't read the map: ${errorText(err)}`, 'warn');
      placeFailed = true;
    }
    try {
      // Only a frame the watcher looked at: on any other, the tab it knows may be the one you just
      // left, and that tab would be saved with this one's slots.
      if (await grids.look(pixels, shopOpen)) gridReader.look(pixels, grids.current());
    } catch (err) {
      gridFailed(err);
    }
  };

  const loseWindow = () => {
    stream?.close();
    stream = null;
    previousShop = null;
    openVisit = null;
    showOverlay(null);
    ui.setProblem({ kind: 'window-lost' });
    if (!lost) ui.addLog('Lost the game window', 'warn');
    lost = true;
  };

  try {
    // As fast as the game sends frames: after each look, wait for the next new frame.
    // A look never starts while the previous one is still being read, and a look at an
    // unchanged shop costs little, because reading is skipped.
    while (!stop.aborted) {
      // (Re)connect to the game window, found by its title.
      if (!stream) {
        let source: CaptureSource | null = null;
        try {
          source = findWindow(await window.shellApi.listWindows(), windowName);
          if (source) stream = await openCapture(source.id);
        } catch {
          stream = null;
        }
        if (!source || !stream) {
          loseWindow();
          await sleep(WINDOW_RETRY_MS, stop);
          continue;
        }
        if (lost) ui.addLog('Found the game window again');
        lost = false;
        sourceId = source.id;
        ui.setProblem(null);

        // One scan is one session: it opens with the first look at the game and closes
        // in the `finally` below.
        if (!started) {
          started = await window.shellApi.startSession(source.name);
          ui.setSession(started);
          ui.setNow(new Date());
          ui.setPhase('scanning');
          ui.addLog(`Scanning ${source.name}`);
        }
      }
      const sessionId = started!.id;

      let frame;
      try {
        frame = await stream.grab();
      } catch {
        loseWindow();
        await sleep(WINDOW_RETRY_MS, stop);
        continue;
      }

      if (Date.now() - stream.lastFrameAt() > FROZEN_MS) {
        ui.setProblem({ kind: 'frozen' });
        await sleep(NO_SHOP_WAIT_MS, stop);
        continue;
      }

      // A fade means you're on your way somewhere, and there's nothing to read in it.
      if (isFade(frame.pixels)) {
        watcher.fade();
        await sleep(GLANCE_MS, stop);
        continue;
      }
      if (!seenShop && Date.now() - lastShopSearch < NO_SHOP_WAIT_MS) {
        await lookAround(frame.pixels, false);
        await sleep(GLANCE_MS, stop);
        continue;
      }
      lastShopSearch = Date.now();

      // How long to wait before the next look; 0 means "until the next frame".
      let wait = 0;
      try {
        const { pixels } = frame;
        const match = await findShop(pixels, template, lastAnchor);
        if (match.score < MATCH_THRESHOLD) {
          const long = Date.now() - lastMatchAt > NO_MATCH_ALERT_MS;
          ui.setProblem({ kind: long ? 'no-match' : 'no-shop' });
          if (seenShop) ui.addLog('Shop closed');
          seenShop = false;
          openVisit = null;
          showOverlay(null);
          wait = GLANCE_MS;
        } else {
          lastMatchAt = Date.now();
          lastAnchor = match.anchor;
          seenShop = true;
          ui.setProblem(null);
          const shopRegion = clipRegion(match.region, pixels.width, pixels.height);
          if (!shopRegion) throw new Error('The shop is outside the captured window.');
          const shop = cropPixels(pixels, shopRegion);
          // Exactly the same pixels as last time: nothing new to read.
          if (!previousShop || !samePixels(shop, previousShop)) {
            previousShop = shop;
            // OCR gets the shop and room for a tooltip; positions become relative to it.
            const readRegion = clipRegion(
              {
                ...shopRegion,
                width: shopRegion.width + TOOLTIP_MARGIN,
                height: shopRegion.height + TOOLTIP_MARGIN,
              },
              pixels.width,
              pixels.height,
            )!;
            const readImage = toRgbaImage(cropPixels(pixels, readRegion));
            const origin = {
              x: match.layoutOrigin.x - readRegion.x,
              y: match.layoutOrigin.y - readRegion.y,
            };
            const newReading = await window.shellApi.readShop(readImage, origin);
            slotMemory = rememberRows(slotMemory, newReading);
            ui.setReading({ ...newReading, coveredRows: coveredRows(newReading, slotMemory) });
            if (keepCaptures) {
              // Test data is extra: a failed write mustn't stop the scan.
              window.shellApi
                .keepCapture({
                  sessionId,
                  capturedAt: frame.capturedAt,
                  shopImage: readImage,
                  layoutOrigin: origin,
                  reading: newReading,
                })
                .catch((err) => ui.addLog(`Capture not kept: ${errorText(err)}`, 'warn'));
            }
            if (newReading.rows.length > 0) {
              // Duplicates within a shop visit are skipped in the main process.
              const { map, channel } = watcher.current();
              const saved = await window.shellApi.saveShop({
                sessionId,
                capturedAt: frame.capturedAt,
                shopTitle: newReading.title,
                sellerName: newReading.seller,
                openVisitId: openVisit,
                imageHash: await hashPixels(shop),
                rows: newReading.rows,
                tooltip: newReading.tooltip,
                mapId: map?.mapId ?? null,
                mapNameRaw: map?.rawName ?? null,
                channel,
              });
              openVisit = saved.visitId;
              if (saved.visitId !== currentVisit) {
                currentVisit = saved.visitId;
                hovered = {};
                contexts = {};
                watches = {};
                watchAskedFor = new Map();
                announced = new Set();
                ui.addLog(
                  `${saved.newVisit ? 'New shop' : 'Back at'}: ${newReading.title || 'untitled shop'}`,
                );
              }
              ui.recordSave(saved, newReading);

              // A tooltip named the hidden row's listing.
              const hoveredRow = saved.hovered
                ? slotMemory.rows.get(saved.hovered.slot)
                : undefined;
              if (
                saved.hovered &&
                hoveredRow &&
                hovered[listingKey(hoveredRow)]?.title !== saved.hovered.title
              ) {
                hovered = {
                  ...hovered,
                  [listingKey(hoveredRow)]: {
                    title: saved.hovered.title,
                    itemId: saved.hovered.itemId,
                  },
                };
                ui.addLog(`Row ${saved.hovered.slot + 1} is ${saved.hovered.title}`);
              }

              // Look up each name once per scan: its full name, or the misread corrected.
              const fresh = [...new Set(newReading.rows.map((row) => row.name))].filter(
                (name) => !asked.has(name),
              );
              for (const name of fresh) asked.add(name);
              if (fresh.length > 0) {
                for (const found of await window.shellApi.resolveNames(fresh))
                  matched[found.nameRaw] = found;
              }

              // What each for-sale row's price is compared with, asked once per item per shop.
              const names: Names = {
                matched: { ...matched },
                asked: new Set(asked),
                hovered,
                contexts,
                watches,
              };
              const wanted = new Map<string, ItemRef>();
              for (const row of newReading.rows) {
                if (row.price === null || row.soldOut) continue;
                const item = rowItem(row, names);
                if (!(itemKey(item) in contexts)) wanted.set(itemKey(item), item);
              }
              if (wanted.size > 0) {
                try {
                  const found = await window.shellApi.getPriceContext(
                    [...wanted.values()].slice(0, 50),
                    currentVisit,
                  );
                  contexts = { ...contexts };
                  for (const context of found) contexts[itemKey(context)] = context;
                } catch (err) {
                  // Without it the rows just show no verdict; the scan goes on.
                  ui.addLog(`Couldn't compare prices: ${errorText(err)}`, 'warn');
                }
              }

              // Which rows are watched items. Asked for rows not asked yet, or whose item
              // changed since (a tooltip settled a cut-off name).
              const toAsk: { key: string; asked: string; input: WatchMatchInput; row: ShopRow }[] =
                [];
              for (const row of newReading.rows) {
                const key = listingKey(row);
                const item = rowItem(row, names);
                if (watchAskedFor.get(key) === itemKey(item)) continue;
                toAsk.push({ key, asked: itemKey(item), input: { row, item }, row });
              }
              if (toAsk.length > 0) {
                try {
                  const found = await window.shellApi.matchWatches(
                    toAsk.slice(0, 50).map((ask) => ask.input),
                  );
                  watches = { ...watches };
                  found.forEach((match, i) => {
                    const { key, asked, row } = toAsk[i];
                    watchAskedFor.set(key, asked);
                    watches[key] = match;
                    // Once per listing per visit, and again only when it says something new.
                    const said = `${key}|${match.kind}`;
                    if (match.kind === 'none' || announced.has(said)) return;
                    announced.add(said);
                    announceWatch(
                      match,
                      row,
                      newReading,
                      formatPlace(map?.name ?? null, channel),
                      ui,
                    );
                  });
                } catch (err) {
                  ui.addLog(`Couldn't check the watchlist: ${errorText(err)}`, 'warn');
                }
              }
              ui.setNames({ ...names, contexts, watches });
            }
            // Mark this reading's rows on the game (an empty shop clears the marks).
            if (sourceId) {
              showOverlay({
                sourceId,
                captureWidth: pixels.width,
                captureHeight: pixels.height,
                layoutOrigin: match.layoutOrigin,
                rows: overlayRows(newReading, { matched, asked, hovered, contexts, watches }),
              });
            }
          }
        }
        await lookAround(pixels, seenShop);
      } catch (err) {
        // One bad capture shouldn't end the scan: say so and try the next one.
        ui.setProblem({ kind: 'error', message: errorText(err) });
        ui.addLog(`Not saved: ${errorText(err)}`, 'error');
        wait = ERROR_WAIT_MS;
      }
      if (wait > 0) await sleep(wait, stop);
      else await Promise.race([stream.nextFrame(), sleep(FRAME_WAIT_MS, stop)]);
    }
  } catch (err) {
    // Only starting the session gets here: without one there is nothing to save to.
    ui.setProblem({ kind: 'error', message: `Can't start a session: ${errorText(err)}` });
  } finally {
    // Runs however the loop ended, so the session never stays open behind a stopped scan.
    (stream as CaptureStream | null)?.close();
    showOverlay(null);
    if (started) await window.shellApi.endSession(started.id).catch(() => {}); // main ends it on close too
    ui.setPhase((p) => (p === 'ending' ? p : 'stopped'));
  }
}

// The scan panel: its own window beside the game (opened by Scan in the main window).
// It starts scanning as soon as it opens and ends the scan's session when you press End.
export function ScanPanel() {
  const [phase, setPhase] = useState<Phase>('starting');
  const [session, setSession] = useState<ScanSession | null>(null);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [reading, setReading] = useState<ShownReading | null>(null);
  const [visit, setVisit] = useState<Visit | null>(null);
  const [totals, setTotals] = useState({ shops: 0, rows: 0 });
  const [log, setLog] = useState<LogEntry[]>([]);
  const [now, setNow] = useState(() => new Date());
  const [place, setPlace] = useState<Place>(NO_PLACE);
  const [names, setNames] = useState<Names>({
    matched: {},
    asked: new Set(),
    hovered: {},
    contexts: {},
    watches: {},
  });

  // The loop is one long-running async function; it reads refs because it only ever
  // sees the state from the render it started in. Aborting `stopRef` stops it.
  const stopRef = useRef(new AbortController());
  const loopRef = useRef<Promise<void> | null>(null);
  const logId = useRef(0);

  const addLog = (text: string, tone?: LogEntry['tone']) =>
    setLog((entries) =>
      [{ id: ++logId.current, at: new Date(), text, tone }, ...entries].slice(0, LOG_LENGTH),
    );

  useEffect(() => {
    document.title = 'Scanning · MapleStory Price Tracker';
  }, []);

  const openInLookup = (item: ItemRef) =>
    window.shellApi
      .openInLookup(item)
      .catch((err) => addLog(`Couldn't open ${item.name}: ${errorText(err)}`, 'error'));

  // The elapsed time in the header.
  useEffect(() => {
    if (phase !== 'scanning') return;
    const timer = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(timer);
  }, [phase]);

  const recordSave = (saved: SavedShop, newReading: ShopReading) => {
    setVisit((v) => ({
      id: saved.visitId,
      title: newReading.title,
      seller: newReading.seller,
      newRows: (v?.id === saved.visitId ? v.newRows : 0) + saved.savedRows,
    }));
    setTotals((t) => ({
      shops: t.shops + (saved.newVisit ? 1 : 0),
      rows: t.rows + saved.savedRows,
    }));
  };

  // Start on open. The timeout matters in development: StrictMode mounts, unmounts and
  // mounts again right away, and only the second mount's timer survives to start a scan.
  useEffect(() => {
    const stop = new AbortController();
    stopRef.current = stop;
    const timer = setTimeout(() => {
      loopRef.current = runScan(stop.signal, {
        setProblem,
        setReading,
        setSession,
        setNow,
        setPhase,
        addLog,
        recordSave,
        setNames,
        setPlace,
      });
    }, 0);
    return () => {
      clearTimeout(timer);
      stop.abort();
    };
  }, []);

  // Stops after the current capture, then closes the panel; `next` is what the main window shows.
  const close = async (next: MainView) => {
    setPhase('ending');
    stopRef.current.abort();
    await loopRef.current;
    await window.shellApi.closeScanPanel(next);
  };

  // The save count belongs to the shop on screen only if that shop was saved (an empty
  // or fully covered shop has nothing to save). Matched by seller, like the main process
  // does: the title can read differently from one capture to the next.
  const visitOfReading = visit && reading && visit.seller === reading.seller ? visit : null;
  const stale = problem !== null && STALE.includes(problem.kind);
  const live = phase === 'scanning' && !stale;
  const settling =
    session !== null &&
    now.getTime() - Math.max(session.startedAt.getTime(), place.fadedFrom?.at ?? 0) < SETTLE_MS;
  // With the game paused or gone, that's what needs you, and nothing can be read anyway.
  const gameAway = problem?.kind === 'frozen' || problem?.kind === 'window-lost';
  const missing = phase === 'scanning' && !settling && !gameAway ? placeWarning(place) : null;
  const shownRows = reading ? reading.rows.length + reading.coveredSlots.length : 0;
  const status =
    phase === 'starting'
      ? problem?.kind === 'window-lost'
        ? 'Waiting for the game'
        : 'Starting…'
      : phase === 'ending'
        ? 'Ending…'
        : phase === 'stopped'
          ? 'Stopped'
          : problem?.kind === 'frozen'
            ? 'Paused'
            : problem?.kind === 'window-lost'
              ? 'Waiting for the game'
              : problem?.kind === 'no-shop' || problem?.kind === 'no-match'
                ? 'Waiting for a shop'
                : 'Scanning';

  return (
    <div className="scan-panel">
      <header className="scan-head">
        <span className={live ? 'live-dot' : 'live-dot idle'} aria-hidden="true" />
        {/* Takes the free width, so a longer status never moves the timer or End. */}
        <strong className="scan-status">{status}</strong>
        {session ? <span className="num muted-text">{elapsed(session.startedAt, now)}</span> : null}
        <button className="end" onClick={() => close('scan-ended')} disabled={phase === 'ending'}>
          <StopIcon size={14} /> End
        </button>
      </header>
      {/* One fixed-height block, so the shop below never moves: the place and the counts, or,
          while a shop would be saved without its place, a warning band in their space. */}
      <div className="scan-where">
        {missing ? (
          <PlaceWarning
            missing={missing}
            known={formatPlace(place.map?.name ?? null, place.channel)}
          />
        ) : (
          <>
            <PlaceLine place={place} settling={settling} scanning={phase === 'scanning'} />
            <p className="scan-totals num">
              {totals.shops} {totals.shops === 1 ? 'shop' : 'shops'} · {totals.rows}{' '}
              {totals.rows === 1 ? 'row' : 'rows'} saved
            </p>
          </>
        )}
      </div>

      {reading ? (
        <section
          className={stale ? 'scan-shop stale' : 'scan-shop'}
          aria-label={stale ? 'Last shop' : 'Current shop'}
        >
          <div className="shop-head">
            <h1 className="shop-title">{reading.title || 'Untitled shop'}</h1>
            <p className="shop-meta">
              <span>by {reading.seller || 'unknown seller'}</span>
              <span className="num">
                {stale
                  ? 'no longer open'
                  : `${shownRows} ${shownRows === 1 ? 'row' : 'rows'}` +
                    (visitOfReading ? ` · ${visitOfReading.newRows} new` : '')}
              </span>
            </p>
          </div>
          <ShopRows reading={reading} names={names} onOpen={openInLookup} />
        </section>
      ) : phase === 'scanning' && (!problem || problem.kind === 'no-shop') ? (
        <p className="scan-empty muted-text">Open a player shop and scroll through it.</p>
      ) : null}

      {/* Notes sit at the foot, under the shop, so one coming or going never moves the rows.
          "No shop open" has none: the header already says "Waiting for a shop". */}
      <footer className="scan-foot">
        {problem && problem.kind !== 'no-shop' ? (
          <ProblemNote problem={problem} onClose={close} />
        ) : null}
        <ol className="scan-log" aria-label="Recent events" aria-live="polite">
          {log.map((entry) => (
            <li key={entry.id} className={entry.tone}>
              <time className="num">{clock(entry.at)}</time> {entry.text}
            </li>
          ))}
        </ol>
      </footer>
    </div>
  );
}

// Where you are, as a shop opened now would be saved. Right after a fade that isn't known
// yet, so the last place stays up, out of live colour, until a reading settles it.
function PlaceLine({
  place,
  settling,
  scanning,
}: {
  place: Place;
  settling: boolean;
  scanning: boolean;
}) {
  const before = settling ? place.fadedFrom : null;
  const { map, channel } = before ?? place;
  const known = scanning ? formatPlace(map?.name ?? null, channel) : null;
  if (!known) return <p className="scan-place num settling">Map and channel not read yet</p>;
  return <p className={before ? 'scan-place num settling' : 'scan-place num'}>{known}</p>;
}

// At the top, where the eye lands from the game: a shop saved now won't say where it was.
// Two lines that each end in an ellipsis on the narrowest panel, the whole text in the title.
// The fix comes before the known half, so the ellipsis cuts the map name, not what to do.
function PlaceWarning({
  missing,
  known,
}: {
  missing: { problem: string; fix: string };
  known: string | null;
}) {
  const fix = known ? `${missing.fix} · ${known}` : missing.fix;
  return (
    <div className="place-warning" role="status" title={`${missing.problem}. ${fix}`}>
      <WarningIcon size={18} />
      <p>
        <strong>{missing.problem}</strong>
        <span>{fix}</span>
      </p>
    </div>
  );
}

function ProblemNote({
  problem,
  onClose,
}: {
  problem: Problem;
  onClose: (next: MainView) => void;
}) {
  switch (problem.kind) {
    case 'no-shop':
      return null; // the header's "Waiting for a shop" says it
    case 'no-match':
      return (
        <div className="scan-note warn">
          <WarningIcon size={18} />
          <p>
            <strong>No shop found for 2 minutes.</strong> Open a shop, or{' '}
            <button className="link" onClick={() => onClose('setup-calibrate')}>
              recalibrate
            </button>
            .
          </p>
        </div>
      );
    case 'frozen':
      return (
        <div className="scan-note warn">
          <WarningIcon size={18} />
          <p>
            <strong>Paused: the game isn't updating.</strong> Was it minimised? Scanning goes on
            when it's back.
          </p>
        </div>
      );
    case 'window-lost':
      return (
        <div className="scan-note warn">
          <WarningIcon size={18} />
          <p>
            <strong>Can't find the MapleStory window.</strong> Still looking; if it was renamed or
            closed,{' '}
            <button className="link" onClick={() => onClose('setup-window')}>
              pick the window again
            </button>
            .
          </p>
        </div>
      );
    case 'not-calibrated':
      return (
        <div className="scan-note warn">
          <WarningIcon size={18} />
          <p>
            <strong>Not calibrated yet.</strong> The tracker needs to see one shop first.{' '}
            <button className="link" onClick={() => onClose('setup-calibrate')}>
              Calibrate
            </button>
          </p>
        </div>
      );
    case 'error':
      return (
        <div className="scan-note error-note">
          <WarningIcon size={18} />
          <p>
            <strong>Something went wrong.</strong> {problem.message}
          </p>
        </div>
      );
  }
}

// A row, read now or remembered from before a tooltip covered it, or a covered row nothing
// is known about.
type Line = { slot: number; row: ShopRow; covered: boolean } | { slot: number; row: null };

// The visible rows in shop order, covered ones included, one line per row like the game, so
// a tooltip moving over the shop never changes how many lines there are.
function shopLines(reading: ShownReading): Line[] {
  const known = new Set(reading.coveredRows.map((row) => row.slot));
  const lines: Line[] = [
    ...reading.rows.map((row) => ({ slot: row.slot, row, covered: false })),
    ...reading.coveredRows.map((row) => ({ slot: row.slot, row, covered: true })),
    ...reading.coveredSlots.filter((slot) => !known.has(slot)).map((slot) => ({ slot, row: null })),
  ];
  return lines.sort((a, b) => a.slot - b.slot);
}

type ShopRowsProps = {
  reading: ShownReading;
  names: Names;
  onOpen: (item: ItemRef) => void;
};

function ShopRows({ reading, names, onOpen }: ShopRowsProps) {
  const lines = shopLines(reading);
  if (lines.length === 0) return <p className="scan-empty muted-text">This shop is empty.</p>;

  return (
    <ol className="scan-rows">
      {lines.map((line) => {
        if (line.row)
          return (
            <RowLine
              key={line.slot}
              row={line.row}
              covered={line.covered}
              names={names}
              onOpen={onOpen}
            />
          );
        return (
          <li key={line.slot} className="scan-row covered">
            <ItemIcon itemId={null} />
            <span className="row-name">
              <span className="name-text">Row {line.slot + 1} is under the tooltip</span>
            </span>
            <span className="row-figure">
              <span className="row-slot">
                <CoveredIcon size={16} />
              </span>
            </span>
            <span className="row-details">
              <span>Move the mouse away to read it.</span>
            </span>
          </li>
        );
      })}
    </ol>
  );
}

// Cheap or pricey: an arrow after the price, down or up, drawn like the other line icons.
// Typical gets nothing, so the panel stays quiet and the arrows stand out.
function VerdictArrow({ row, names }: { row: ShopRow; names: Names }) {
  if (row.price === null || row.soldOut) return null;
  const context = names.contexts[itemKey(rowItem(row, names))];
  if (!context) return null;
  const each = row.price / (row.bundle ?? 1);
  const found = verdict(each, context);
  if (found === null || found === 'typical') return null;
  const usual = typicalPrice(context.unitPrices)!;
  const percent = Math.round(Math.abs(each / usual - 1) * 100);
  const what = found === 'cheap' ? `Cheap: ${percent}% below` : `Pricey: ${percent}% above`;
  const tip = `${what} the usual ${formatMesos(roundMesos(usual))}${row.bundle && row.bundle > 1 ? ' each' : ''} (${context.asking.count} listings this week)`;
  return <VerdictMark verdict={found} label={tip} />;
}

// The name to show, and where it came from when it isn't exactly what OCR read.
function shownName(row: ShopRow, names: Names): { name: string; note: string | null } {
  const tooltip = names.hovered[listingKey(row)]?.title;
  if (tooltip) return { name: tooltip, note: row.truncated ? 'Full name from the tooltip' : null };
  // A disputed row shows as unsure instead (rowIsUnsure: it has no item).
  if (row.byIcon?.kind === 'icon') {
    const note = row.truncated ? 'Full name from its icon' : `OCR read “${row.name}”`;
    return { name: row.byIcon.name, note };
  }
  if (row.byIcon?.kind === 'disputed') return { name: row.name, note: null };
  const match = names.matched[row.name];
  if (!match || match.itemName === row.name) return { name: row.name, note: null };
  // A cut-off name completed from the item list needs no note: only one item fits it.
  return { name: match.itemName, note: match.method === 'fuzzy' ? `OCR read “${row.name}”` : null };
}

type RowLineProps = {
  row: ShopRow;
  covered: boolean; // under a tooltip: this is the row's last reading
  names: Names;
  onOpen: (item: ItemRef) => void;
};

function RowLine({ row, covered, names, onOpen }: RowLineProps) {
  const { name, note } = shownName(row, names);
  const item = rowItem(row, names);
  const unsure = rowIsUnsure(row, names);
  const stack = row.bundle !== null && row.bundle > 1;
  const watch = names.watches[listingKey(row)];
  const classes = [
    'scan-row',
    unsure ? 'unsure' : '',
    covered ? 'held' : '',
    row.soldOut ? 'sold' : '',
    watch?.kind === 'below' ? 'at-target' : '',
    stack && row.price !== null ? 'has-each' : '',
  ]
    .filter(Boolean)
    .join(' ');
  const doubt = unsure ? unsureReason(row) : null;
  const bell = bellLabel(watch);
  const target =
    watch?.kind === 'below' ? `At your target (${formatMesos(watch.watch.targetPrice!)})` : null;
  const maybe = watch?.kind === 'maybe' ? 'Maybe watched: hover it to check' : null;
  const details = [target, doubt, maybe, row.soldOut ? 'sold' : null, note].filter(Boolean);
  return (
    <li className={classes}>
      <ItemIcon itemId={item.itemId} />
      {/* The name is the way to Lookup: no button column, so long names keep the width. */}
      <span className="row-name">
        {item.name ? (
          <button
            className="row-name-link"
            title={`${name}: look up in the main window`}
            aria-label={`Look up ${name}${bell ? `, ${bell}` : ''}`}
            onClick={() => onOpen(item)}
          >
            <span className="name-text">
              <NameWithBell name={name} match={watch} />
            </span>
          </button>
        ) : (
          <span className="name-text">
            <NameWithBell name="Unnamed item" match={watch} />
          </span>
        )}
      </span>
      <span className="row-figure">
        {row.price === null ? (
          <span className="muted-text">no price</span>
        ) : (
          <>
            {row.soldOut ? <SoldCoin /> : <MesoGlyph mesos={row.price} size={16} />}
            <span className="price num">{formatMesos(row.price)}</span>
            <span className="sr-only"> mesos{row.soldOut ? ', sold' : ''}</span>
          </>
        )}
        {/* One fixed slot after every price, so the prices line up whatever follows them. */}
        <span className="row-slot">
          {covered ? (
            <span title="Under the tooltip: shown from an earlier reading">
              <CoveredIcon size={16} />
              <span className="sr-only">Under the tooltip: shown from an earlier reading</span>
            </span>
          ) : (
            <VerdictArrow row={row} names={names} />
          )}
        </span>
        <span className="sr-only">, OCR confidence {Math.round(row.confidence)}</span>
      </span>
      {/* The second line says only what needs saying; a plain good reading has none. It is
          one line, cut off if it runs long, so the tooltip holds all of it. */}
      <span className="row-details" title={details.join(' · ') || undefined}>
        {target ? <span className="row-say">{target}</span> : null}
        {doubt ? (
          <span className="row-doubt">
            <WarningIcon size={14} />
            {doubt}
          </span>
        ) : null}
        {maybe ? <span>{maybe}</span> : null}
        {row.soldOut ? <span className="sold-tag">sold</span> : null}
        {note ? <span>{note}</span> : null}
      </span>
      {stack && row.price !== null ? (
        <span className="row-each num">
          {row.bundle} × {formatMesosShort(roundMesos(row.price / row.bundle!))}
        </span>
      ) : null}
    </li>
  );
}

// Why a row is unsure, in the words the second line uses.
function unsureReason(row: ShopRow): string {
  if (row.price === null) return `Couldn't read the price “${row.rawPrice}”`;
  if (row.priceConfidence < LOW_CONFIDENCE)
    return `Price unsure · ${Math.round(row.priceConfidence)}`;
  if (row.byIcon?.kind === 'disputed') return 'Icon is another item: hover it in the game';
  return row.truncated ? 'Name cut off: hover it in the game' : 'Item not recognised';
}

// After a watched item's name: a bell, like Lookup's list. Filled in latte for a watched
// item, in ink when it's at or below the target, an outline when the cut-off name only
// might be one.
function bellLabel(match: WatchMatch | undefined): string | null {
  if (!match || match.kind === 'none') return null;
  return { maybe: 'Maybe watched', seen: 'Watched', below: 'At your target' }[match.kind];
}

// The name with the bell glued to its last word, so a wrapped name never leaves the bell
// behind on a line of its own.
function NameWithBell({ name, match }: { name: string; match: WatchMatch | undefined }) {
  if (!bellLabel(match)) return <>{name}</>;
  const cut = name.lastIndexOf(' ') + 1;
  return (
    <>
      {name.slice(0, cut)}
      <span className="name-tail">
        {name.slice(cut)}
        <WatchBell match={match} />
      </span>
    </>
  );
}

function WatchBell({ match }: { match: WatchMatch | undefined }) {
  const label = bellLabel(match);
  if (!label) return null;
  return (
    <span className={`row-bell ${match!.kind}`} title={label}>
      <BellIcon size={14} filled={match!.kind !== 'maybe'} />
      <span className="sr-only">{label}</span>
    </span>
  );
}
