import { and, desc, eq, gte, isNotNull, sql } from 'drizzle-orm';
import type { ItemListing, ItemRef } from '../shared/types.js';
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
