import type {
  DataCounts,
  DataSummary,
  ItemOverview,
  ItemRef,
  ItemSummary,
} from '../shared/types.js';
import { getPool } from './db.js';

// In a LIKE pattern, % and _ are wildcards and \ escapes them. Escape all three in
// user input, so searching for "100%" looks for those characters literally.
export function escapeLike(text: string): string {
  return text.replace(/[\\%_]/g, (char) => `\\${char}`);
}

// Every listing with its item: the one a tooltip identified (price_records.item_id)
// first, else its name's match. Null when neither exists, e.g. a cut-off name that fits
// several items and wasn't hovered yet.
const LISTINGS = `
  FROM price_records p
  JOIN shop_snapshots s ON s.id = p.snapshot_id
  JOIN shop_visits v ON v.id = s.visit_id
  LEFT JOIN item_name_matches m ON m.name_raw = p.item_name_raw`;
const ITEM_ID = 'coalesce(p.item_id, m.item_id)';

function counts(count: number, sellers: number, lastSeen: Date | null): DataCounts {
  return { count, sellers, lastSeen };
}

// One line per item, and one per raw name for listings without an item: recent ones
// when search is null, otherwise those whose item name or scanned name contains it.
// `days` is the window for the asking and sales counts.
export async function listItems(
  search: string | null,
  limit = 20,
  days = 7,
): Promise<ItemSummary[]> {
  const pattern = search ? `%${escapeLike(search)}%` : null;
  const { rows } = await getPool().query<{
    name: string;
    listings: number;
    sellers: number;
    lowest: number;
    highest: number;
    sold: number;
    last_seen: Date;
    truncated: boolean;
    item_id: number | null;
    asking_count: number;
    asking_sellers: number;
    asking_last_seen: Date | null;
    sold_sellers: number;
    sold_last_seen: Date | null;
    sold_recent: number;
  }>(
    // Grouping by the item and the shown name gives one group per item (its name is
    // the same on every row) and one per raw name where the item is null.
    `WITH listings AS (
       SELECT ${ITEM_ID} AS item_id, p.item_name_raw, p.name_truncated, p.price, p.sold_out,
              s.captured_at, v.seller_name,
              s.captured_at >= now() - make_interval(days => $3) AS recent
       ${LISTINGS}
       WHERE p.price IS NOT NULL
     )
     SELECT l.item_id,
            coalesce(i.name, l.item_name_raw)  AS name,
            count(*)::int                      AS listings,
            count(DISTINCT l.seller_name)::int AS sellers,
            min(l.price)                       AS lowest,
            max(l.price)                       AS highest,
            count(*) FILTER (WHERE l.sold_out)::int AS sold,
            max(l.captured_at)                 AS last_seen,
            l.item_id IS NULL AND bool_or(l.name_truncated) AS truncated,
            count(*) FILTER (WHERE l.recent AND NOT l.sold_out)::int                     AS asking_count,
            count(DISTINCT l.seller_name) FILTER (WHERE l.recent AND NOT l.sold_out)::int AS asking_sellers,
            max(l.captured_at) FILTER (WHERE NOT l.sold_out)                             AS asking_last_seen,
            count(*) FILTER (WHERE l.recent AND l.sold_out)::int                         AS sold_recent,
            count(DISTINCT l.seller_name) FILTER (WHERE l.recent AND l.sold_out)::int     AS sold_sellers,
            max(l.captured_at) FILTER (WHERE l.sold_out)                                 AS sold_last_seen
     FROM listings l
     LEFT JOIN items i ON i.id = l.item_id
     GROUP BY l.item_id, coalesce(i.name, l.item_name_raw)
     HAVING $1::text IS NULL
         OR coalesce(i.name, l.item_name_raw) ILIKE $1
         OR bool_or(l.item_name_raw ILIKE $1)
     ORDER BY last_seen DESC
     LIMIT $2`,
    [pattern, limit, days],
  );
  return rows.map((r) => ({
    name: r.name,
    listings: r.listings,
    sellers: r.sellers,
    lowest: r.lowest,
    highest: r.highest,
    sold: r.sold,
    lastSeen: r.last_seen,
    truncated: r.truncated,
    itemId: r.item_id,
    asking: counts(r.asking_count, r.asking_sellers, r.asking_last_seen),
    sales: counts(r.sold_recent, r.sold_sellers, r.sold_last_seen),
  }));
}

// One item over the last `days` days: headline numbers, the for-sale price per day, and
// every sold price. `timeZone` is the user's (e.g. "Europe/Amsterdam"), so a "day" is
// their calendar day rather than the database's UTC day.
// `item` is a line from listItems: with an item id, every listing of that item; without,
// the listings under that raw name that have no item.
export async function getItemOverview(
  item: ItemRef,
  days: number,
  timeZone: string,
): Promise<ItemOverview> {
  const pool = getPool();
  // IS NOT DISTINCT FROM is = that also counts null as equal to null.
  const ofItem = `${ITEM_ID} IS NOT DISTINCT FROM $1::int
                  AND ($1::int IS NOT NULL OR p.item_name_raw = $2)
                  AND p.price IS NOT NULL`;
  const window = `${ofItem} AND s.captured_at >= now() - make_interval(days => $3)`;

  const summary = await pool.query<{
    lowest: number | null;
    median: number | null;
    listings: number;
    shops: number;
    days_seen: number;
    sold: number;
    asking_sellers: number;
    sold_sellers: number;
  }>(
    `SELECT min(p.price) FILTER (WHERE NOT p.sold_out)                  AS lowest,
            percentile_cont(0.5) WITHIN GROUP (ORDER BY p.price)
              FILTER (WHERE NOT p.sold_out)                             AS median,
            count(*)::int                                               AS listings,
            count(DISTINCT v.seller_name)::int                          AS shops,
            count(DISTINCT date_trunc('day', s.captured_at, $4))::int   AS days_seen,
            count(*) FILTER (WHERE p.sold_out)::int                     AS sold,
            count(DISTINCT v.seller_name) FILTER (WHERE NOT p.sold_out)::int AS asking_sellers,
            count(DISTINCT v.seller_name) FILTER (WHERE p.sold_out)::int     AS sold_sellers
     ${LISTINGS}
     WHERE ${window}`,
    [item.itemId, item.name, days, timeZone],
  );

  // percentile_cont(0.5) is the median: half the listings that day were cheaper.
  const daily = await pool.query<{
    day: Date;
    low: number;
    median: number;
    high: number;
    count: number;
  }>(
    `SELECT date_trunc('day', s.captured_at, $4)                     AS day,
            min(p.price)                                             AS low,
            percentile_cont(0.5) WITHIN GROUP (ORDER BY p.price)     AS median,
            max(p.price)                                             AS high,
            count(*)::int                                            AS count
     ${LISTINGS}
     WHERE ${window} AND NOT p.sold_out
     GROUP BY 1 ORDER BY 1`,
    [item.itemId, item.name, days, timeZone],
  );

  const sold = await pool.query<{ at: Date; price: number }>(
    `SELECT s.captured_at AS at, p.price
     ${LISTINGS}
     WHERE ${window} AND p.sold_out
     ORDER BY s.captured_at`,
    [item.itemId, item.name, days],
  );

  // Last seen ever, not just in the window: tells "nothing recent" from "never seen".
  const lastSeen = await pool.query<{ asking: Date | null; sold: Date | null }>(
    `SELECT max(s.captured_at) FILTER (WHERE NOT p.sold_out) AS asking,
            max(s.captured_at) FILTER (WHERE p.sold_out)     AS sold
     ${LISTINGS}
     WHERE ${ofItem}`,
    [item.itemId, item.name],
  );

  const s = summary.rows[0];
  const seen = lastSeen.rows[0];
  return {
    name: item.name,
    itemId: item.itemId,
    days,
    lowest: s.lowest,
    median: s.median,
    listings: s.listings,
    shops: s.shops,
    daysSeen: s.days_seen,
    sold: s.sold,
    daily: daily.rows.map((d) => ({
      day: d.day,
      low: d.low,
      median: d.median,
      high: d.high,
      count: d.count,
    })),
    soldPrices: sold.rows.map((r) => ({ at: r.at, price: r.price })),
    asking: counts(s.listings - s.sold, s.asking_sellers, seen.asking),
    sales: counts(s.sold, s.sold_sellers, seen.sold),
  };
}

// The numbers for the data bar at the bottom of the Lookup screen.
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
