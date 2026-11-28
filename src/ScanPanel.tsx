import {
  useEffect,
  useRef,
  useState,
  type Dispatch,
  type ReactNode,
  type SetStateAction,
} from 'react';
import type {
  LookKind,
  FrameMoment,
  FrameReadings,
  OverlayMarkKind,
  OverlayScene,
  CaptureSource,
  ItemRef,
  MainView,
  MinimapSize,
  Point,
  Region,
  SavedShop,
  ScannedShop,
  ScanSession,
  SettledRow,
  ShopMatch,
  ShopRow,
  WatchedItem,
  WatchMatch,
} from '../shared/types';
import type { CaptureStream, PixelFrame } from './capture';
import type { Game } from './game';
import { formatMesos, formatMesosShort, formatPlace, roundMesos } from './format';
import { AttachIcon, BellIcon, CoveredIcon, StopIcon, WarningIcon } from './icons';
import { clipRegion, cropPixels, hashPixels, samePixels, toRgbaImage } from './image';
import { ItemIcon } from './ItemIcon';
import { NO_PLACE, placeWarning, type Place } from './location';
import { MesoGlyph } from './MesoGlyph';
import { isOwnShop } from './own-shop';
import { isUnsure, LOW_CONFIDENCE } from './ocr-confidence';
import { createFrameKeeper } from './frame-keeper';
import { isFade, type ChannelList } from './place-reading';
import { createGridReader } from './grid-reader';
import { createGridWatcher, windowChanges, type OpenWindows } from './grid-watcher';
import { afterPaint, startLook, type LookTimer } from './scan-timing';
import {
  findWindow,
  loadCollectFrames,
  loadMeasureSpeed,
  loadTemplate,
  loadWindowName,
} from './scan-settings';
import { hoverLine, type HoverState } from './hover-line';
import { SellingView } from './SellingView';
import { BusyBar, SkeletonShop } from './Skeleton';
import { SoldCoin } from './SoldCoin';
import { pricedBundle } from './stack';
import { findShop, findShopNear, MATCH_THRESHOLD, shopArea } from './template-match';
import { belowNpcPrice, typicalPrice, verdict } from './verdict';
import { VerdictMark } from './VerdictMark';
import { playWatchSound } from './watch-sound';

// Not finding a shop for this long usually means the calibration no longer fits.
const NO_MATCH_ALERT_MS = 2 * 60 * 1000;
// The game animates all the time; no new frame for this long means it's minimised.
const FROZEN_MS = 10_000;
// How often to look for the game window again after losing it.
const WINDOW_RETRY_MS = 3000;
// With no shop open, how often to search the whole window, the slowest step there is (about
// 165 ms). In between, every look checks only where the last shop was, which takes a millisecond
// or two: shops open in the same spot, so that's how most are found (13 of 14, 2026-11-10).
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
// Looks a second while another window is in front: nothing in the game changes much while
// you're elsewhere, so the scan needn't spend the work.
const AWAY_FPS = 1;
// What OCR gets is the shop plus this much to its right and below: a hovered row's
// tooltip can open past the shop window's edge.
const TOOLTIP_MARGIN = 100;
// While a shop is open, how often a look still grabs the whole window: the place and the open
// windows are looked at this often (place-watcher.ts, grid-watcher.ts). The other looks grab only
// the shop's part, a fraction of the 8 MB a whole frame is to send here (a grab took 38 ms,
// 22 of them sending, 2026-11-11).
const WHOLE_FRAME_MS = 500;
// Areas that failed in a row before the scan stops asking for them: a capture helper built before
// areas existed fails every time.
const AREA_GIVE_UP = 3;
// After a fade, how long until a frame of where it led is kept for test data: the game fades
// back in, and the minimap draws its name a moment later.
const FADE_SETTLE_MS = 2000;
const LOG_LENGTH = 4;
// How long a row's mark lasts: a bell swinging or a saved row's wash (App.css, bell-ring and
// row-fresh), plus a margin.
const PULSE_MS = 1000;
// A shop just opened that takes longer than this to read gets the busy bar and a placeholder
// in its place; a quicker read just shows up, with nothing flashing first.
const BUSY_SHOW_MS = 300;

// Rows marked for a moment, by slot, and a count that keys the mark, so a second one in the
// same slot plays again. Cleared once it's over: rows are keyed by slot, so a listing that
// scrolls into the slot later would play it too.
type Pulse = { slots: number[]; n: number } | null;

function pulseKey(pulse: Pulse, slot: number): number | null {
  return pulse?.slots.includes(slot) ? pulse.n : null;
}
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

// The rows come settled from the main process (electron/shop-visit.ts): their item, the name to
// show, what their price is compared with and whether they're watched. The panel draws them.

function rowIsUnsure({ row, itemUnknown }: SettledRow): boolean {
  return isUnsure(row, itemUnknown);
}

// What the overlay marks on each read row (docs/overlay-plan.md): only what needs a look.
// An unsure reading, a price below what an NPC pays (else a cheap one), a watched item (at or
// below its target, or not). Rows read fine get nothing; covered rows aren't in `shop.rows`, so
// they get nothing either.
function overlayRows(shop: ScannedShop): OverlayScene['rows'] {
  return shop.rows.flatMap((settled) => {
    const { row, item, context, watch } = settled;
    const marks: OverlayMarkKind[] = [];
    if (rowIsUnsure(settled)) marks.push('unsure');
    else if (context && row.price !== null && !row.soldOut) {
      const each = row.price / pricedBundle(row.bundle, item.itemId);
      if (belowNpcPrice(each, context)) marks.push('npc');
      else if (verdict(each, context) === 'cheap') marks.push('cheap');
    }
    if (watch.kind === 'below') marks.push('target');
    else if (watch.kind === 'seen') marks.push('watched');
    return marks.length > 0 ? [{ slot: row.slot, marks }] : [];
  });
}

// The overlay is extra: a failed message mustn't stop the scan.
function showOverlay(scene: OverlayScene | null) {
  window.shellApi.showOverlay(scene).catch(() => {});
}

type LogEntry = { id: number; at: Date; text: string; tone?: 'warn' | 'error' };

// A price each, as the log says it: "899", or "5,000 each" for a stack (a star stack is one).
function priceEach(unitPrice: number | null, row: ShopRow, itemId: number): string {
  if (unitPrice === null) return 'price not read';
  const price = formatMesos(roundMesos(unitPrice));
  return pricedBundle(row.bundle, itemId) > 1 ? `${price} each` : price;
}

// Tells you about a watched listing: a log line, and for one at or below its target a
// Windows notification and the alert sound too, so it's noticed while the game covers the
// panel. The notification itself is silent: the sound is the one chosen in Settings.
function announceWatch(
  match: WatchMatch,
  row: ShopRow,
  reading: { title: string; seller: string },
  where: string | null,
  ui: ScanUi,
) {
  const shop = reading.seller ? `${reading.seller}'s shop` : 'this shop';
  if (match.kind === 'maybe') {
    ui.addLog(`Maybe watched: ${row.name} (hover it to check)`);
  } else if (match.kind === 'seen') {
    ui.addLog(
      `Watched: ${match.watch.name}, ${priceEach(match.unitPrice, row, match.watch.itemId)} at ${shop}`,
    );
  } else if (match.kind === 'below') {
    const price = priceEach(match.unitPrice, row, match.watch.itemId);
    const target = formatMesos(match.watch.targetPrice!);
    ui.addLog(`At your target: ${match.watch.name}, ${price} at ${shop}`);
    playWatchSound();
    try {
      new Notification(`${match.watch.name} at ${price}`, {
        body: `Your target is ${target}.
${[reading.seller, where ?? reading.title].filter(Boolean).join(' Â· ')}`,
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
  setReading: (shop: ScannedShop) => void;
  // A shop just opened is being read, for longer than BUSY_SHOW_MS so far.
  setReadingShop: (on: boolean) => void;
  setSession: (session: ScanSession) => void;
  setNow: (now: Date) => void;
  setPhase: Dispatch<SetStateAction<Phase>>;
  addLog: (text: string, tone?: LogEntry['tone']) => void;
  recordSave: (saved: SavedShop, shop: ScannedShop) => void;
  setPlace: (place: Place) => void;
  ringBells: (slots: number[]) => void; // rows that just reached their target, by slot
  markSaved: (slots: number[]) => void; // rows this look saved, by slot
  setSelling: (on: boolean) => void; // your own shop is open (docs/selling-plan.md)
  setHover: (hover: HoverState) => void; // a slot's tooltip, in your inventory or storage
  setMinimapSize: (size: MinimapSize | null) => void; // as last seen; null when it isn't
  // Whether a shop is open, yours or another's, after each look for one: outside the market the
  // game panel shows the scan only while one is.
  onShop: (open: boolean) => void;
};

// How long no shop has been found before the game panel is told it closed. A look can miss an
// open shop (the cursor over its buttons), and each swap of the panel's view starts it afresh.
const SHOP_GONE_MS = 2000;

// One scan, from finding the game window to ending the session. It lives outside the
// component: it runs for minutes or hours and only reports to the screen through `ui`.
// `game`: what the game panel keeps across its views (src/game.ts): the capture, the map and
// channel, and this scan's session.
async function runScan(stop: AbortSignal, ui: ScanUi, game: Game) {
  const template = loadTemplate();
  const windowName = loadWindowName();
  // Test data (Settings â†’ Collect test frames), for this whole scan.
  const keeper = loadCollectFrames() ? createFrameKeeper() : null;
  // How long each look takes (Settings â†’ Measure scan speed), for this whole scan.
  const measure = loadMeasureSpeed();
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
  // The shop's window has stayed open since the last look was sent: what OCR reads in it
  // can vary (a sprite over the seller's name), but the shop can't change without closing.
  let stillOpen = false;
  let seenShop = false;
  let selling = false; // your own shop is open

  // The game window's capture source, for the overlay to find the window on screen.
  let sourceId: string | null = null;

  // Main says when the game comes to the front or leaves it, and again for each new capture
  // (after setScanGame below). Until it has, full speed.
  let gameInFront = true;
  const stopFrontWatch = window.shellApi.onGameInFront((inFront) => {
    gameInFront = inFront;
    stream?.setMaxFrameRate(gameInFront ? null : AWAY_FPS).catch(() => {}); // closed meanwhile
  });

  // What the scan read, for a kept frame's JSON (Settings â†’ Collect test frames).
  // `as`, not a type annotation: TypeScript would take it as always null inside the loop.
  let shopRead = null as FrameReadings['shop']; // the open shop as last read; null once it closes
  let channelList: ChannelList | null = null; // as the last look read it
  let lastTooltip: string | null = null; // the shop tooltip's title as last read
  let keptMap: string | null = null; // the map last named, as read
  // Each grid as last read, by its id. Its moment waits for that read: a frame kept as a window
  // opens would come without what's in its slots.
  const gridsRead = new Map<string, FrameReadings['grids'][number]>();
  const gridsToKeep = new Set<'inventory' | 'storage'>(); // opened or switched tab, not read yet
  let jobRead = new Set<'inventory' | 'storage'>(); // what the grid read under way has read so far
  let jobNamed: string | null = null;
  let jobScrolled = false; // the grid read under way found a grid scrolled since its last read
  let jobMissed = false; // the grid read under way couldn't tell a tooltip
  // A tooltip seen but not told, while selling: logged once until the next good read or none, and
  // its frame kept (Collect test frames) to see why.
  let lastMiss: string | null = null;
  const hoverSeen = (hover: HoverState): boolean => {
    ui.setHover(hover);
    const { text, miss } = hoverLine(hover);
    if (!miss) {
      lastMiss = null;
      return false;
    }
    if (!selling) return false;
    if (text !== lastMiss) ui.addLog(text, 'warn');
    lastMiss = text;
    return true;
  };
  const firstSlotRead = new Map<string, number>(); // each grid's first slot, as last read
  // The moments the frame being looked at shows, kept together once it has been looked at.
  let moments: FrameMoment[] = [];
  let beforeFade: { pixels: ImageData; capturedAt: Date } | null = null; // the last clear frame
  let fading = false;
  let settleAt: number | null = null; // when to keep a frame of where a fade led
  const capturedAt = new WeakMap<ImageData, Date>(); // for frames read in the background
  // What was open in each frame the grids were read from: by the time a read ends, you may have
  // switched tab or closed the window.
  const windowsIn = new WeakMap<ImageData, OpenWindows>();
  let keepFailed = false;
  const offerFrame = (
    pixels: ImageData,
    at: Date,
    seen: FrameMoment[],
    slotTooltip: string | null = null,
  ) => {
    if (!keeper || seen.length === 0 || !started) return;
    const sessionId = started.id;
    const { map, channel } = watcher.current();
    const windows = windowsIn.get(pixels) ?? grids.current();
    // Only the tabs open now: a tab read earlier is still remembered.
    const showing = [...gridsRead.values()].filter(({ kind, owner, tab }) => {
      const open = windows[kind];
      return open !== null && (owner === 'storage' || tab === open.tab);
    });
    keeper
      .offer(pixels, seen, () => ({
        sessionId,
        capturedAt: at,
        readings: {
          shop: shopRead,
          place: { map, channel },
          minimap: watcher.minimap(),
          channelList,
          windows,
          grids: showing,
          slotTooltip,
        },
      }))
      .then(
        (kept) => {
          keepFailed = false;
          if (kept.length > 0) ui.addLog(`Kept a test frame: ${kept.join(', ')}`);
        },
        (err: unknown) => {
          if (!keepFailed) ui.addLog(`Couldn't keep a test frame: ${errorText(err)}`, 'warn');
          keepFailed = true;
        },
      );
  };

  let lastShopSearch = 0;
  // The panel's one watcher: where you are is known already when the scan comes on screen.
  const watcher = game.watcher;
  ui.setPlace(watcher.current());
  keptMap = watcher.current().map?.rawName ?? null;
  let saidChannel: number | null = watcher.current().channel;
  const unsubscribe = watcher.subscribe((place) => {
    ui.setPlace(place);
    if (place.channel !== null && place.channel !== saidChannel) {
      ui.addLog(`Channel ${place.channel}`);
    }
    if (!place.fadedFrom) saidChannel = place.channel;
    if (place.map && place.map.rawName !== keptMap) {
      moments.push(place.map.mapId === null ? 'map-unknown' : 'map');
    }
    keptMap = place.map?.rawName ?? keptMap;
  });
  const grids = createGridWatcher((windows, before) => {
    for (const line of windowChanges(before, windows)) ui.addLog(line);
    for (const kind of ['inventory', 'storage'] as const) {
      const open = windows[kind];
      if (open && (!before[kind] || before[kind].tab !== open.tab)) gridsToKeep.add(kind);
    }
  });
  // Where you are and what's open are extra: failing to read them mustn't stop the scan.
  let placeFailed = false;
  let gridsFailed = false;
  const gridFailed = (err: unknown) => {
    if (!gridsFailed) ui.addLog(`Couldn't read the inventory: ${errorText(err)}`, 'warn');
    gridsFailed = true;
    jobRead = new Set(); // a read that failed partway leaves nothing to keep
    jobNamed = null;
    jobScrolled = false;
    jobMissed = false;
  };
  const gridReader = createGridReader((grid, { changed, named, slots, hover }, frame, last) => {
    gridsFailed = false;
    if (hover && hoverSeen(hover)) jobMissed = true;
    if (changed > 0) ui.addLog(`${grid.tab}: ${changed} ${changed === 1 ? 'slot' : 'slots'} read`);
    if (named) ui.addLog(`Tooltip: ${named}`);
    const { kind, owner, tab, at, firstSlot } = grid;
    if (slots.length > 0) {
      gridsRead.set(grid.id, { kind, owner, tab, at, firstSlot, slots });
      jobRead.add(kind);
    }
    jobNamed ??= named;
    const lastFirst = firstSlotRead.get(grid.id);
    if (lastFirst !== undefined && lastFirst !== firstSlot) jobScrolled = true;
    firstSlotRead.set(grid.id, firstSlot);
    if (!last) return; // storage's two grids are read one after the other: keep both
    const seen: FrameMoment[] = [...jobRead].filter((read) => gridsToKeep.delete(read));
    if (jobScrolled) seen.push('inventory-scroll');
    jobScrolled = false;
    if (jobNamed) seen.push('slot-tooltip');
    if (jobMissed) seen.push('slot-missed');
    jobMissed = false;
    offerFrame(frame, capturedAt.get(frame) ?? new Date(), seen, jobNamed);
    jobRead = new Set();
    jobNamed = null;
  }, gridFailed);
  const lookAround = async (pixels: ImageData, shopOpen: boolean) => {
    try {
      const list = await watcher.look(pixels, shopOpen);
      ui.setMinimapSize(watcher.minimap()?.size ?? null);
      // Opened, or another channel selected in it.
      if (list && (!channelList || list.selected !== channelList.selected)) {
        moments.push('channel-list');
      }
      channelList = list;
    } catch (err) {
      if (!placeFailed) ui.addLog(`Couldn't read the map: ${errorText(err)}`, 'warn');
      placeFailed = true;
    }
    try {
      // Only a frame the watcher looked at: on any other, the tab it knows may be the one you just
      // left, and that tab would be saved with this one's slots.
      if (await grids.look(pixels, shopOpen)) {
        const windows = grids.current();
        windowsIn.set(pixels, windows);
        const tooltip = gridReader.look(pixels, windows);
        // What a read in flight finds comes with its result; this says what this look saw.
        if (!windows.inventory && !windows.storage) hoverSeen({ kind: 'no-window' });
        else if (tooltip === 'none') hoverSeen({ kind: 'none' });
        else if (tooltip === 'unplaced' && hoverSeen({ kind: 'unplaced' })) {
          moments.push('slot-missed');
        }
      }
    } catch (err) {
      gridFailed(err);
    }
  };

  // The open shop's part of the window (shopArea), for the next look to grab instead of all of it.
  let area: Region | null = null;
  let wholeSize: { width: number; height: number } | null = null; // the window, as last grabbed
  let lastWholeAt = 0;
  let areaFailures = 0;

  const loseWindow = () => {
    stream?.close();
    stream = null;
    area = null;
    wholeSize = null;
    previousShop = null;
    stillOpen = false;
    beforeFade = null;
    fading = false;
    settleAt = null;
    showOverlay(null);
    ui.setProblem({ kind: 'window-lost' });
    if (!lost) ui.addLog('Lost the game window', 'warn');
    lost = true;
  };

  // A look ends with its wait for the next one: what that wait took, then the look's record.
  let previousGrab: number | null = null;
  const endLook = (look: LookTimer | null, kind: LookKind) => {
    if (!look || !started) return;
    look.step('wait');
    const sessionId = started.id;
    look
      .finish(kind)
      .then((timing) => window.shellApi.recordLookTiming(sessionId, timing))
      .catch(() => {}); // only measuring: never stops the scan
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
          if (source) stream = await game.capture.open(source.id);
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
        window.shellApi.setScanGame(source.id).catch(() => {}); // only for attaching the panel
        ui.setProblem(null);

        // One game panel is one session: it opens with the scan's first look at the game and
        // closes with the panel (Game.end, or main when the window closes). Each time the scan
        // comes on screen again it carries on in it.
        if (!started) {
          lastMatchAt = Date.now(); // a shop that made the panel swap gets time to be found
          const carried = game.scan.session;
          started = carried ?? (await window.shellApi.startSession(source.name));
          game.scan.session = started;
          ui.setSession(started);
          ui.setNow(new Date());
          ui.setPhase('scanning');
          if (!carried) ui.addLog(`Scanning ${source.name}`);
        }
      }
      const sessionId = started!.id;

      const look: LookTimer | null = measure ? startLook(previousGrab) : null;
      previousGrab = look?.startedAt ?? null;
      let frame: PixelFrame | null = null;
      // A shop's part of the window, unless the whole one is due. Never while collecting test
      // frames: those are whole frames.
      if (
        area &&
        !keeper &&
        areaFailures < AREA_GIVE_UP &&
        Date.now() - lastWholeAt < WHOLE_FRAME_MS
      ) {
        frame = await stream.grab(area).catch(() => null);
        look?.step('grab');
        areaFailures = frame ? 0 : areaFailures + 1;
        if (!frame) area = null; // the window may have changed size: the whole frame says
      }
      // The shop around where it was, in its part of the window. Not there: it moved or closed,
      // so this look takes the whole window after all, and searches it as any other look does.
      let opened: ShopMatch | null = null; // the shop found where it last was, in frame's pixels
      if (frame?.area && lastAnchor) {
        const near = { x: lastAnchor.x - frame.area.x, y: lastAnchor.y - frame.area.y };
        opened = await findShopNear(frame.pixels, template, near).catch(() => null);
        look?.step('find-near');
        if (!opened) {
          area = null;
          frame = null;
        }
      }
      if (!frame) {
        try {
          frame = await stream.grab();
        } catch {
          loseWindow();
          await sleep(WINDOW_RETRY_MS, stop);
          continue;
        }
        look?.step('grab'); // added to an area's grab, when this look grabbed both
      }
      look?.frameAge(frame.ageMs);
      const { width, height } = frame.pixels;
      look?.addMain({ grabHelper: frame.helperMs, grabKpx: Math.round((width * height) / 1000) });
      if (!frame.area) {
        lastWholeAt = Date.now();
        wholeSize = { width, height };
      }
      // Where frame's pixels are in the window: positions kept beyond this look are the window's.
      const offset: Point = frame.area ?? { x: 0, y: 0 };
      const inWindow = (point: Point): Point => ({ x: point.x + offset.x, y: point.y + offset.y });
      moments = [];
      if (keeper) capturedAt.set(frame.pixels, frame.capturedAt);

      if (Date.now() - stream.lastFrameAt() > FROZEN_MS) {
        ui.setProblem({ kind: 'frozen' });
        await sleep(NO_SHOP_WAIT_MS, stop);
        endLook(look, 'frozen');
        continue;
      }

      // A fade means you're on your way somewhere, and there's nothing to read in it.
      const faded = !frame.area && isFade(frame.pixels); // a part says nothing about the window
      look?.step('fade-check');
      if (faded) {
        // What led to it, for test data: the channel list, a portal. Readers can miss those, so
        // this doesn't depend on any of them.
        if (!fading && beforeFade)
          offerFrame(beforeFade.pixels, beforeFade.capturedAt, ['before-fade']);
        fading = true;
        beforeFade = null;
        watcher.fade();
        await sleep(GLANCE_MS, stop);
        endLook(look, 'fade');
        continue;
      }
      if (fading) settleAt = Date.now() + FADE_SETTLE_MS;
      fading = false;
      if (settleAt !== null && Date.now() >= settleAt) {
        moments.push('after-fade');
        settleAt = null;
      }
      if (keeper) beforeFade = { pixels: frame.pixels, capturedAt: frame.capturedAt };

      // No shop lately and the whole window searched under a second ago: only where the last
      // shop was. A failed look there is no problem, the whole window comes within a second.
      const glance = !seenShop && Date.now() - lastShopSearch < NO_SHOP_WAIT_MS;
      if (glance && lastAnchor) {
        opened = await findShopNear(frame.pixels, template, lastAnchor).catch(() => null);
        look?.step('find-near');
      }
      if (glance && !opened) {
        await lookAround(frame.pixels, false);
        offerFrame(frame.pixels, frame.capturedAt, moments);
        look?.step('look-around');
        await sleep(GLANCE_MS, stop);
        endLook(look, 'glance');
        continue;
      }
      if (!glance) lastShopSearch = Date.now();

      // How long to wait before the next look; 0 means "until the next frame".
      let wait = 0;
      let kind: LookKind = 'no-shop';
      try {
        const { pixels } = frame;
        const match: ShopMatch = opened ?? (await findShop(pixels, template, lastAnchor));
        look?.step('find');
        // Your own shop is never read or saved: the panel shows selling instead. Not a shop as
        // far as the rest of the loop goes, so whole frames keep coming and your inventory is
        // looked for, as with no shop open. Asked whatever the score: the anchor is the visitor's
        // buttons, and on yours it scores just around the threshold (0.908 open, 0.899 before Open
        // Store), but its best spot is still your buttons. The labels decide.
        const mine = isOwnShop(pixels, match.layoutOrigin);
        ui.onShop(
          mine || match.score >= MATCH_THRESHOLD || Date.now() - lastMatchAt < SHOP_GONE_MS,
        );
        if (selling !== mine) {
          ui.addLog(mine ? 'Your shop: selling' : 'Your shop closed');
          ui.setSelling(mine);
          selling = mine;
        }
        if (mine) {
          lastMatchAt = Date.now();
          lastAnchor = inWindow(match.anchor);
          ui.setProblem(null);
          if (seenShop) ui.addLog('Shop closed');
          seenShop = false;
          shopRead = null;
          lastTooltip = null;
          stillOpen = false;
          previousShop = null;
          area = null;
          showOverlay(null);
          kind = 'own-shop';
        } else if (match.score < MATCH_THRESHOLD) {
          const long = Date.now() - lastMatchAt > NO_MATCH_ALERT_MS;
          ui.setProblem({ kind: long ? 'no-match' : 'no-shop' });
          if (seenShop) ui.addLog('Shop closed');
          seenShop = false;
          shopRead = null;
          lastTooltip = null;
          stillOpen = false;
          area = null;
          showOverlay(null);
          wait = GLANCE_MS;
        } else {
          lastMatchAt = Date.now();
          lastAnchor = inWindow(match.anchor);
          seenShop = true;
          if (wholeSize) {
            const inWindowMatch = {
              ...match,
              anchor: lastAnchor,
              region: { ...match.region, ...inWindow(match.region) },
            };
            const { width: w, height: h } = wholeSize;
            area = await shopArea(template, inWindowMatch, TOOLTIP_MARGIN, w, h);
          }
          ui.setProblem(null);
          const shopRegion = clipRegion(match.region, pixels.width, pixels.height);
          if (!shopRegion) throw new Error('The shop is outside the captured window.');
          const shop = cropPixels(pixels, shopRegion);
          if (shopRead) {
            const region = { ...shopRegion, ...inWindow(shopRegion) };
            shopRead = { ...shopRead, layoutOrigin: inWindow(match.layoutOrigin), region };
          }
          // Exactly the same pixels as last time: nothing new to read.
          const changed = !previousShop || !samePixels(shop, previousShop);
          look?.step('compare');
          kind = changed ? 'shop-read' : 'shop-same';
          if (changed) {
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
            // One request: the main process reads the shop, saves what's new and settles each
            // row (electron/shop-visit.ts). Duplicates within a shop visit are skipped there.
            const { map, channel } = watcher.current();
            const imageHash = await hashPixels(shop);
            look?.step('prepare');
            // Only a shop you just opened: rows read while you scroll update in place.
            const slowRead = stillOpen
              ? null
              : setTimeout(() => ui.setReadingShop(true), BUSY_SHOW_MS);
            const scanned = await window.shellApi
              .scanShop(readImage, origin, {
                sessionId,
                capturedAt: frame.capturedAt,
                imageHash,
                stillOpen,
                mapId: map?.mapId ?? null,
                mapNameRaw: map?.rawName ?? null,
                channel,
              })
              .catch((err: unknown) => {
                ui.setReadingShop(false);
                throw err;
              })
              .finally(() => clearTimeout(slowRead ?? undefined));
            // With the reading it replaces, in the same render: no frame of the old shop between.
            ui.setReadingShop(false);
            look?.step('scan'); // the whole request; main's own steps are in scanned.timings
            if (scanned.timings) look?.addMain(scanned.timings);
            stillOpen = true;
            if (scanned.unchanged) {
              kind = 'shop-unchanged'; // nothing the reading depends on changed
            } else {
              ui.setReading(scanned);
              if (look) look.shownAt(afterPaint());
              shopRead = {
                layoutOrigin: inWindow(match.layoutOrigin),
                region: { ...shopRegion, ...inWindow(shopRegion) },
                title: scanned.title,
                seller: scanned.seller,
                coveredSlots: scanned.coveredSlots,
                tooltip: scanned.tooltip,
                rows: scanned.rows.map(({ row }) => ({
                  slot: row.slot,
                  name: row.name,
                  bundle: row.bundle,
                  price: row.price,
                  soldOut: row.soldOut,
                  confidence: row.confidence,
                })),
              };
              if (scanned.events.some((event) => event.kind === 'visit' && event.newVisit)) {
                moments.push('shop-new');
              }
              if (scanned.tooltip && scanned.tooltip.title !== lastTooltip)
                moments.push('shop-tooltip');
              lastTooltip = scanned.tooltip?.title ?? null;
              if (scanned.rows.some(rowIsUnsure)) moments.push('shop-unsure');
              if (scanned.saved) {
                ui.recordSave(scanned.saved, scanned);
                // A faint wash on the rows just saved, so you see the tracker caught them. Rows it
                // already had in this visit get none, however often they scroll past.
                if (scanned.saved.savedSlots.length > 0) ui.markSaved(scanned.saved.savedSlots);
              }
              // The bell swings with the alert sound: for the rows this reading announces as at
              // their target, which is once per listing per visit. Not for a row that's
              // merely shown at its target, since scrolling moves it from slot to slot.
              const ringing = scanned.events.flatMap((event) =>
                event.kind === 'watch' && event.match.kind === 'below' ? [event.row.slot] : [],
              );
              if (ringing.length > 0) ui.ringBells(ringing);
              for (const event of scanned.events) {
                if (event.kind === 'visit') {
                  ui.addLog(
                    `${event.newVisit ? 'New shop' : 'Back at'}: ${event.title || 'untitled shop'}`,
                  );
                } else if (event.kind === 'hovered') {
                  ui.addLog(`Row ${event.slot + 1} is ${event.title}`);
                } else {
                  const where = formatPlace(map?.name ?? null, channel);
                  announceWatch(event.match, event.row, scanned, where, ui);
                }
              }
              // Without these the rows just show less; the scan goes on.
              for (const warning of scanned.warnings) ui.addLog(warning, 'warn');
              if (scanned.saveError) {
                // The rows still show, as far as they're known without the database.
                ui.setProblem({ kind: 'error', message: scanned.saveError });
                ui.addLog(`Not saved: ${scanned.saveError}`, 'error');
                wait = ERROR_WAIT_MS;
              }
              // Mark this reading's rows on the game (an empty shop clears the marks).
              if (sourceId) {
                showOverlay({
                  sourceId,
                  captureWidth: wholeSize?.width ?? pixels.width,
                  captureHeight: wholeSize?.height ?? pixels.height,
                  layoutOrigin: inWindow(match.layoutOrigin),
                  rows: overlayRows(scanned),
                });
              }
              look?.step('after'); // logs, alerts, the overlay
            }
          }
        }
        // The place and the windows need the whole window; they look only every half second anyway.
        if (!frame.area) {
          await lookAround(pixels, seenShop);
          offerFrame(pixels, frame.capturedAt, moments);
        }
        look?.step('look-around');
      } catch (err) {
        // One bad capture shouldn't end the scan: say so and try the next one.
        ui.setProblem({ kind: 'error', message: errorText(err) });
        ui.addLog(`Not saved: ${errorText(err)}`, 'error');
        wait = ERROR_WAIT_MS;
        kind = 'error';
      }
      if (wait > 0) await sleep(wait, stop);
      else await Promise.race([stream.nextFrame(), sleep(FRAME_WAIT_MS, stop)]);
      endLook(look, kind);
    }
  } catch (err) {
    // Only starting the session gets here: without one there is nothing to save to.
    ui.setProblem({ kind: 'error', message: `Can't start a session: ${errorText(err)}` });
  } finally {
    // Runs however the loop ended. The session stays open for the next time the scan shows:
    // the panel ends it.
    unsubscribe();
    stopFrontWatch();
    (stream as CaptureStream | null)?.close();
    showOverlay(null);
    ui.setReadingShop(false);
    ui.setPhase((p) => (p === 'ending' ? p : 'stopped'));
  }
}

// The scan panel: its own window beside the game (opened by Scan in the main window).
// It starts scanning as soon as it opens and ends the scan's session when you press End.
// `game`: what the game panel knows across its views. `onShop`: told whether a shop is open,
// which outside the market keeps the scan up. The loop keeps the one it started with, so it has to
// stay the same function.
export function ScanPanel({ game, onShop }: { game: Game; onShop: (open: boolean) => void }) {
  const [phase, setPhase] = useState<Phase>('starting');
  const [session, setSession] = useState<ScanSession | null>(null);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [reading, setReading] = useState<ScannedShop | null>(null);
  const [readingShop, setReadingShop] = useState(false); // a shop just opened, still being read
  const [visit, setVisit] = useState<Visit | null>(null);
  const [totals, setTotals] = useState(game.scan.totals); // carried across the scan's stretches
  useEffect(() => {
    game.scan.totals = totals;
  }, [game, totals]);
  const [log, setLog] = useState<LogEntry[]>([]);
  const [now, setNow] = useState(() => new Date());
  const [place, setPlace] = useState<Place>(NO_PLACE);
  const [minimapSize, setMinimapSize] = useState<MinimapSize | null>(null);
  // Attached to the side of the game window (electron/panel-dock.ts). Main keeps the setting.
  const [docked, setDocked] = useState(false);
  // Your own shop is open (docs/selling-plan.md), and the item last hovered in your inventory or
  // storage. It stays after the tooltip goes: you hover, drag it to the shop, then type its price.
  // A tooltip that can't be told leaves it as it was.
  const [selling, setSelling] = useState(false);
  const [focus, setFocus] = useState<{ itemId: number; name: string } | null>(null);
  // What the scan makes of the tooltip right now, for the line above the focused item. The loop
  // says it on every look at the windows, so an unchanged one keeps the same state.
  const [hover, setHoverState] = useState<HoverState>({ kind: 'no-window' });
  const setHover = (next: HoverState) => {
    if (next.kind === 'item') setFocus({ itemId: next.itemId, name: next.name });
    setHoverState((current) => (hoverLine(current).text === hoverLine(next).text ? current : next));
  };

  // The loop is one long-running async function; it reads refs because it only ever
  // sees the state from the render it started in. Aborting `stopRef` stops it.
  const stopRef = useRef(new AbortController());
  const loopRef = useRef<Promise<void> | null>(null);
  const logId = useRef(0);

  const addLog = (text: string, tone?: LogEntry['tone']) =>
    setLog((entries) =>
      [{ id: ++logId.current, at: new Date(), text, tone }, ...entries].slice(0, LOG_LENGTH),
    );

  // Rows marked for a moment (see Pulse): bells swinging, and rows just saved.
  const [ring, setRing] = useState<Pulse>(null);
  const [fresh, setFresh] = useState<Pulse>(null);
  const pulseId = useRef(0);
  const pulse = (setPulse: Dispatch<SetStateAction<Pulse>>, slots: number[]) => {
    const n = ++pulseId.current;
    setPulse({ slots, n });
    setTimeout(() => setPulse((current) => (current?.n === n ? null : current)), PULSE_MS);
  };
  const ringBells = (slots: number[]) => pulse(setRing, slots);
  const markSaved = (slots: number[]) => pulse(setFresh, slots);

  useEffect(() => {
    document.title = 'Scanning Â· MapleStory Price Tracker';
  }, []);

  // Main switches it off when you drag the panel away.
  useEffect(() => {
    window.shellApi
      .isPanelDocked()
      .then(setDocked)
      .catch(() => {});
    return window.shellApi.onPanelDocked(setDocked);
  }, []);

  const toggleDocked = () => {
    const next = !docked;
    setDocked(next);
    window.shellApi.setPanelDocked(next).catch((err) => {
      setDocked(!next);
      addLog(`Couldn't attach the panel: ${errorText(err)}`, 'error');
    });
  };

  const openInPrices = (item: ItemRef) =>
    window.shellApi
      .openInPrices(item)
      .catch((err) => addLog(`Couldn't open ${item.name}: ${errorText(err)}`, 'error'));

  // The elapsed time in the header.
  useEffect(() => {
    if (phase !== 'scanning') return;
    const timer = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(timer);
  }, [phase]);

  const recordSave = (saved: SavedShop, shop: ScannedShop) => {
    setVisit((v) => ({
      id: saved.visitId,
      title: shop.title,
      seller: shop.seller,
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
      loopRef.current = runScan(
        stop.signal,
        {
          setProblem,
          setReading,
          setReadingShop,
          setSession,
          setNow,
          setPhase,
          addLog,
          recordSave,
          setPlace,
          ringBells,
          markSaved,
          setSelling,
          setHover,
          setMinimapSize,
          onShop,
        },
        game,
      );
    }, 0);
    return () => {
      clearTimeout(timer);
      stop.abort();
    };
    // `game` and `onShop` stay the same for as long as the panel is up (GamePanel).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Stops after the current capture, then training and the session, then closes the panel;
  // `next` is what the main window shows.
  const close = async (next: MainView) => {
    setPhase('ending');
    stopRef.current.abort();
    await loopRef.current;
    await game.end();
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
  const missing =
    phase === 'scanning' && !settling && !gameAway ? placeWarning(place, minimapSize) : null;
  const shownRows = reading ? reading.rows.length + reading.coveredSlots.length : 0;
  const status =
    phase === 'starting'
      ? problem?.kind === 'window-lost'
        ? 'Waiting for the game'
        : 'Startingâ€¦'
      : phase === 'ending'
        ? 'Endingâ€¦'
        : phase === 'stopped'
          ? 'Stopped'
          : problem?.kind === 'frozen'
            ? 'Paused'
            : problem?.kind === 'window-lost'
              ? 'Waiting for the game'
              : problem?.kind === 'no-shop' || problem?.kind === 'no-match'
                ? 'Waiting for a shop'
                : selling
                  ? 'Selling'
                  : 'Scanning';

  return (
    <div className="scan-panel">
      <header className="scan-head">
        <span className={live ? 'live-dot' : 'live-dot idle'} aria-hidden="true" />
        {/* Takes the free width, so a longer status never moves the timer or End. */}
        <strong className="scan-status">{status}</strong>
        {session ? <span className="num muted-text">{elapsed(session.startedAt, now)}</span> : null}
        <button
          className="icon-button dock-toggle"
          aria-pressed={docked}
          aria-label="Attach to the game window"
          title={
            docked
              ? 'Attached to the side of the game window. Drag the panel to detach it.'
              : 'Attach to the side of the game window'
          }
          onClick={toggleDocked}
        >
          <AttachIcon />
        </button>
        <button className="end" onClick={() => close('scan-ended')} disabled={phase === 'ending'}>
          <StopIcon size={14} /> End
        </button>
        {/* Work you're waiting on: starting up (not waiting for a game that isn't there), or
            reading a shop you just opened. */}
        {phase === 'starting' && problem?.kind !== 'window-lost' ? (
          <BusyBar label="Starting the scan" />
        ) : readingShop && phase === 'scanning' ? (
          <BusyBar label="Reading the shop" at="now" />
        ) : null}
      </header>
      <ScanWhere
        missing={missing}
        known={formatPlace(place.map?.name ?? null, place.channel)}
        cue={visit?.id ?? null}
      >
        <PlaceLine place={place} settling={settling} scanning={phase === 'scanning'} />
        <p className="scan-totals num">
          {totals.shops} {totals.shops === 1 ? 'shop' : 'shops'} Â· {totals.rows}{' '}
          {totals.rows === 1 ? 'row' : 'rows'} saved
        </p>
      </ScanWhere>

      {selling && phase === 'scanning' ? (
        <SellingView focus={focus} hover={hover} onOpen={openInPrices} />
      ) : readingShop && phase === 'scanning' ? (
        <SkeletonShop />
      ) : reading ? (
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
                    (visitOfReading ? ` Â· ${visitOfReading.newRows} new` : '')}
              </span>
            </p>
          </div>
          <ShopRows reading={reading} ring={ring} fresh={fresh} onOpen={openInPrices} />
        </section>
      ) : (phase === 'scanning' || phase === 'starting') &&
        (!problem || problem.kind === 'no-shop') ? (
        // From the start too: what to do next is the same while the scan gets going.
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

type Band = { problem: string; fix: string };

// One fixed-height block, so the shop below never moves: the place and the counts, or, while a
// shop would be saved without its place, a warning band in their space. Both layers stay
// mounted in the same grid cell and a class says which one shows, so the band can fade out as
// well as in (React removing it would cut it off), and a band that goes and comes back
// mid-fade turns around instead of jumping.
export function ScanWhere({
  missing,
  known,
  cue,
  children,
}: {
  missing: { problem: string; fix: string } | null;
  known: string | null;
  /** Changes when the band should flash again: the shop visit being saved. */
  cue: number | null;
  children: ReactNode;
}) {
  // The fix comes before the known half, so the ellipsis cuts the map name, not what to do.
  const band: Band | null = missing
    ? { problem: missing.problem, fix: known ? `${missing.fix} Â· ${known}` : missing.fix }
    : null;
  // While the band fades out its text must stay what it said, not go blank or read the place
  // that just settled it. So the last band shown is kept, and updated during render when the
  // text changes (React's pattern for state that follows a prop; compared as strings, since
  // `missing` is a new object every render).
  const [last, setLast] = useState<Band | null>(band);
  if (band && (band.problem !== last?.problem || band.fix !== last?.fix)) setLast(band);
  const shown = band ?? last;
  const warning = band !== null;

  return (
    <div className="scan-where">
      <div className={warning ? 'where-place out' : 'where-place'} aria-hidden={warning}>
        {children}
      </div>
      {shown ? <PlaceWarning band={shown} on={warning} cue={cue} /> : null}
    </div>
  );
}

// At the top, where the eye lands from the game: a shop saved now won't say where it was.
// Two lines that each end in an ellipsis on the narrowest panel, the whole text in the title.
// Hidden (after its fade) while "on" is false, so it can't be hovered or read out.
//
// The flash is a layer of its own, keyed by the cue: a new key makes React replace the layer,
// and a keyframe animation runs whenever an element appears, so each shop saved without its
// place flashes the band again without the band itself fading out and in.
function PlaceWarning({ band, on, cue }: { band: Band; on: boolean; cue: number | null }) {
  return (
    <div
      className={on ? 'place-warning on' : 'place-warning'}
      role="status"
      aria-hidden={!on}
      title={`${band.problem}. ${band.fix}`}
    >
      <span className="place-flash" key={cue ?? 'none'} aria-hidden="true" />
      <WarningIcon size={18} />
      <p>
        <strong>{band.problem}</strong>
        <span>{band.fix}</span>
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
type Line = { slot: number; row: SettledRow; covered: boolean } | { slot: number; row: null };

// The visible rows in shop order, covered ones included, one line per row like the game, so
// a tooltip moving over the shop never changes how many lines there are.
function shopLines(reading: ScannedShop): Line[] {
  const known = new Set(reading.coveredRows.map(({ row }) => row.slot));
  const lines: Line[] = [
    ...reading.rows.map((row) => ({ slot: row.row.slot, row, covered: false })),
    ...reading.coveredRows.map((row) => ({ slot: row.row.slot, row, covered: true })),
    ...reading.coveredSlots.filter((slot) => !known.has(slot)).map((slot) => ({ slot, row: null })),
  ];
  return lines.sort((a, b) => a.slot - b.slot);
}

type ShopRowsProps = {
  reading: ScannedShop;
  ring: Pulse; // bells swinging now
  fresh: Pulse; // rows just saved
  onOpen: (item: ItemRef) => void;
};

function ShopRows({ reading, ring, fresh, onOpen }: ShopRowsProps) {
  const lines = shopLines(reading);
  if (lines.length === 0) return <p className="scan-empty muted-text">This shop is empty.</p>;

  return (
    <ol className="scan-rows">
      {lines.map((line) => {
        if (line.row)
          return (
            <RowLine
              key={line.slot}
              settled={line.row}
              covered={line.covered}
              ring={pulseKey(ring, line.slot)}
              fresh={pulseKey(fresh, line.slot)}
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

// What an NPC pays for one, when this for-sale row's price is below it: buy it, sell it on.
function npcPriceAbove({ row, item, context }: SettledRow): number | null {
  if (row.price === null || row.soldOut || !context) return null;
  const each = row.price / pricedBundle(row.bundle, item.itemId);
  return belowNpcPrice(each, context) ? context.npcPrice : null;
}

// "An NPC pays 20 Â· 2 more", per item for a stack: "An NPC pays 20 each Â· 1.5 more each".
// A star stack is one item, so it gets no "each".
function npcLine({ row, item }: SettledRow, npc: number): string {
  const bundle = pricedBundle(row.bundle, item.itemId);
  const each = bundle > 1 ? ' each' : '';
  const more = roundMesos(npc - row.price! / bundle);
  return `An NPC pays ${formatMesos(npc)}${each} Â· ${formatMesos(more)} more${each}`;
}

// Cheap or pricey: an arrow after the price, down or up, drawn like the other line icons.
// Typical gets nothing, so the panel stays quiet and the arrows stand out. Below what an NPC
// pays wins over both: the arrow through a floor, whatever the other listings say.
function VerdictArrow({ settled }: { settled: SettledRow }) {
  const { row, item, context } = settled;
  if (row.price === null || row.soldOut || !context) return null;
  const npc = npcPriceAbove(settled);
  if (npc !== null) {
    return <VerdictMark verdict="npc" label={`Below what an NPC pays: ${npcLine(settled, npc)}`} />;
  }
  const bundle = pricedBundle(row.bundle, item.itemId);
  const each = row.price / bundle;
  const found = verdict(each, context);
  if (found === null || found === 'typical') return null;
  const usual = typicalPrice(context.unitPrices)!;
  const percent = Math.round(Math.abs(each / usual - 1) * 100);
  const what = found === 'cheap' ? `Cheap: ${percent}% below` : `Pricey: ${percent}% above`;
  const tip = `${what} the usual ${formatMesos(roundMesos(usual))}${bundle > 1 ? ' each' : ''} (${context.asking.count} listings this week)`;
  return <VerdictMark verdict={found} label={tip} />;
}

type RowLineProps = {
  settled: SettledRow;
  covered: boolean; // under a tooltip: this is the row's last reading
  ring: number | null; // its bell is swinging: the swing's key
  fresh: number | null; // just saved: the wash's key
  onOpen: (item: ItemRef) => void;
};

function RowLine({ settled, covered, ring, fresh, onOpen }: RowLineProps) {
  const { row, item, name, nameNote: note, watch } = settled;
  const unsure = rowIsUnsure(settled);
  // More than one item for the price: a star stack is one, so it gets no "638 Ã— 862".
  const stack = pricedBundle(row.bundle, item.itemId) > 1;
  const npc = covered ? null : npcPriceAbove(settled);
  const classes = [
    'scan-row',
    unsure ? 'unsure' : '',
    covered ? 'held' : '',
    row.soldOut ? 'sold' : '',
    watch?.kind === 'below' ? 'at-target' : '',
    npc !== null ? 'below-npc' : '',
    stack && row.price !== null ? 'has-each' : '',
  ]
    .filter(Boolean)
    .join(' ');
  const doubt = unsure ? unsureReason(row) : null;
  const bell = bellLabel(watch);
  // The watch's target, each like the target itself: said in Ink when the row reaches it, and
  // in Muted on a watched row above it, so you see how far off it is without opening Prices.
  const goal =
    watch?.kind === 'below' || watch?.kind === 'seen' ? targetText(watch.watch, row) : null;
  const target = watch?.kind === 'below' ? `At your target (${goal})` : null;
  const aboveTarget = watch?.kind === 'seen' && goal !== null ? `Target ${goal}` : null;
  const maybe = watch?.kind === 'maybe' ? 'Maybe watched: hover it to check' : null;
  const npcSay = npc !== null ? npcLine(settled, npc) : null;
  // In order of what needs you most, since the line is cut off when it runs long.
  const details = [
    target,
    npcSay,
    doubt,
    maybe,
    row.soldOut ? 'sold' : null,
    aboveTarget,
    note,
  ].filter(Boolean);
  return (
    <li className={classes}>
      {/* Its own layer, keyed like the bell, so it plays when it appears and the row itself
          is never replaced (rows are keyed by slot). */}
      {fresh !== null ? <span className="row-fresh" key={fresh} aria-hidden="true" /> : null}
      <ItemIcon itemId={item.itemId} />
      {/* The name is the way to Prices: no button column, so long names keep the width. */}
      <span className="row-name">
        {item.name ? (
          <button
            className="row-name-link"
            title={`Open ${name} in Prices`}
            aria-label={`Open ${name} in Prices${bell ? `, ${bell}` : ''}`}
            onClick={() => onOpen(item)}
          >
            <span className="name-text">
              <NameWithBell name={name} match={watch} ring={ring} />
            </span>
          </button>
        ) : (
          <span className="name-text">
            <NameWithBell name="Unnamed item" match={watch} ring={ring} />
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
            <VerdictArrow settled={settled} />
          )}
        </span>
        <span className="sr-only">, OCR confidence {Math.round(row.confidence)}</span>
      </span>
      {/* The second line says only what needs saying; a plain good reading has none. It is
          one line, cut off if it runs long, so the tooltip holds all of it. */}
      <span className="row-details" title={details.join(' Â· ') || undefined}>
        {target ? <span className="row-say">{target}</span> : null}
        {npcSay ? <span className="row-say">{npcSay}</span> : null}
        {doubt ? (
          <span className="row-doubt">
            <WarningIcon size={14} />
            {doubt}
          </span>
        ) : null}
        {maybe ? <span>{maybe}</span> : null}
        {row.soldOut ? <span className="sold-tag">sold</span> : null}
        {aboveTarget ? <span>{aboveTarget}</span> : null}
        {note ? <span>{note}</span> : null}
      </span>
      {stack && row.price !== null ? (
        <span className="row-each num">
          {row.bundle} Ã— {formatMesosShort(roundMesos(row.price / row.bundle!))}
        </span>
      ) : null}
    </li>
  );
}

// A watched row's target as the detail line says it: per item, so "each" on a stack, whose
// column shows the bundle's price. Null when the watch has no target.
function targetText(watch: WatchedItem, row: ShopRow): string | null {
  const { targetPrice, itemId } = watch;
  if (targetPrice === null) return null;
  const price = formatMesos(roundMesos(targetPrice));
  return pricedBundle(row.bundle, itemId) > 1 ? `${price} each` : price;
}

// Why a row is unsure, in the words the second line uses.
function unsureReason(row: ShopRow): string {
  if (row.price === null) return `Couldn't read the price â€œ${row.rawPrice}â€`;
  if (row.priceConfidence < LOW_CONFIDENCE)
    return `Price unsure Â· ${Math.round(row.priceConfidence)}`;
  if (row.byIcon?.kind === 'disputed') return 'Icon is another item: hover it in the game';
  return row.truncated ? 'Name cut off: hover it in the game' : 'Item not recognised';
}

// After a watched item's name: a bell, like the Prices list. Filled in latte for a watched
// item, in ink when it's at or below the target, an outline when the cut-off name only
// might be one.
function bellLabel(match: WatchMatch | undefined): string | null {
  if (!match || match.kind === 'none') return null;
  return { maybe: 'Maybe watched', seen: 'Watched', below: 'At your target' }[match.kind];
}

// The name with the bell glued to its last word, so a wrapped name never leaves the bell
// behind on a line of its own.
function NameWithBell({
  name,
  match,
  ring,
}: {
  name: string;
  match: WatchMatch | undefined;
  ring: number | null;
}) {
  if (!bellLabel(match)) return <>{name}</>;
  const cut = name.lastIndexOf(' ') + 1;
  return (
    <>
      {name.slice(0, cut)}
      <span className="name-tail">
        {name.slice(cut)}
        {/* A new swing is a new bell: the key replaces it, and its animation plays again. */}
        <WatchBell key={ring ?? 'still'} match={match} ringing={ring !== null} />
      </span>
    </>
  );
}

// The bell swings, once, when the alert sound plays for this row (`ringing`), and only for
// a row at its target: that's the one moment the panel needs you.
function WatchBell({ match, ringing }: { match: WatchMatch | undefined; ringing: boolean }) {
  const label = bellLabel(match);
  if (!label) return null;
  const ring = ringing && match!.kind === 'below';
  return (
    <span className={`row-bell ${match!.kind}${ring ? ' ring' : ''}`} title={label}>
      <BellIcon size={14} filled={match!.kind !== 'maybe'} />
      <span className="sr-only">{label}</span>
    </span>
  );
}
