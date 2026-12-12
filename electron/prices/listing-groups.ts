import { farListings } from './outliers.js';
import { RECHARGEABLE_TYPES } from '../catalog/rechargeable.js';

// Listings grouped the way the Prices view groups them, with which prices are far off the rest,
// as plain SQL. Every query that gives a price builds on groupedListings: the Prices list and
// item card (prices.ts), the scan panel's and Inventory's price context (price-context.ts), the
// Watchlist (watchlist.ts) and the listings table (item-listings.ts). So they all leave the same
// listings out.

// Every listing with its item, saved with it (schema.ts). Null when it has none, e.g. a cut-off
// name that fits several items and wasn't hovered yet, or when its icon disputes the name's
// match. The same rule as listingItemId in item-group.ts.
const LISTINGS = `
  FROM price_records p
  JOIN shop_snapshots s ON s.id = p.snapshot_id
  JOIN shop_visits v ON v.id = s.visit_id`;
export const ITEM_ID = 'p.item_id';

// How many items a listing's price is for: its bundle, but 1 for a throwing star or bullet
// stack, which is one item (rechargeable.ts). The same rule as pricedBundle in item-group.ts.
const BUNDLE = `(CASE WHEN ${ITEM_ID} / 10000 IN (${RECHARGEABLE_TYPES.join(', ')}) THEN 1
  ELSE coalesce(p.bundle_size, 1) END)`;

// What one of a listing costs: 100 Elixirs for 500,000 is 5,000 each. float8, so a price
// that doesn't divide evenly keeps its fraction until it's shown.
const UNIT = `(p.price::float8 / ${BUNDLE})`;

// Listings of these items: by id (an int[] parameter), or by raw name (a text[] one) for
// listings with no item. `ids` and `names` are parameter numbers like '$1'.
export const ofItemsSql = (ids: string, names: string) =>
  `(${ITEM_ID} = ANY(${ids}::int[]) OR (${ITEM_ID} IS NULL AND p.item_name_raw = ANY(${names}::text[])))`;

// Every priced listing with its group: the item, or the raw name when there's none.
// `unit` is its price each, `priced_bundle` how many that price is for, `stack` whether it came
// as more than one. `recent` says whether it's in the window; `last_asking_at` and
// `last_sold_at` are when its group was last seen for sale and sold (window functions: the
// latest over the whole group, put on every row). `far` says whether its price is far off the
// rest of its group's for-sale or sold listings in the window (outliers.ts), `far_low` that
// it's below them. Readings you left out are gone already. `days` and `where` are SQL, so
// each query can pass its own parameter numbers.
export function groupedListings(days: string, where = 'TRUE'): string {
  return `
    WITH listing AS (
    SELECT p.id, ${ITEM_ID} AS item_id, coalesce(i.name, p.item_name_raw) AS name,
           p.item_name_raw, p.name_truncated, p.price, p.sold_out, s.captured_at,
           v.id AS visit_id, v.seller_name, v.shop_title, v.channel,
           coalesce(m.name, v.map_name_raw) AS map_name,
           ${UNIT} AS unit, ${BUNDLE} AS priced_bundle, ${BUNDLE} > 1 AS stack,
           s.captured_at >= now() - make_interval(days => ${days}) AS recent,
           max(s.captured_at) FILTER (WHERE NOT p.sold_out) OVER grp AS last_asking_at,
           max(s.captured_at) FILTER (WHERE p.sold_out) OVER grp     AS last_sold_at
    ${LISTINGS}
    LEFT JOIN items i ON i.id = ${ITEM_ID}
    LEFT JOIN maps m ON m.id = v.map_id
    WHERE p.price IS NOT NULL AND p.excluded_at IS NULL AND ${where}
    WINDOW grp AS (PARTITION BY ${ITEM_ID}, coalesce(i.name, p.item_name_raw))),
    ${farListings('listing', 'flagged')}
    SELECT * FROM flagged`;
}
