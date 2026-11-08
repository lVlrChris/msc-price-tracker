import type {
  DataSummary,
  ItemOverview,
  ItemRef,
  ItemSummary,
  PriceFigures,
  UnidentifiedName,
} from '../shared/types.js';
import { getPool } from './db.js';
import { getCandidatesOf } from './item-matching.js';
import { RECHARGEABLE_TYPES } from './rechargeable.js';

// In a LIKE pattern, % and _ are wildcards and \ escapes them. Escape all three in
// user input, so searching for "100%" looks for those characters literally.
export function escapeLike(text: string): string {
  return text.replace(/[\\%_]/g, (char) => `\\${char}`);
}

// Every listing with its item: its own (price_records.item_id, from a tooltip or its icon)
// first, else its name's match. Null when neither exists, e.g. a cut-off name that fits
// several items and wasn't hovered yet, or when its icon disputes the name's match.
// The same rule as listingItemId in item-group.ts.
const LISTINGS = `
  FROM price_records p
  JOIN shop_snapshots s ON s.id = p.snapshot_id
  JOIN shop_visits v ON v.id = s.visit_id
  LEFT JOIN item_name_matches m ON m.name_raw = p.item_name_raw`;
const ITEM_ID = `(CASE WHEN p.item_source = 'disputed' THEN NULL
  ELSE coalesce(p.item_id, m.item_id) END)`;

// How many items a listing's price is for: its bundle, but 1 for a throwing star or bullet
// stack, which is one item (rechargeable.ts). The same rule as pricedBundle in item-group.ts.
const BUNDLE = `(CASE WHEN ${ITEM_ID} / 10000 IN (${RECHARGEABLE_TYPES.join(', ')}) THEN 1
  ELSE coalesce(p.bundle_size, 1) END)`;

// What one of a listing costs: 100 Elixirs for 500,000 is 5,000 each. float8, so a price
// that doesn't divide evenly keeps its fraction until it's shown.
const UNIT = `(p.price::float8 / ${BUNDLE})`;

// A price each more than this many times the usual is a placeholder, not an offer. Sellers
// ask 8,888,888,888 for a row they never want sold: their shop can't sell out, so it keeps
// its spot. Placeholders still count as listings, but leave medians and charts alone.
// The same rule as PLACEHOLDER and withoutPlaceholders in src/verdict.ts.
const PLACEHOLDER = 100;

// Every priced listing with its group: the item, or the raw name when there's none.
// `unit` is its price each, `stack` whether it came as more than one.
// `recent` says whether it's in the window; `last_asking_at` and `last_sold_at` are when
// its group was last seen for sale and sold (window functions: the latest over the whole
// group, put on every row). `placeholder` says whether its price is PLACEHOLDER times the
// usual: the lower middle price (percentile_disc(0.5)) of its group's for-sale or sold
// listings in the window, so with [2,999, 8,888,888,888] the usual is 2,999. A price with
// no usual to compare with, or that is alone, isn't one. `days` and `where` are SQL, so
// each query can pass its own parameter numbers.
function groupedListings(days: string, where = 'TRUE'): string {
  return `
    WITH listing AS (
    SELECT ${ITEM_ID} AS item_id, coalesce(i.name, p.item_name_raw) AS name,
           p.item_name_raw, p.name_truncated, p.price, p.sold_out, s.captured_at, v.seller_name,
           ${UNIT} AS unit, ${BUNDLE} > 1 AS stack,
           s.captured_at >= now() - make_interval(days => ${days}) AS recent,
           max(s.captured_at) FILTER (WHERE NOT p.sold_out) OVER grp AS last_asking_at,
           max(s.captured_at) FILTER (WHERE p.sold_out) OVER grp     AS last_sold_at
    ${LISTINGS}
    LEFT JOIN items i ON i.id = ${ITEM_ID}
    WHERE p.price IS NOT NULL AND p.excluded_at IS NULL AND ${where}
    WINDOW grp AS (PARTITION BY ${ITEM_ID}, coalesce(i.name, p.item_name_raw))),
    usual AS (
      SELECT item_id, name, sold_out, percentile_disc(0.5) WITHIN GROUP (ORDER BY unit) AS price
      FROM listing WHERE recent
      GROUP BY item_id, name, sold_out)
    SELECT listing.*, coalesce(listing.unit > usual.price * ${PLACEHOLDER}, false) AS placeholder
    FROM listing
    LEFT JOIN usual ON usual.item_id IS NOT DISTINCT FROM listing.item_id
                   AND usual.name = listing.name AND usual.sold_out = listing.sold_out`;
}

// PriceFigures per group, as columns, in prices each. percentile_cont(0.5) is the median. "Last known"
// takes the day before the group was last seen, so one odd listing doesn't decide it.
// Medians leave placeholders out. The lowest price never is one: a placeholder is only ever
// above the usual.
const FIGURES = `
  count(*) FILTER (WHERE l.recent AND NOT l.sold_out)::int                       AS asking_count,
  count(DISTINCT l.seller_name) FILTER (WHERE l.recent AND NOT l.sold_out)::int  AS asking_sellers,
  max(l.last_asking_at)                                                          AS asking_last_seen,
  bool_or(l.stack)                                                               AS stacked,
  min(l.unit) FILTER (WHERE l.recent AND NOT l.sold_out)                        AS lowest_asking,
  percentile_cont(0.5) WITHIN GROUP (ORDER BY l.unit)
    FILTER (WHERE l.recent AND NOT l.sold_out AND NOT l.placeholder)             AS median_asking,
  count(*) FILTER (WHERE l.recent AND l.sold_out)::int                           AS sold_count,
  count(DISTINCT l.seller_name) FILTER (WHERE l.recent AND l.sold_out)::int      AS sold_sellers,
  max(l.last_sold_at)                                                            AS sold_last_seen,
  percentile_cont(0.5) WITHIN GROUP (ORDER BY l.unit)
    FILTER (WHERE l.recent AND l.sold_out AND NOT l.placeholder)                 AS median_sold,
  min(l.unit)
    FILTER (WHERE NOT l.sold_out AND l.captured_at > l.last_asking_at - interval '1 day') AS last_asking_price,
  percentile_cont(0.5) WITHIN GROUP (ORDER BY l.unit)
    FILTER (WHERE l.sold_out AND NOT l.placeholder
                    AND l.captured_at > l.last_sold_at - interval '1 day')                AS last_sold_price`;

type FiguresRow = {
  asking_count: number;
  asking_sellers: number;
  asking_last_seen: Date | null;
  stacked: boolean;
  lowest_asking: number | null;
  median_asking: number | null;
  sold_count: number;
  sold_sellers: number;
  sold_last_seen: Date | null;
  median_sold: number | null;
  last_asking_price: number | null;
  last_sold_price: number | null;
};

function toFigures(r: FiguresRow): PriceFigures {
  let lastKnown: PriceFigures['lastKnown'] = null;
  if (r.last_asking_price !== null && r.asking_last_seen !== null) {
    lastKnown = { price: r.last_asking_price, at: r.asking_last_seen, sold: false };
  } else if (r.last_sold_price !== null && r.sold_last_seen !== null) {
    lastKnown = { price: r.last_sold_price, at: r.sold_last_seen, sold: true };
  }
  return {
    asking: { count: r.asking_count, sellers: r.asking_sellers, lastSeen: r.asking_last_seen },
    sales: { count: r.sold_count, sellers: r.sold_sellers, lastSeen: r.sold_last_seen },
    // Prices each can be fractions; the screens round them with roundMesos.
    lowestAsking: r.lowest_asking,
    medianAsking: r.median_asking,
    medianSold: r.median_sold,
    lastKnown,
    stacked: r.stacked,
  };
}

// How close a name must come to a search to be found without containing it, from 0
// (nothing in common) to 1 (the search fits it perfectly). pg_trgm's word_similarity
// compares their three-letter pieces, ignoring case and punctuation: "jr neki skin"
// scores 0.69 against "Jr. Necki Skin", and at most 0.44 against any other item.
export const MIN_SIMILARITY = 0.6;

// The Prices list: one line per item, recent ones when search is null, otherwise those whose
// item name or scanned name contains it or comes close to it, closest first. `days` is the
// window for the figures.
export function listItems(search: string | null, limit = 200, days = 7): Promise<ItemSummary[]> {
  return listGroups('l.item_id IS NOT NULL', search, limit, days);
}

// One line per raw name for listings without an item, like listItems finds them, with how
// many items each could be.
export async function listUnidentified(
  search: string | null,
  limit = 100,
  days = 7,
): Promise<UnidentifiedName[]> {
  const [candidatesOf, names] = await Promise.all([
    getCandidatesOf(),
    listGroups('l.item_id IS NULL', search, limit, days),
  ]);
  return names.map((name) => ({ ...name, candidates: candidatesOf(name.name).length }));
}

// `scope` is SQL, one of the two conditions above: never built from input.
async function listGroups(
  scope: string,
  search: string | null,
  limit: number,
  days: number,
): Promise<ItemSummary[]> {
  const pattern = search ? `%${escapeLike(search)}%` : null;
  const { rows } = await getPool().query<
    FiguresRow & { item_id: number | null; name: string; last_seen: Date; truncated: boolean }
  >(
    // Grouping by the item and the shown name gives one group per item (its name is
    // the same on every row) and one per raw name where the item is null.
    // Containing the search still counts, so one typed letter finds names with it:
    // that's too few letters for a trigram to match. `score` is null without a search.
    `WITH l AS (${groupedListings('$3')}),
     g AS (
       SELECT l.item_id, l.name,
              max(l.captured_at)                              AS last_seen,
              l.item_id IS NULL AND bool_or(l.name_truncated) AS truncated,
              l.name ILIKE $4 OR bool_or(l.item_name_raw ILIKE $4) AS contains,
              greatest(word_similarity($1, l.name),
                       max(word_similarity($1, l.item_name_raw))) AS score,
              ${FIGURES}
       FROM l
       WHERE ${scope}
       GROUP BY l.item_id, l.name)
     SELECT * FROM g
     WHERE $1::text IS NULL OR contains OR score >= $5
     ORDER BY score DESC NULLS LAST, last_seen DESC
     LIMIT $2`,
    [search, limit, days, pattern, MIN_SIMILARITY],
  );
  const trends = await getTrends(
    rows.flatMap((r) => (r.item_id === null ? [] : [r.item_id])),
    days,
  );
  return rows.map((r) => ({
    itemId: r.item_id,
    name: r.name,
    lastSeen: r.last_seen,
    truncated: r.truncated,
    trend: (r.item_id !== null && trends.get(r.item_id)) || [],
    ...toFigures(r),
  }));
}

// The typical for-sale price of each item on each of the last `days` calendar days, in the
// user's time zone, placeholders left out. Oldest first, null for a day with no listings.
async function getTrends(itemIds: number[], days: number): Promise<Map<number, (number | null)[]>> {
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const { rows } = await getPool().query<{ item_id: number; days_ago: number; median: number }>(
    `WITH l AS (${groupedListings('$3', `${ITEM_ID} = ANY($1::int[])`)}),
     d AS (SELECT l.item_id, l.unit,
                  (now() AT TIME ZONE $2)::date - (l.captured_at AT TIME ZONE $2)::date AS days_ago
           FROM l
           WHERE l.recent AND NOT l.sold_out AND NOT l.placeholder)
     SELECT d.item_id, d.days_ago, percentile_cont(0.5) WITHIN GROUP (ORDER BY d.unit) AS median
     FROM d
     WHERE d.days_ago < $3
     GROUP BY 1, 2`,
    [itemIds, timeZone, days],
  );
  const trends = new Map<number, (number | null)[]>();
  for (const id of itemIds) trends.set(id, Array<number | null>(days).fill(null));
  for (const row of rows) trends.get(row.item_id)![days - 1 - row.days_ago] = row.median;
  return trends;
}

// One item over the last `days` days: headline numbers, the for-sale price per day (or per
// hour, for the item screen's 24-hour chart), and every sold price. `timeZone` is the
// user's (e.g. "Europe/Amsterdam"), so a "day" is their calendar day rather than the
// database's UTC day.
// `item` is a line from listItems: with an item id, every listing of that item; without,
// the listings under that raw name that have no item.
export async function getItemOverview(
  item: ItemRef,
  days: number,
  timeZone: string,
  bucket: ItemOverview['bucket'] = 'day',
): Promise<ItemOverview> {
  const pool = getPool();
  // IS NOT DISTINCT FROM is = that also counts null as equal to null.
  const ofItem = `${ITEM_ID} IS NOT DISTINCT FROM $1::int
                  AND ($1::int IS NOT NULL OR p.item_name_raw = $2)
                  AND p.price IS NOT NULL
                  AND p.excluded_at IS NULL`;
  const window = `${ofItem} AND s.captured_at >= now() - make_interval(days => $3)`;

  // The three queries don't depend on each other, so they run at once, each on its own
  // connection from the pool: the card waits for the slowest, not for all three in turn.
  const [summary, daily, sold] = await Promise.all([
    // Without GROUP BY, the aggregates cover every listing the WHERE kept: one row.
    pool.query<FiguresRow & { days_seen: number }>(
      `WITH l AS (${groupedListings('$3', ofItem)})
       SELECT count(DISTINCT date_trunc('day', l.captured_at, $4)) FILTER (WHERE l.recent)::int AS days_seen,
              ${FIGURES}
       FROM l`,
      [item.itemId, item.name, days, timeZone],
    ),

    // percentile_cont(0.5) is the median: half the listings that day (or hour) were cheaper.
    // Placeholders are left out, so one 8,888,888,888 doesn't stretch the chart's high.
    pool.query<{
      day: Date;
      low: number;
      median: number;
      high: number;
      count: number;
    }>(
      `WITH l AS (${groupedListings('$3', ofItem)})
       SELECT date_trunc($5, l.captured_at, $4)                        AS day,
              min(l.unit)                                              AS low,
              percentile_cont(0.5) WITHIN GROUP (ORDER BY l.unit)      AS median,
              max(l.unit)                                              AS high,
              count(*)::int                                            AS count
       FROM l
       WHERE l.recent AND NOT l.sold_out AND NOT l.placeholder
       GROUP BY 1 ORDER BY 1`,
      [item.itemId, item.name, days, timeZone, bucket],
    ),

    pool.query<{ at: Date; price: number }>(
      `SELECT s.captured_at AS at, ${UNIT} AS price
       ${LISTINGS}
       WHERE ${window} AND p.sold_out
       ORDER BY s.captured_at`,
      [item.itemId, item.name, days],
    ),
  ]);

  const s = summary.rows[0];
  return {
    name: item.name,
    itemId: item.itemId,
    days,
    bucket,
    daysSeen: s.days_seen,
    ...toFigures(s),
    daily: daily.rows.map((d) => ({
      day: d.day,
      low: d.low,
      median: d.median,
      high: d.high,
      count: d.count,
    })),
    soldPrices: sold.rows.map((r) => ({ at: r.at, price: r.price })),
  };
}

// The numbers for the data bar at the bottom of the Prices screen.
export async function getDataSummary(): Promise<DataSummary> {
  const { rows } = await getPool().query<{
    listings: number;
    shops: number;
    last_scan: Date | null;
  }>(
    `SELECT (SELECT count(*) FROM price_records WHERE price IS NOT NULL)::int AS listings,
            (SELECT count(DISTINCT seller_name) FROM shop_visits)::int    AS shops,
            (SELECT max(last_seen_at) FROM shop_visits)                   AS last_scan`,
  );
  const r = rows[0];
  return { listings: r.listings, shops: r.shops, lastScan: r.last_scan };
}
