import { and, count, desc, eq, gte, isNotNull, sql } from 'drizzle-orm';
import type { ItemListing, ItemRef, ListingVisit } from '../shared/types.js';
import { getDb } from './db.js';
import { ofItems } from './item-group.js';
import { itemNameMatches, priceRecords, shopSnapshots, shopVisits } from './schema.js';

// Every listing of one item over the last `days` days, newest first, with where it was
// seen: for the item screen's listings table. Capped, so a common item can't send
// thousands of rows to the window.
export async function getItemListings(
  item: ItemRef,
  days: number,
  limit = 500,
): Promise<ItemListing[]> {
  return getDb()
    .select({
      id: priceRecords.id,
      price: sql<number>`${priceRecords.price}`, // never null: filtered below
      bundle: priceRecords.bundleSize,
      soldOut: priceRecords.soldOut,
      confidence: priceRecords.ocrConfidence,
      rawPrice: priceRecords.rawPriceText,
      nameRaw: priceRecords.itemNameRaw,
      // How the name became the item: a tooltip on this listing beats the name's match.
      nameSource: sql<ItemListing['nameSource']>`case when ${priceRecords.itemId} is not null
        then 'tooltip' else ${itemNameMatches.method} end`,
      seenAt: shopSnapshots.capturedAt,
      seller: shopVisits.sellerName,
      shopTitle: shopVisits.shopTitle,
      sessionId: shopVisits.sessionId,
      visitId: shopVisits.id,
    })
    .from(priceRecords)
    .innerJoin(shopSnapshots, eq(shopSnapshots.id, priceRecords.snapshotId))
    .innerJoin(shopVisits, eq(shopVisits.id, shopSnapshots.visitId))
    .leftJoin(itemNameMatches, eq(itemNameMatches.nameRaw, priceRecords.itemNameRaw))
    .where(
      and(
        isNotNull(priceRecords.price),
        gte(shopSnapshots.capturedAt, sql`now() - make_interval(days => ${days})`),
        ofItems([item]),
      ),
    )
    .orderBy(desc(shopSnapshots.capturedAt), desc(priceRecords.id))
    .limit(limit);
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
