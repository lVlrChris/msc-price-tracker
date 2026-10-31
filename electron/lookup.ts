import type { DataSummary, ItemOverview, ItemSummary } from '../shared/types.js';
import { getPool } from './db.js';

// In a LIKE pattern, % and _ are wildcards and \ escapes them. Escape all three in
// user input, so searching for "100%" looks for those characters literally.
export function escapeLike(text: string): string {
  return text.replace(/[\\%_]/g, (char) => `\\${char}`);
}

// One line per item: recent items when search is null, otherwise names containing it.
export async function listItems(search: string | null, limit = 20): Promise<ItemSummary[]> {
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
  }>(
    `SELECT p.item_name_raw               AS name,
            count(*)::int                 AS listings,
            count(DISTINCT v.seller_name)::int AS sellers,
            min(p.price)                  AS lowest,
            max(p.price)                  AS highest,
            count(*) FILTER (WHERE p.sold_out)::int AS sold,
            max(s.captured_at)            AS last_seen,
            bool_or(p.name_truncated)     AS truncated,
            max(m.item_id)                AS item_id
     FROM price_records p
     JOIN shop_snapshots s ON s.id = p.snapshot_id
     JOIN shop_visits v ON v.id = s.visit_id
     LEFT JOIN item_name_matches m ON m.name_raw = p.item_name_raw
     WHERE p.price IS NOT NULL
       AND ($1::text IS NULL OR p.item_name_raw ILIKE $1)
     GROUP BY p.item_name_raw
     ORDER BY last_seen DESC
     LIMIT $2`,
    [pattern, limit],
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
  }));
}

// One item over the last `days` days: headline numbers, the for-sale price per day, and
// every sold price. `timeZone` is the user's (e.g. "Europe/Amsterdam"), so a "day" is
// their calendar day rather than the database's UTC day.
export async function getItemOverview(name: string, days: number, timeZone: string): Promise<ItemOverview> {
  const pool = getPool();
  const window = `p.item_name_raw = $1 AND p.price IS NOT NULL
                  AND s.captured_at >= now() - make_interval(days => $2)`;

  const summary = await pool.query<{
    lowest: number | null;
    median: number | null;
    listings: number;
    shops: number;
    days_seen: number;
    sold: number;
  }>(
    `SELECT min(p.price) FILTER (WHERE NOT p.sold_out)                  AS lowest,
            percentile_cont(0.5) WITHIN GROUP (ORDER BY p.price)
              FILTER (WHERE NOT p.sold_out)                             AS median,
            count(*)::int                                               AS listings,
            count(DISTINCT v.seller_name)::int                          AS shops,
            count(DISTINCT date_trunc('day', s.captured_at, $3))::int   AS days_seen,
            count(*) FILTER (WHERE p.sold_out)::int                     AS sold
     FROM price_records p
     JOIN shop_snapshots s ON s.id = p.snapshot_id
     JOIN shop_visits v ON v.id = s.visit_id
     WHERE ${window}`,
    [name, days, timeZone],
  );

  // percentile_cont(0.5) is the median: half the listings that day were cheaper.
  const daily = await pool.query<{ day: Date; low: number; median: number; high: number; count: number }>(
    `SELECT date_trunc('day', s.captured_at, $3)                     AS day,
            min(p.price)                                             AS low,
            percentile_cont(0.5) WITHIN GROUP (ORDER BY p.price)     AS median,
            max(p.price)                                             AS high,
            count(*)::int                                            AS count
     FROM price_records p JOIN shop_snapshots s ON s.id = p.snapshot_id
     WHERE ${window} AND NOT p.sold_out
     GROUP BY 1 ORDER BY 1`,
    [name, days, timeZone],
  );

  const sold = await pool.query<{ at: Date; price: number }>(
    `SELECT s.captured_at AS at, p.price
     FROM price_records p JOIN shop_snapshots s ON s.id = p.snapshot_id
     WHERE ${window} AND p.sold_out
     ORDER BY s.captured_at`,
    [name, days],
  );

  const match = await pool.query<{ item_id: number }>(
    'SELECT item_id FROM item_name_matches WHERE name_raw = $1',
    [name],
  );

  const s = summary.rows[0];
  return {
    name,
    itemId: match.rows[0]?.item_id ?? null,
    days,
    lowest: s.lowest,
    median: s.median,
    listings: s.listings,
    shops: s.shops,
    daysSeen: s.days_seen,
    sold: s.sold,
    daily: daily.rows.map((d) => ({ day: d.day, low: d.low, median: d.median, high: d.high, count: d.count })),
    soldPrices: sold.rows.map((r) => ({ at: r.at, price: r.price })),
  };
}

// The numbers for the data bar at the bottom of the Lookup screen.
export async function getDataSummary(): Promise<DataSummary> {
  const { rows } = await getPool().query<{ listings: number; shops: number; last_scan: Date | null }>(
    `SELECT (SELECT count(*) FROM price_records WHERE price IS NOT NULL)::int AS listings,
            (SELECT count(DISTINCT seller_name) FROM shop_visits)::int    AS shops,
            (SELECT max(captured_at) FROM shop_snapshots)                 AS last_scan`,
  );
  const r = rows[0];
  return { listings: r.listings, shops: r.shops, lastScan: r.last_scan };
}
