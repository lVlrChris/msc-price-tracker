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
  or,
  sql,
} from 'drizzle-orm';
import type { ItemRef, PriceContext } from '../shared/types.js';
import { getDb } from './db.js';
import { itemNameMatches, priceRecords, shopSnapshots, shopVisits } from './schema.js';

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

// Is `value` a list of ItemRefs? Checked before querying.
export function isItemRefList(value: unknown, maxItems = 50): value is ItemRef[] {
  return Array.isArray(value) && value.length <= maxItems && value.every(isItemRef);
}

// For each item, its for-sale listings over the last `days` days, per unit, from every shop
// visit except `excludeVisitId` (the shop being judged). An item comes back with zero
// listings when there are none. Grouped like Lookup: by the item (tooltip first, then the
// name's match), or by raw name for listings with no item.
export async function getPriceContext(
  refs: ItemRef[],
  excludeVisitId: number | null,
  days = 7,
): Promise<PriceContext[]> {
  if (refs.length === 0) return [];
  const itemId = sql<number | null>`coalesce(${priceRecords.itemId}, ${itemNameMatches.itemId})`;
  const rawName = sql<
    string | null
  >`case when ${itemId} is null then ${priceRecords.itemNameRaw} end`;
  // float8, so 100 Elixirs for 500,001 is 5,000.01 each rather than rounded down.
  const unitPrice = sql`(${priceRecords.price}::float8 / coalesce(${priceRecords.bundleSize}, 1))`;

  const ids = refs.flatMap((ref) => (ref.itemId !== null ? [ref.itemId] : []));
  const names = refs.flatMap((ref) => (ref.itemId === null ? [ref.name] : []));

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
        eq(priceRecords.soldOut, false),
        gte(shopSnapshots.capturedAt, sql`now() - make_interval(days => ${days})`),
        excludeVisitId !== null ? ne(shopSnapshots.visitId, excludeVisitId) : undefined,
        // `undefined` drops out of and()/or(), so an empty list adds no condition.
        or(
          ids.length > 0 ? inArray(itemId, ids) : undefined,
          names.length > 0
            ? and(isNull(itemId), inArray(priceRecords.itemNameRaw, names))
            : undefined,
        ),
      ),
    )
    .groupBy(itemId, rawName);

  const found = new Map(
    rows.map((row) => [row.itemId !== null ? `item:${row.itemId}` : `name:${row.name}`, row]),
  );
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
    };
  });
}
