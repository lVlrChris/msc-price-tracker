import type {
  FrameMoment,
  FrameReadings,
  OverlayMarkKind,
  OverlayScene,
  SavedShop,
  ScannedShop,
  ScanSession,
  SettledRow,
  ShopRow,
  WatchMatch,
} from '../../shared/types';
import { formatMesos, formatPlace, roundMesos } from '../ui/format';
import { clipRegion, cropPixels, hashPixels, samePixels, toRgbaImage } from '../vision/image';
import { isUnsure } from './ocr-confidence';
import type { PlaceWatcher } from '../vision/place-watcher';
import type { ShopStock } from '../../shared/own-shop';
import { createOwnShopReader } from './own-shop-reader';
import { afterPaint } from '../game/scan-timing';
import { SHOP_MARGIN, type ShopFact, type ShopOutcome } from '../game/screen-watcher';
import { showOverlay } from './overlay';
import type { ShopWatcher } from './shop-watcher';
import { pricedBundle } from './stack';
import { belowNpcPrice, verdict } from '../prices/verdict';
import { playWatchSound } from '../watchlist/watch-sound';

// The shop reader: someone else's shop, as the screen watcher sees it, read and saved. Each look
// at an open shop whose pixels changed goes to main in one request, which reads the rows, saves
// what's new and settles each row (electron/scan/shop-visit.ts). The panel shows what comes back, the
// overlay marks it on the game, and watched items are announced.

// Not finding a shop for this long usually means the calibration no longer fits.
const NO_MATCH_ALERT_MS = 2 * 60 * 1000;
// After an error, so a lasting one (shop partly off-screen) can't flood the log.
const ERROR_WAIT_MS = 1000;
// A shop just opened that takes longer than this to read gets the busy bar and a placeholder
// in its place; a quicker read just shows up, with nothing flashing first.
const BUSY_SHOW_MS = 300;

export type LogTone = 'warn' | 'error';

// What needs the user. The scan keeps going through all of these except not-calibrated.
export type Problem =
  | { kind: 'no-shop' } // no shop open right now
  | { kind: 'no-match' } // no shop for minutes: calibration may be off
  | { kind: 'frozen' } // the game window stopped updating: minimised?
  | { kind: 'window-lost' } // the game window is gone; looking for it again
  | { kind: 'not-calibrated' } // can't start without setup
  | { kind: 'error'; message: string };

// What the shop reader reports to the panel (React state setters, in the end).
export type ShopReaderUi = {
  setProblem: (problem: Problem | null) => void;
  setReading: (shop: ScannedShop) => void;
  // A shop just opened is being read, for longer than BUSY_SHOW_MS so far.
  setReadingShop: (on: boolean) => void;
  addLog: (text: string, tone?: LogTone) => void;
  recordSave: (saved: SavedShop, shop: ScannedShop) => void;
  ringBells: (slots: number[]) => void; // rows that just reached their target, by slot
  markSaved: (slots: number[]) => void; // rows this look saved, by slot
  setStock: (stock: ShopStock | null) => void; // what your own shop has for sale; null: not open
};

export function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

// The rows come settled from the main process (electron/scan/shop-visit.ts): their item, the name to
// show, what their price is compared with and whether they're watched. The panel draws them.
export function rowIsUnsure({ row, itemUnknown }: SettledRow): boolean {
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
  ui: ShopReaderUi,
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
${[reading.seller, where ?? reading.title].filter(Boolean).join(' · ')}`,
        silent: true,
      });
    } catch {
      // No notifications on this system: the panel and its log still say it.
    }
  }
}

export type ShopReader = {
  // For the screen watcher's shop facts.
  onShop: (fact: ShopFact) => Promise<ShopOutcome>;
  // The game window went: whatever was read of the shop is gone with it.
  lost: () => void;
  // The open shop as last read, for a kept test frame; null once it closes.
  reading: () => FrameReadings['shop'];
};

export function createShopReader(deps: {
  ui: ShopReaderUi;
  session: ScanSession;
  place: PlaceWatcher;
  shops: ShopWatcher;
  moment: (moment: FrameMoment) => void; // for test frames: worth keeping
}): ShopReader {
  const { ui, session, place, shops, moment } = deps;
  const own = createOwnShopReader({ ui, session });
  // The shop's pixels when it was last read. Null after a failure, so the next look reads the shop
  // again even when nothing on screen changed.
  let previousShop: ImageData | null = null;
  // Why the open shop's last read or save failed. Said once, however often it's tried again.
  let failing: string | null = null;
  // The shop's window has stayed open since the last look was sent: what OCR reads in it
  // can vary (a sprite over the seller's name), but the shop can't change without closing.
  let stillOpen = false;
  let seenShop = false;
  // What the scan read, for a kept frame's JSON (Settings → Collect test frames).
  let shopRead: FrameReadings['shop'] = null;
  let lastTooltip: string | null = null; // the shop tooltip's title as last read

  const failed = (message: string): number => {
    previousShop = null;
    ui.setProblem({ kind: 'error', message });
    if (message !== failing) ui.addLog(`Not saved: ${message}`, 'error');
    failing = message;
    return ERROR_WAIT_MS;
  };

  // No one else's shop any more: yours, or none.
  const closed = () => {
    failing = null;
    if (seenShop) ui.addLog('Shop closed');
    seenShop = false;
    shopRead = null;
    lastTooltip = null;
    stillOpen = false;
    showOverlay(null);
  };

  // Someone else's shop: read it, unless its pixels are just as they were.
  async function read(fact: ShopFact): Promise<ShopOutcome> {
    const { sighting, frame, source, timer } = fact;
    const { match } = sighting;
    seenShop = true;
    // A failure shows until a try works, instead of blinking off during each one.
    if (failing === null) ui.setProblem(null);
    const { pixels } = frame;
    // Where frame's pixels are in the window: positions kept beyond this look are the window's.
    const offset = frame.area ?? { x: 0, y: 0 };
    const inWindow = <T extends { x: number; y: number }>(point: T): T => ({
      ...point,
      x: point.x + offset.x,
      y: point.y + offset.y,
    });
    const shopRegion = clipRegion(match.region, pixels.width, pixels.height);
    if (!shopRegion) throw new Error('The shop is outside the captured window.');
    const shop = cropPixels(pixels, shopRegion);
    if (shopRead) {
      shopRead = {
        ...shopRead,
        layoutOrigin: inWindow(match.layoutOrigin),
        region: inWindow(shopRegion),
      };
    }
    // Exactly the same pixels as last time: nothing new to read.
    const changed = !previousShop || !samePixels(shop, previousShop);
    timer?.step('compare');
    if (!changed) return { kind: 'shop-same' };
    previousShop = shop;
    // OCR gets the shop and room for a tooltip; positions become relative to it.
    const readRegion = clipRegion(
      {
        ...shopRegion,
        width: shopRegion.width + SHOP_MARGIN,
        height: shopRegion.height + SHOP_MARGIN,
      },
      pixels.width,
      pixels.height,
    )!;
    const readImage = toRgbaImage(cropPixels(pixels, readRegion));
    const origin = {
      x: match.layoutOrigin.x - readRegion.x,
      y: match.layoutOrigin.y - readRegion.y,
    };
    // One request: the main process reads the shop, saves what's new and settles each row
    // (electron/scan/shop-visit.ts). Duplicates within a shop visit are skipped there.
    const { map, channel } = place.current();
    const imageHash = await hashPixels(shop);
    timer?.step('prepare');
    // Only a shop you just opened: rows read while you scroll update in place.
    const slowRead = stillOpen ? null : setTimeout(() => ui.setReadingShop(true), BUSY_SHOW_MS);
    const scanned = await window.shellApi
      .scanShop(readImage, origin, {
        sessionId: session.id,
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
    timer?.step('scan'); // the whole request; main's own steps are in scanned.timings
    if (scanned.timings) timer?.addMain(scanned.timings);
    stillOpen = true;
    if (failing !== null && !scanned.saveError) {
      failing = null;
      ui.setProblem(null);
      ui.addLog('Saving works again');
    }
    if (scanned.unchanged) return { kind: 'shop-unchanged' }; // nothing a reading depends on changed

    ui.setReading(scanned);
    if (timer) timer.shownAt(afterPaint());
    shopRead = {
      layoutOrigin: inWindow(match.layoutOrigin),
      region: inWindow(shopRegion),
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
      moment('shop-new');
    }
    if (scanned.tooltip && scanned.tooltip.title !== lastTooltip) moment('shop-tooltip');
    lastTooltip = scanned.tooltip?.title ?? null;
    if (scanned.rows.some(rowIsUnsure)) moment('shop-unsure');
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
        ui.addLog(`${event.newVisit ? 'New shop' : 'Back at'}: ${event.title || 'untitled shop'}`);
      } else if (event.kind === 'hovered') {
        ui.addLog(`Row ${event.slot + 1} is ${event.name}`);
      } else {
        const where = formatPlace(map?.name ?? null, channel);
        announceWatch(event.match, event.row, scanned, where, ui);
      }
    }
    // Without these the rows just show less; the scan goes on.
    for (const warning of scanned.warnings) ui.addLog(warning, 'warn');
    let outcome: ShopOutcome = { kind: 'shop-read' };
    if (scanned.saveError) {
      // The rows still show, as far as they're known without the database.
      outcome = { kind: 'shop-read', wait: failed(scanned.saveError) };
    }
    // Mark this reading's rows on the game (an empty shop clears the marks).
    showOverlay({
      sourceId: source.id,
      captureWidth: fact.window?.width ?? pixels.width,
      captureHeight: fact.window?.height ?? pixels.height,
      layoutOrigin: inWindow(match.layoutOrigin),
      rows: overlayRows(scanned),
    });
    timer?.step('after'); // logs, alerts, the overlay
    return outcome;
  }

  return {
    async onShop(fact) {
      const { whose } = fact.sighting;
      if (whose === 'mine') {
        // Your own shop is read for the selling view, and never saved (own-shop-reader.ts).
        ui.setProblem(null);
        closed();
        previousShop = null;
        return own.read(fact);
      }
      // A look can miss it while it's open.
      if (whose || !fact.sighting.open) own.closed();
      if (!whose) {
        const long = Date.now() - shops.seenAt() > NO_MATCH_ALERT_MS;
        ui.setProblem({ kind: long ? 'no-match' : 'no-shop' });
        closed();
        return;
      }
      try {
        return await read(fact);
      } catch (err) {
        // One bad capture shouldn't end the scan: say so and try the next one.
        return { kind: 'error', wait: failed(errorText(err)) };
      }
    },
    lost() {
      own.closed();
      previousShop = null;
      failing = null;
      stillOpen = false;
      showOverlay(null);
    },
    reading: () => shopRead,
  };
}
