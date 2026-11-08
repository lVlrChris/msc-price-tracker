import { and, asc, desc, eq, inArray, isNotNull, isNull, max, sql } from 'drizzle-orm';
import type { Watch, WatchChanges, WatchedItem, WatchlistEntry } from '../shared/types.js';
import { getDb } from './db.js';
import { listingItemId, pricedBundle } from './item-group.js';
import {
  itemNameMatches,
  items,
  maps,
  priceRecords,
  shopSnapshots,
  shopVisits,
  watchlist,
} from './schema.js';

// The largest price: the game's price box takes ten digits. Prices are Postgres bigints,
// which hold far more, so this is the game's limit and not the database's.
export const MAX_MESOS = 9_999_999_999;

// Watches an item, or updates the watch if it's already on the list. Returns the stored row.
// Re-watching keeps the original addedAt, and any field not passed in `changes`.
export async function watchItem(itemId: number, changes: WatchChanges = {}): Promise<Watch> {
  const { targetPrice, note } = changes;
  const [row] = await getDb()
    .insert(watchlist)
    .values({
      itemId,
      targetPrice,
      note,
    })
    .onConflictDoUpdate({
      target: watchlist.itemId,
      // A column as the value sets the field to itself, so it stays as it was.
      set: {
        targetPrice: targetPrice === undefined ? watchlist.targetPrice : targetPrice,
        note: note === undefined ? watchlist.note : note,
      },
    })
    .returning();
  return row;
}

// Takes an item off the watchlist. Returns false when it wasn't on it.
export async function unwatchItem(itemId: number): Promise<boolean> {
  const removed = await getDb()
    .delete(watchlist)
    .where(eq(watchlist.itemId, itemId))
    .returning({ itemId: watchlist.itemId });
  return removed.length > 0;
}

// Every watched item with its name, alphabetically.
export async function listWatchlist(): Promise<WatchedItem[]> {
  return getDb()
    .select({
      itemId: watchlist.itemId,
      name: items.name,
      category: items.category,
      targetPrice: watchlist.targetPrice,
      note: watchlist.note,
      addedAt: watchlist.addedAt,
    })
    .from(watchlist)
    .innerJoin(items, eq(items.id, watchlist.itemId))
    .orderBy(asc(items.name));
}

// Every watched item with where it stands over the last `days` days: how many for-sale
// listings and sellers (for Low data), and the cheapest listing per unit with its shop.
// Listings belong to an item the way the Prices view groups them (listingItemId).
export async function getWatchlistOverview(days = 7): Promise<WatchlistEntry[]> {
  const watched = await listWatchlist();
  if (watched.length === 0) return [];
  const ids = watched.map((w) => w.itemId);

  // float8, so 100 Elixirs for 500,001 is 5,000.01 each rather than rounded down. A star stack: whole.
  const unitPrice = sql<number>`(${priceRecords.price}::float8 / ${pricedBundle})`;
  const recent = sql`${shopSnapshots.capturedAt} >= now() - make_interval(days => ${days})`;
  // For-sale listings of the watched items, ever: the window is applied per column below.
  const forSale = and(
    isNotNull(priceRecords.price),
    isNull(priceRecords.excludedAt), // left out of the prices by you, like the Prices view does
    eq(priceRecords.soldOut, false),
    inArray(listingItemId, ids),
  );

  // Counted with FILTER rather than WHERE, so lastSeen still covers listings before the
  // window: "not seen this week, last seen 22 Oct" needs that date.
  const counts = await getDb()
    .select({
      itemId: listingItemId,
      count: sql<number>`count(*) filter (where ${recent})`.mapWith(Number),
      sellers:
        sql<number>`count(distinct ${shopVisits.sellerName}) filter (where ${recent})`.mapWith(
          Number,
        ),
      lastSeen: max(shopSnapshots.capturedAt),
    })
    .from(priceRecords)
    .innerJoin(shopSnapshots, eq(shopSnapshots.id, priceRecords.snapshotId))
    .innerJoin(shopVisits, eq(shopVisits.id, shopSnapshots.visitId))
    .leftJoin(itemNameMatches, eq(itemNameMatches.nameRaw, priceRecords.itemNameRaw))
    .where(forSale)
    .groupBy(listingItemId);

  // DISTINCT ON keeps the first row per item in the ORDER BY: the lowest unit price, and
  // of equal prices the most recent sighting.
  const cheapest = await getDb()
    .selectDistinctOn([listingItemId], {
      itemId: listingItemId,
      unitPrice: unitPrice.mapWith(Number),
      price: priceRecords.price,
      // Null for a single item, and for a star stack, which is one.
      bundleSize: sql<number | null>`nullif(${pricedBundle}, 1)`,
      seller: shopVisits.sellerName,
      shopTitle: shopVisits.shopTitle,
      mapName: sql<string | null>`coalesce(${maps.name}, ${shopVisits.mapNameRaw})`,
      channel: shopVisits.channel,
      at: shopSnapshots.capturedAt,
    })
    .from(priceRecords)
    .innerJoin(shopSnapshots, eq(shopSnapshots.id, priceRecords.snapshotId))
    .innerJoin(shopVisits, eq(shopVisits.id, shopSnapshots.visitId))
    .leftJoin(itemNameMatches, eq(itemNameMatches.nameRaw, priceRecords.itemNameRaw))
    .leftJoin(maps, eq(maps.id, shopVisits.mapId))
    .where(and(forSale, recent))
    .orderBy(listingItemId, unitPrice, desc(shopSnapshots.capturedAt));

  const countsById = new Map(counts.map((row) => [row.itemId, row]));
  const cheapestById = new Map(cheapest.map((row) => [row.itemId, row]));
  return watched.map((watch) => {
    const c = countsById.get(watch.itemId);
    const low = cheapestById.get(watch.itemId);
    return {
      ...watch,
      asking: { count: c?.count ?? 0, sellers: c?.sellers ?? 0, lastSeen: c?.lastSeen ?? null },
      cheapest: low
        ? {
            unitPrice: low.unitPrice,
            price: low.price!, // the WHERE keeps only priced listings
            bundleSize: low.bundleSize,
            seller: low.seller,
            shopTitle: low.shopTitle,
            mapName: low.mapName,
            channel: low.channel,
            at: low.at,
          }
        : null,
    };
  });
}
