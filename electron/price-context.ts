import {
  and,
  count,
  countDistinct,
  eq,
  gte,
  inArray,
  isNotNull,
  isNull,
  max,
  ne,
  sql,
} from 'drizzle-orm';
import type { ItemRef, PriceContext } from '../shared/types.js';
import { getDb } from './db.js';
import { listingItemId, listingRawName, ofItems, pricedBundle } from './item-group.js';
import { itemNameMatches, items, priceRecords, shopSnapshots, shopVisits } from './schema.js';

// Is `value` an ItemRef, as the renderer sends it? Checked before using it.
export function isItemRef(value: unknown): value is ItemRef {
  if (typeof value !== 'object' || value === null) return false;
  const { itemId, name } = value as Record<string, unknown>;
  return (
    (itemId === null || Number.isInteger(itemId)) &&
    typeof name === 'string' &&
    name.length > 0 &&
    name.length <= 200
  );
}

// For each item, its for-sale listings over the last `days` days, per unit, from every shop
// visit except `excludeVisitId` (the shop being judged). With `sold`, its sold listings instead. An item comes back with zero
// listings when there are none. Grouped like the Prices view: by the item (tooltip first, then the
// name's match), or by raw name for listings with no item.
export async function getPriceContext(
  refs: ItemRef[],
  excludeVisitId: number | null,
  days = 7,
  sold = false,
): Promise<PriceContext[]> {
  if (refs.length === 0) return [];
  const itemId = listingItemId;
  const rawName = listingRawName;
  // float8, so 100 Elixirs for 500,001 is 5,000.01 each rather than rounded down. A star stack: whole.
  const unitPrice = sql`(${priceRecords.price}::float8 / ${pricedBundle})`;

  const rows = await getDb()
    .select({
      itemId,
      name: rawName,
      count: count(),
      sellers: countDistinct(shopVisits.sellerName),
      lastSeen: max(shopSnapshots.capturedAt),
      unitPrices: sql<number[]>`array_agg(${unitPrice} order by ${unitPrice})`,
    })
    .from(priceRecords)
    .innerJoin(shopSnapshots, eq(shopSnapshots.id, priceRecords.snapshotId))
    .innerJoin(shopVisits, eq(shopVisits.id, shopSnapshots.visitId))
    .leftJoin(itemNameMatches, eq(itemNameMatches.nameRaw, priceRecords.itemNameRaw))
    .where(
      and(
        isNotNull(priceRecords.price),
        isNull(priceRecords.excludedAt), // left out of the prices by you
        eq(priceRecords.soldOut, sold),
        gte(shopSnapshots.capturedAt, sql`now() - make_interval(days => ${days})`),
        excludeVisitId !== null ? ne(shopSnapshots.visitId, excludeVisitId) : undefined,
        ofItems(refs),
      ),
    )
    .groupBy(itemId, rawName);

  const found = new Map(
    rows.map((row) => [row.itemId !== null ? `item:${row.itemId}` : `name:${row.name}`, row]),
  );
  const npcPrices = await getNpcPrices(refs);
  return refs.map((ref) => {
    const row = found.get(ref.itemId !== null ? `item:${ref.itemId}` : `name:${ref.name}`);
    return {
      itemId: ref.itemId,
      name: ref.name,
      asking: {
        count: row?.count ?? 0,
        sellers: row?.sellers ?? 0,
        lastSeen: row?.lastSeen ?? null,
      },
      unitPrices: row?.unitPrices ?? [],
      npcPrice: ref.itemId !== null ? (npcPrices.get(ref.itemId) ?? null) : null,
    };
  });
}

// What an NPC pays for each of these items, by item id; items without a price are left out.
async function getNpcPrices(refs: ItemRef[]): Promise<Map<number, number>> {
  const ids = [...new Set(refs.flatMap((ref) => (ref.itemId !== null ? [ref.itemId] : [])))];
  if (ids.length === 0) return new Map();
  const rows = await getDb()
    .select({ id: items.id, npcPrice: items.npcPrice })
    .from(items)
    .where(and(inArray(items.id, ids), isNotNull(items.npcPrice)));
  return new Map(rows.map((row) => [row.id, row.npcPrice!]));
}
