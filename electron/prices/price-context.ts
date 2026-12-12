import { and, inArray, isNotNull } from 'drizzle-orm';
import type { ItemRef, PriceContext } from '../../shared/types.js';
import { getDb, query } from '../db/db.js';
import { groupedListings, ofItemsSql } from './listing-groups.js';
import { items } from '../db/schema.js';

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
// visit except `excludeVisitId` (the shop being judged). With `sold`, its sold listings instead.
// An item comes back with zero listings when there are none. Grouped like the Prices view: by
// the item (tooltip first, then the name's match), or by raw name for listings with no item.
// Prices far off the rest (outliers.ts) still count as listings, but are left out of
// unitPrices, so the scan panel's arrows and Inventory's suggestions go by the same prices as
// the Prices view.
export async function getPriceContext(
  refs: ItemRef[],
  excludeVisitId: number | null,
  days = 7,
  sold = false,
): Promise<PriceContext[]> {
  if (refs.length === 0) return [];
  const ids = refs.flatMap((ref) => (ref.itemId !== null ? [ref.itemId] : []));
  const names = refs.flatMap((ref) => (ref.itemId === null ? [ref.name] : []));
  const where = `${ofItemsSql('$1', '$2')}
                 AND p.sold_out = $4
                 AND ($5::int IS NULL OR v.id <> $5)
                 AND s.captured_at >= now() - make_interval(days => $3)`;
  const { rows: groups } = await query<{
    item_id: number | null;
    name: string;
    count: number;
    sellers: number;
    last_seen: Date | null;
    unit_prices: number[];
    far_below: number | null;
  }>(
    `WITH l AS (${groupedListings('$3', where)})
     SELECT item_id, name,
            count(*)::int                                                AS count,
            count(DISTINCT seller_name)::int                             AS sellers,
            max(captured_at)                                             AS last_seen,
            coalesce(array_agg(unit ORDER BY unit) FILTER (WHERE NOT far), '{}') AS unit_prices,
            min(unit) FILTER (WHERE far_low)                             AS far_below
     FROM l
     GROUP BY item_id, name`,
    [ids, names, days, sold, excludeVisitId],
  );
  const rows = groups.map((row) => ({
    itemId: row.item_id,
    name: row.name,
    count: row.count,
    sellers: row.sellers,
    lastSeen: row.last_seen,
    unitPrices: row.unit_prices,
    farBelow: row.far_below,
  }));

  const found = new Map(
    rows.map((row) => [row.itemId !== null ? `item:${row.itemId}` : `name:${row.name}`, row]),
  );
  const npcPrices = await getNpcPrices(
    refs.flatMap((ref) => (ref.itemId !== null ? [ref.itemId] : [])),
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
      farBelow: row?.farBelow ?? null,
      npcPrice: ref.itemId !== null ? (npcPrices.get(ref.itemId) ?? null) : null,
    };
  });
}

// What an NPC pays for each of these items, by item id; items without a price are left out.
// The scan panel, the item card and the Watchlist all read it from here.
export async function getNpcPrices(itemIds: number[]): Promise<Map<number, number>> {
  const ids = [...new Set(itemIds)];
  if (ids.length === 0) return new Map();
  const rows = await getDb()
    .select({ id: items.id, npcPrice: items.npcPrice })
    .from(items)
    .where(and(inArray(items.id, ids), isNotNull(items.npcPrice)));
  return new Map(rows.map((row) => [row.id, row.npcPrice!]));
}
