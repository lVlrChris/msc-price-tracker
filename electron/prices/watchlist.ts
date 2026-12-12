import { and, asc, eq, inArray, isNotNull, isNull, max, sql } from 'drizzle-orm';
import type { Watch, WatchChanges, WatchedItem, WatchlistEntry } from '../../shared/types.js';
import { getDb, query } from '../db/db.js';
import { listingItemId } from '../catalog/item-group.js';
import { groupedListings, ITEM_ID } from './listing-groups.js';
import { getNpcPrices } from './price-context.js';
import { items, priceRecords, shopSnapshots, shopVisits, watchlist } from '../db/schema.js';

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
  return (
    getDb()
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
      // lower(): the database sorts text by byte (collation C), which puts every capital first.
      .orderBy(sql`lower(${items.name})`, asc(items.name))
  );
}

// Every watched item with where it stands over the last `days` days: how many for-sale
// listings and sellers (for Low data), and the cheapest listing per unit with its shop.
// Listings belong to an item the way the Prices view groups them (listingItemId).
export async function getWatchlistOverview(days = 7): Promise<WatchlistEntry[]> {
  const watched = await listWatchlist();
  if (watched.length === 0) return [];
  const ids = watched.map((w) => w.itemId);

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
    .where(forSale)
    .groupBy(listingItemId);

  // DISTINCT ON keeps the first row per item in the ORDER BY: the lowest unit price, and
  // of equal prices the most recent sighting. Prices far off the rest (outliers.ts) are left
  // out, as from the Prices view's cheapest asking price.
  const { rows: cheapest } = await query<{
    item_id: number;
    unit: number;
    price: number;
    priced_bundle: number;
    seller_name: string;
    shop_title: string;
    map_name: string | null;
    channel: number | null;
    captured_at: Date;
  }>(
    `WITH l AS (${groupedListings('$2', `${ITEM_ID} = ANY($1::int[]) AND NOT p.sold_out`)})
     SELECT DISTINCT ON (item_id)
            item_id, unit, price::float8 AS price, priced_bundle, seller_name, shop_title,
            map_name, channel,
            captured_at
     FROM l
     WHERE recent AND NOT far
     ORDER BY item_id, unit, captured_at DESC`,
    [ids, days],
  );

  const npcPrices = await getNpcPrices(ids);

  const countsById = new Map(counts.map((row) => [row.itemId, row]));
  const cheapestById = new Map(cheapest.map((row) => [row.item_id, row]));
  return watched.map((watch) => {
    const c = countsById.get(watch.itemId);
    const low = cheapestById.get(watch.itemId);
    return {
      ...watch,
      asking: { count: c?.count ?? 0, sellers: c?.sellers ?? 0, lastSeen: c?.lastSeen ?? null },
      cheapest: low
        ? {
            unitPrice: low.unit,
            price: low.price,
            // Null for a single item, and for a star stack, which is one.
            bundleSize: low.priced_bundle > 1 ? low.priced_bundle : null,
            seller: low.seller_name,
            shopTitle: low.shop_title,
            mapName: low.map_name,
            channel: low.channel,
            at: low.captured_at,
          }
        : null,
      npcPrice: npcPrices.get(watch.itemId) ?? null,
    };
  });
}
