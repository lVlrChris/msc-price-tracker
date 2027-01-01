// The open shop visit: for each look the scan takes at a shop, saves what's new and settles
// every row (which listing, which item, what name to show, how its price compares, whether
// it's watched), so the scan panel only draws the answer. It remembers what earlier looks
// settled, per scan session and per shop visit, so each question goes to the database once.
//
// The database sits behind `VisitStore`: the app plugs in Postgres (main.ts), tests a fake.
import type {
  ItemRef,
  PriceContext,
  ResolvedName,
  SaveShopInput,
  SavedShop,
  SettledRow,
  ShopEvent,
  ShopRow,
  WatchedItem,
  WatchMatch,
} from '../../shared/types.js';
import type { OwnScannedShop, OwnShopInput, OwnShopReading } from '../../shared/own-shop.js';
import { withEnhancementOf, withoutEnhancement } from '../reading/parsing.js';
import { hoveredListing, rememberRows } from './hovered-listing.js';
import { listingKey, type Listing } from './listings.js';
import { watchMatch } from './watch-match.js';

export type VisitStore = {
  save: (input: SaveShopInput) => Promise<SavedShop>;
  // Gives the listing's records in this visit the item a tooltip named; null when no item fits.
  identifyListing: (
    visitId: number,
    listing: Listing,
    title: string,
  ) => Promise<(ItemRef & { itemId: number }) | null>;
  resolveNames: (names: string[]) => Promise<ResolvedName[]>; // unmatched names are left out
  // Leaves out the visit's own listings, so a row isn't compared with itself. Your own shop has no
  // visit: its rows are never saved.
  priceContext: (items: ItemRef[], excludeVisitId: number | null) => Promise<PriceContext[]>;
  watchlist: () => Promise<WatchedItem[]>;
};

// What a look is, apart from the pixels: the scan panel's ScanShopInput, with whose shop it is.
export type ShopLook = OwnShopInput;

export type ShopVisit = {
  record: (look: ShopLook, reading: OwnShopReading) => Promise<OwnScannedShop>;
};

// What one shop visit has settled, kept until the scan saves to another visit.
type VisitMemory = {
  id: number | null;
  // Per listingKey: the tooltip's title as OCR read it, and the item it named.
  hovered: Map<string, { title: string; item: ItemRef | null }>;
  contexts: Map<string, PriceContext>; // per itemKey
  watches: Map<string, WatchMatch>; // per listingKey
  watchAskedFor: Map<string, string>; // the itemKey each listing was last matched with
  announced: Set<string>; // listingKey|kind, so each is said once
};

function newVisit(id: number | null): VisitMemory {
  return {
    id,
    hovered: new Map(),
    contexts: new Map(),
    watches: new Map(),
    watchAskedFor: new Map(),
    announced: new Set(),
  };
}

// Tells items apart: an item, or a raw name with no item. As src/prices/item-ref.ts does.
function itemKey(item: ItemRef): string {
  return item.itemId !== null ? `item:${item.itemId}` : `name:${item.name}`;
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

const NOT_WATCHED: WatchMatch = { kind: 'none' };

export function createShopVisit(store: VisitStore): ShopVisit {
  let sessionId: number | null = null;
  // Per scan session: each name is looked up once.
  let matched = new Map<string, ResolvedName>();
  let asked = new Set<string>();
  let visit = newVisit(null);
  // The visit the last save went to, while the shop's window stays open.
  let openVisit: number | null = null;
  // The last reading of each slot while the shop's window stays open: the hovered row is
  // hidden by its own tooltip, so its listing comes from an earlier look.
  let slots = new Map<number, ShopRow>();

  // The item a row is a listing of: its tooltip, else its icon, else its name's match. An
  // icon that rules out the name's match leaves the raw name, as the Prices view does.
  const itemOf = (row: ShopRow): ItemRef => {
    const tooltip = visit.hovered.get(listingKey(row));
    if (tooltip?.item) return tooltip.item;
    if (row.byIcon?.kind === 'icon') return { itemId: row.byIcon.itemId, name: row.byIcon.name };
    if (row.byIcon?.kind === 'disputed') return { itemId: null, name: row.name };
    const match = matched.get(row.name);
    if (match) return { itemId: match.itemId, name: match.itemName };
    return { itemId: null, name: row.name };
  };

  // The name to show, and where it came from when it isn't exactly what OCR read. An item goes by
  // its name in the item list; what OCR read shows only while no item is known.
  const shownName = (row: ShopRow): { name: string; note: string | null } => {
    const tooltip = visit.hovered.get(listingKey(row));
    const fromTooltip = row.truncated ? 'Full name from the tooltip' : null;
    if (tooltip?.item) {
      return { name: withEnhancementOf(tooltip.title, tooltip.item.name), note: fromTooltip };
    }
    if (row.byIcon?.kind === 'icon') {
      const note = row.truncated ? 'Full name from its icon' : `OCR read “${row.name}”`;
      return { name: row.byIcon.name, note };
    }
    // A disputed row has no item, whatever its name matched: it shows as unsure.
    const match = row.byIcon?.kind === 'disputed' ? undefined : matched.get(row.name);
    if (!match) {
      // A tooltip that fits no item still has the whole name, which the row may cut off.
      return tooltip ? { name: tooltip.title, note: fromTooltip } : { name: row.name, note: null };
    }
    if (match.itemName === row.name) return { name: row.name, note: null };
    // A cut-off name completed from the item list needs no note: only one item fits it.
    return {
      name: match.itemName,
      note: match.method === 'fuzzy' ? `OCR read “${row.name}”` : null,
    };
  };

  const settle = (row: ShopRow): SettledRow => {
    const item = itemOf(row);
    const { name, note } = shownName(row);
    const priced = row.price !== null && !row.soldOut;
    return {
      row,
      item,
      name,
      nameNote: note,
      // A name not looked up yet isn't unknown: the save may have failed.
      itemUnknown: asked.has(row.name) && item.itemId === null,
      context: priced ? (visit.contexts.get(itemKey(item)) ?? null) : null,
      watch: visit.watches.get(listingKey(row)) ?? NOT_WATCHED,
    };
  };

  // The item a tooltip's title names, with nothing stored.
  const itemNamed = async (title: string): Promise<ItemRef | null> => {
    const [found] = await store.resolveNames([withoutEnhancement(title)]);
    return found ? { itemId: found.itemId, name: found.itemName } : null;
  };

  return {
    async record(look, reading) {
      if (look.sessionId !== sessionId) {
        sessionId = look.sessionId;
        matched = new Map();
        asked = new Set();
        visit = newVisit(null);
        openVisit = null;
        slots = new Map();
      }
      // Closed since the last look: whatever is open now may be another shop.
      if (!look.stillOpen) {
        openVisit = null;
        slots = new Map();
        // Your own shop has no visit to tell it by, so what it settled ends with its window.
        if (look.mine || visit.id === null) visit = newVisit(null);
      }
      const events: ShopEvent[] = [];
      const warnings: string[] = [];

      // An empty shop has nothing to save, and your own never is: your prices would pull the
      // suggested price towards your own.
      let saved: SavedShop | null = null;
      let saveError: string | null = null;
      if (reading.rows.length > 0 && !look.mine) {
        try {
          saved = await store.save({
            sessionId: look.sessionId,
            capturedAt: look.capturedAt,
            shopTitle: reading.title,
            sellerName: reading.seller,
            openVisitId: openVisit,
            imageHash: look.imageHash,
            rows: reading.rows,
            tooltip: reading.tooltip,
            mapId: look.mapId,
            mapNameRaw: look.mapNameRaw,
            channel: look.channel,
          });
        } catch (error) {
          saveError = errorText(error);
        }
      }
      if (saved) {
        openVisit = saved.visitId;
        if (saved.visitId !== visit.id) {
          visit = newVisit(saved.visitId);
          slots = new Map();
          events.push({ kind: 'visit', newVisit: saved.newVisit, title: reading.title });
        }
      }
      slots = rememberRows(slots, reading.rows);

      // The rest asks the database. Without a save there is no visit to ask about, and a
      // database that couldn't save can't answer either: the rows go as far as they're known.
      if (saved || look.mine) {
        const visitId = saved?.visitId ?? null;

        // A tooltip names the hidden row's listing: store its item, once per name it shows.
        const listing = reading.tooltip ? hoveredListing(reading.tooltip, slots) : null;
        if (reading.tooltip && listing) {
          const key = listingKey(listing);
          const { title } = reading.tooltip;
          if (visit.hovered.get(key)?.title !== title) {
            try {
              const item =
                visitId === null
                  ? await itemNamed(title)
                  : await store.identifyListing(visitId, listing, title);
              visit.hovered.set(key, { title, item });
              const name = item ? withEnhancementOf(title, item.name) : title;
              events.push({ kind: 'hovered', slot: listing.slot, name });
            } catch (error) {
              warnings.push(`Couldn't store the hovered item: ${errorText(error)}`);
            }
          }
        }

        // Each name once per scan: its full name, or the misread corrected.
        const fresh = [...new Set(reading.rows.map((row) => row.name))].filter(
          (name) => !asked.has(name),
        );
        if (fresh.length > 0) {
          try {
            for (const found of await store.resolveNames(fresh)) matched.set(found.nameRaw, found);
            for (const name of fresh) asked.add(name);
          } catch (error) {
            warnings.push(`Couldn't look up the names: ${errorText(error)}`);
          }
        }

        // What each for-sale row's price is compared with, once per item per visit.
        const wanted = new Map<string, ItemRef>();
        for (const row of reading.rows) {
          if (row.price === null || row.soldOut) continue;
          const item = itemOf(row);
          if (!visit.contexts.has(itemKey(item))) wanted.set(itemKey(item), item);
        }
        if (wanted.size > 0) {
          try {
            for (const context of await store.priceContext([...wanted.values()], visitId)) {
              visit.contexts.set(itemKey(context), context);
            }
          } catch (error) {
            warnings.push(`Couldn't compare prices: ${errorText(error)}`);
          }
        }

        // Which rows are watched items: asked for listings not asked yet, or whose item has
        // changed since (a tooltip settled a cut-off name). A listing that sells out is
        // another listing (listingKey), so it's asked again and loses its mark.
        // Yours isn't an offer to you.
        const toAsk = look.mine
          ? []
          : reading.rows.filter(
              (row) => visit.watchAskedFor.get(listingKey(row)) !== itemKey(itemOf(row)),
            );
        if (toAsk.length > 0) {
          try {
            const watchlist = await store.watchlist();
            for (const row of toAsk) {
              const key = listingKey(row);
              const item = itemOf(row);
              const match = watchMatch(row, item, watchlist);
              visit.watchAskedFor.set(key, itemKey(item));
              visit.watches.set(key, match);
              // Once per listing per visit, and again only when it says something new.
              const said = `${key}|${match.kind}`;
              if (match.kind === 'none' || visit.announced.has(said)) continue;
              visit.announced.add(said);
              events.push({ kind: 'watch', match, row });
            }
          } catch (error) {
            warnings.push(`Couldn't check the watchlist: ${errorText(error)}`);
          }
        }
      }

      return {
        title: reading.title,
        seller: reading.seller,
        rows: reading.rows.map(settle),
        coveredSlots: reading.coveredSlots,
        coveredRows: reading.coveredSlots.flatMap((slot) => {
          const row = slots.get(slot);
          return row ? [settle(row)] : [];
        }),
        tooltip: reading.tooltip,
        soldItems: reading.soldItems,
        saved,
        saveError,
        events,
        warnings,
      };
    },
  };
}

// Checks a look sent by the scan panel (shops:scan): untrusted until then.
export function isScanShopInput(value: unknown): value is OwnShopInput {
  if (typeof value !== 'object' || value === null) return false;
  const input = value as Record<string, unknown>;
  const intOrNull = (v: unknown) => v === null || Number.isInteger(v);
  return (
    Number.isInteger(input.sessionId) &&
    input.capturedAt instanceof Date &&
    !Number.isNaN(input.capturedAt.getTime()) &&
    typeof input.imageHash === 'string' &&
    /^[0-9a-f]{64}$/.test(input.imageHash) &&
    typeof input.stillOpen === 'boolean' &&
    (input.mine === undefined || typeof input.mine === 'boolean') &&
    intOrNull(input.mapId) &&
    (input.mapNameRaw === null ||
      (typeof input.mapNameRaw === 'string' && input.mapNameRaw.length <= 200)) &&
    intOrNull(input.channel)
  );
}
