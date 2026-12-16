import type {
  DataSummary,
  ItemFigures,
  ItemOverview,
  ItemRef,
  ItemSummary,
  PriceFigures,
  UnidentifiedName,
} from '../../shared/types.js';
import { query } from '../db/db.js';
import { getCandidatesOf } from '../catalog/item-matching.js';
import { groupedListings, ITEM_ID } from './listing-groups.js';
import { getNpcPrices } from './price-context.js';

// In a LIKE pattern, % and _ are wildcards and \ escapes them. Escape all three in
// user input, so searching for "100%" looks for those characters literally.
export function escapeLike(text: string): string {
  return text.replace(/[\\%_]/g, (char) => `\\${char}`);
}

// PriceFigures per group, as columns, in prices each. percentile_cont(0.5) is the median. "Last known"
// takes the day before the group was last seen, so one odd listing doesn't decide it.
// Every price leaves out the far ones (electron/prices/outliers.ts); the counts keep them, since
// they're still listings.
const FIGURES = `
  count(*) FILTER (WHERE l.recent AND NOT l.sold_out)::int                       AS asking_count,
  count(DISTINCT l.seller_name) FILTER (WHERE l.recent AND NOT l.sold_out)::int  AS asking_sellers,
  max(l.last_asking_at)                                                          AS asking_last_seen,
  bool_or(l.stack)                                                               AS stacked,
  min(l.unit) FILTER (WHERE l.recent AND NOT l.sold_out AND NOT l.far)           AS lowest_asking,
  percentile_cont(0.5) WITHIN GROUP (ORDER BY l.unit)
    FILTER (WHERE l.recent AND NOT l.sold_out AND NOT l.far)                     AS median_asking,
  count(*) FILTER (WHERE l.recent AND l.sold_out)::int                           AS sold_count,
  count(DISTINCT l.seller_name) FILTER (WHERE l.recent AND l.sold_out)::int      AS sold_sellers,
  max(l.last_sold_at)                                                            AS sold_last_seen,
  percentile_cont(0.5) WITHIN GROUP (ORDER BY l.unit)
    FILTER (WHERE l.recent AND l.sold_out AND NOT l.far)                         AS median_sold,
  min(l.unit)
    FILTER (WHERE NOT l.sold_out AND NOT l.far
                    AND l.captured_at > l.last_asking_at - interval '1 day')              AS last_asking_price,
  percentile_cont(0.5) WITHIN GROUP (ORDER BY l.unit)
    FILTER (WHERE l.sold_out AND NOT l.far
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

// The price figures of these items, for what loot is worth (training:loot-figures). An item no shop
// listed still comes back, with what an NPC pays.
export async function getItemFigures(itemIds: number[], days = 7): Promise<ItemFigures[]> {
  const ids = [...new Set(itemIds)];
  if (ids.length === 0) return [];
  const [{ rows }, npcPrices] = await Promise.all([
    query<FiguresRow & { item_id: number }>(
      `WITH l AS (${groupedListings('$2', `${ITEM_ID} = ANY($1::int[])`)})
       SELECT l.item_id, ${FIGURES} FROM l GROUP BY l.item_id`,
      [ids, days],
    ),
    getNpcPrices(ids),
  ]);
  const figures = new Map(rows.map((row) => [row.item_id, toFigures(row)]));
  return ids.map((itemId) => ({
    itemId,
    figures: figures.get(itemId) ?? null,
    npcPrice: npcPrices.get(itemId) ?? null,
  }));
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
  const { rows } = await query<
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
     ORDER BY score DESC NULLS LAST, last_seen DESC, name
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
// user's time zone, far prices left out. Oldest first, null for a day with no listings.
async function getTrends(itemIds: number[], days: number): Promise<Map<number, (number | null)[]>> {
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const { rows } = await query<{ item_id: number; days_ago: number; median: number }>(
    `WITH l AS (${groupedListings('$3', `${ITEM_ID} = ANY($1::int[])`)}),
     d AS (SELECT l.item_id, l.unit,
                  (now() AT TIME ZONE $2)::date - (l.captured_at AT TIME ZONE $2)::date AS days_ago
           FROM l
           WHERE l.recent AND NOT l.sold_out AND NOT l.far)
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
  // IS NOT DISTINCT FROM is = that also counts null as equal to null.
  const ofItem = `${ITEM_ID} IS NOT DISTINCT FROM $1::int
                  AND ($1::int IS NOT NULL OR p.item_name_raw = $2)
                  AND p.price IS NOT NULL
                  AND p.excluded_at IS NULL`;

  // The queries don't depend on each other, so they're sent together. The database has
  // one connection, so they still run one after another.
  const [summary, daily, sold, npcPrices] = await Promise.all([
    // Without GROUP BY, the aggregates cover every listing the WHERE kept: one row.
    query<FiguresRow & { days_seen: number; left_out: number }>(
      `WITH l AS (${groupedListings('$3', ofItem)})
       SELECT count(DISTINCT date_trunc('day', l.captured_at, $4)) FILTER (WHERE l.recent)::int AS days_seen,
              count(*) FILTER (WHERE l.recent AND l.far)::int AS left_out,
              ${FIGURES}
       FROM l`,
      [item.itemId, item.name, days, timeZone],
    ),

    // percentile_cont(0.5) is the median: half the listings that day (or hour) were cheaper.
    // Far prices are left out, as from every figure, so one 15,000 for a 330 ore doesn't
    // stretch the chart.
    query<{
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
       WHERE l.recent AND NOT l.sold_out AND NOT l.far
       GROUP BY 1 ORDER BY 1`,
      [item.itemId, item.name, days, timeZone, bucket],
    ),

    // Sold listings as coins, far ones left out the same way.
    query<{ at: Date; price: number }>(
      `WITH l AS (${groupedListings('$3', ofItem)})
       SELECT l.captured_at AS at, l.unit AS price
       FROM l
       WHERE l.recent AND l.sold_out AND NOT l.far
       ORDER BY l.captured_at, l.unit`,
      [item.itemId, item.name, days],
    ),

    getNpcPrices(item.itemId !== null ? [item.itemId] : []),
  ]);

  const s = summary.rows[0];
  return {
    name: item.name,
    itemId: item.itemId,
    days,
    bucket,
    daysSeen: s.days_seen,
    farCount: s.left_out,
    ...toFigures(s),
    daily: daily.rows.map((d) => ({
      day: d.day,
      low: d.low,
      median: d.median,
      high: d.high,
      count: d.count,
    })),
    soldPrices: sold.rows.map((r) => ({ at: r.at, price: r.price })),
    npcPrice: item.itemId !== null ? (npcPrices.get(item.itemId) ?? null) : null,
  };
}

// The numbers for the data bar at the bottom of the Prices screen.
export async function getDataSummary(): Promise<DataSummary> {
  const { rows } = await query<{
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
