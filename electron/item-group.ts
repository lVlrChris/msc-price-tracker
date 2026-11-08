import { and, inArray, isNull, or, sql, type SQL } from 'drizzle-orm';
import type { ItemRef } from '../shared/types.js';
import { RECHARGEABLE_TYPES } from './rechargeable.js';
import { itemNameMatches, priceRecords } from './schema.js';

// Which listings belong to an item, the way the Prices view groups them, for Drizzle queries that
// join price_records with a left join on item_name_matches.

// A listing's item: its own (from its tooltip or its icon) first, else its name's match.
// Null when neither exists, e.g. a cut-off name that fits several items and wasn't hovered
// yet, or when its icon disputes the name's match. The same rule as ITEM_ID in prices.ts.
export const listingItemId = sql<number | null>`(case when ${priceRecords.itemSource} = 'disputed'
  then null else coalesce(${priceRecords.itemId}, ${itemNameMatches.itemId}) end)`;

// How many items a listing's price is for: its bundle, but 1 for a throwing star or bullet stack,
// which is one item (rechargeable.ts). The same rule as BUNDLE in prices.ts.
export const pricedBundle = sql<number>`(case when ${listingItemId} / 10000 in (${sql.raw(RECHARGEABLE_TYPES.join(', '))})
  then 1 else coalesce(${priceRecords.bundleSize}, 1) end)`;

// The raw name, only for listings without an item: those group by it.
export const listingRawName = sql<
  string | null
>`case when ${listingItemId} is null then ${priceRecords.itemNameRaw} end`;

// Listings of any of these items: by item id, or by raw name for an ItemRef without one.
// `undefined` for no items, which and() leaves out.
export function ofItems(refs: ItemRef[]): SQL | undefined {
  const ids = refs.flatMap((ref) => (ref.itemId !== null ? [ref.itemId] : []));
  const names = refs.flatMap((ref) => (ref.itemId === null ? [ref.name] : []));
  // `undefined` drops out of and()/or(), so an empty list adds no condition.
  return or(
    ids.length > 0 ? inArray(listingItemId, ids) : undefined,
    names.length > 0
      ? and(isNull(listingItemId), inArray(priceRecords.itemNameRaw, names))
      : undefined,
  );
}
