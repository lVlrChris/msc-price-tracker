import type { DataSummary, ItemSummary } from '../shared/types.js';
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
  }>(
    `SELECT p.item_name_raw               AS name,
            count(*)::int                 AS listings,
            count(DISTINCT s.seller_name)::int AS sellers,
            min(p.price)                  AS lowest,
            max(p.price)                  AS highest,
            count(*) FILTER (WHERE p.sold_out)::int AS sold,
            max(s.captured_at)            AS last_seen,
            bool_or(p.name_truncated)     AS truncated
     FROM price_records p
     JOIN shop_snapshots s ON s.id = p.snapshot_id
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
  }));
}

// The numbers for the data bar at the bottom of the Lookup screen.
export async function getDataSummary(): Promise<DataSummary> {
  const { rows } = await getPool().query<{ listings: number; shops: number; last_scan: Date | null }>(
    `SELECT (SELECT count(*) FROM price_records WHERE price IS NOT NULL)::int AS listings,
            (SELECT count(DISTINCT seller_name) FROM shop_snapshots)::int AS shops,
            (SELECT max(captured_at) FROM shop_snapshots)                 AS last_scan`,
  );
  const r = rows[0];
  return { listings: r.listings, shops: r.shops, lastScan: r.last_scan };
}
