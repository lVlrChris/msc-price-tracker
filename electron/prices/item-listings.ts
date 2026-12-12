import { and, count, desc, eq, gte, isNotNull, sql } from 'drizzle-orm';
import type { ItemListing, ItemRef, ListingVisit } from '../../shared/types.js';
import { getDb, query } from '../db/db.js';
import { ofItems, pricedBundle } from '../catalog/item-group.js';
import { groupedListings, ofItemsSql } from './listing-groups.js';
import { maps, priceRecords, shopSnapshots, shopVisits } from '../db/schema.js';

// Every listing of one item over the last `days` days, newest first, with where it was
// seen: for the item screen's listings table. Excluded ones too, so they can count again. Capped, so a common item can't send
// thousands of rows to the window. Each says whether it's far off the rest (outliers.ts),
// judged against the same week as the figures, so the table shows which ones they left out.
export async function getItemListings(
  item: ItemRef,
  days: number,
  limit = 500,
): Promise<ItemListing[]> {
  const [listings, far] = await Promise.all([
    getDb()
      .select({
        id: priceRecords.id,
        price: sql<number>`${priceRecords.price}`, // never null: filtered below
        bundle: priceRecords.bundleSize,
        pricedBundle,
        soldOut: priceRecords.soldOut,
        confidence: priceRecords.ocrConfidence,
        rawPrice: priceRecords.rawPriceText,
        priceSource: priceRecords.priceSource,
        excluded: sql<boolean>`${priceRecords.excludedAt} is not null`,
        nameRaw: priceRecords.itemNameRaw,
        // How the name became the item, or 'disputed' when its icon left it with none (it's
        // listed under its raw name).
        nameSource: priceRecords.itemSource,
        seenAt: shopSnapshots.capturedAt,
        seller: shopVisits.sellerName,
        shopTitle: shopVisits.shopTitle,
        mapName: sql<string | null>`coalesce(${maps.name}, ${shopVisits.mapNameRaw})`,
        channel: shopVisits.channel,
        sessionId: shopVisits.sessionId,
        visitId: shopVisits.id,
      })
      .from(priceRecords)
      .innerJoin(shopSnapshots, eq(shopSnapshots.id, priceRecords.snapshotId))
      .innerJoin(shopVisits, eq(shopVisits.id, shopSnapshots.visitId))
      .leftJoin(maps, eq(maps.id, shopVisits.mapId))
      .where(
        and(
          isNotNull(priceRecords.price),
          gte(shopSnapshots.capturedAt, sql`now() - make_interval(days => ${days})`),
          ofItems([item]),
        ),
      )
      .orderBy(desc(shopSnapshots.capturedAt), desc(priceRecords.id))
      .limit(limit),
    getFarIds(item, days),
  ]);
  return listings.map((listing) => ({ ...listing, far: far.has(listing.id) }));
}

// The ids of the item's listings over the last `days` days that are far off the rest.
async function getFarIds(item: ItemRef, days: number): Promise<Set<number>> {
  const ids = item.itemId !== null ? [item.itemId] : [];
  const names = item.itemId === null ? [item.name] : [];
  // Ids are bigints, which plain queries give as text (db-worker.ts).
  const { rows } = await query<{ id: string }>(
    `WITH l AS (${groupedListings('$3', ofItemsSql('$1', '$2'))})
     SELECT id FROM l WHERE recent AND far`,
    [ids, names, days],
  );
  return new Set(rows.map((row) => Number(row.id)));
}

// The shop visit a listing was read in, for the listing drawer: how many rows were read
// there, and from when to when. Null if the visit is gone.
export async function getListingVisit(visitId: number): Promise<ListingVisit | null> {
  const [visit] = await getDb()
    .select({
      rows: count(priceRecords.id),
      startedAt: shopVisits.startedAt,
      lastSeenAt: shopVisits.lastSeenAt,
    })
    .from(shopVisits)
    .leftJoin(shopSnapshots, eq(shopSnapshots.visitId, shopVisits.id))
    .leftJoin(priceRecords, eq(priceRecords.snapshotId, shopSnapshots.id))
    .where(eq(shopVisits.id, visitId))
    .groupBy(shopVisits.id);
  return visit ?? null;
}

// Your correction of a misread price line: the price for the whole bundle, and the bundle.
// What OCR read stays in raw_price_text. False if there's no such reading.
export async function correctListing(id: number, price: number, bundle: number): Promise<boolean> {
  const changed = await getDb()
    .update(priceRecords)
    .set({ price, bundleSize: bundle, priceSource: 'manual' })
    .where(eq(priceRecords.id, id))
    .returning({ id: priceRecords.id });
  return changed.length > 0;
}

// Leave a reading out of every price (a misread, a joke price), or let it count again.
// False if there's no such reading.
export async function setListingExcluded(id: number, excluded: boolean): Promise<boolean> {
  const changed = await getDb()
    .update(priceRecords)
    .set({ excludedAt: excluded ? new Date() : null })
    .where(eq(priceRecords.id, id))
    .returning({ id: priceRecords.id });
  return changed.length > 0;
}
