import type { Sql } from '../db/db.js';
import { withoutSync } from '../sync/tracking.js';

// Your fixes to what was read in a shop: a corrected price, or a reading left out of the prices.
// Each is a record of its own that never changes, in price_fixes, and syncs as a document of its
// own. So two devices can each fix a price of the same visit, and both fixes stay.
//
// price_records holds the outcome, so no query on prices has to know about fixes: the latest fix of
// each kind is written over what was read.

export type PriceFix =
  // The price for the whole bundle, and the bundle.
  { kind: 'price'; price: number; bundle: number } | { kind: 'excluded'; excluded: boolean };

// Saves a fix to one reading, in a transaction. False if there's no such reading.
export async function savePriceFix(tx: Sql, priceId: number, fix: PriceFix): Promise<boolean> {
  // A price's own number differs per device, so the fix names it by its place: the visit's uid, and
  // the numbers of the snapshot in it and the row in that, from 0. New ones only come at the end.
  const { rows } = await tx.query<{ uid: string; snapshot: number; row: number }>(
    `SELECT v.uid,
            (SELECT count(*)::int FROM shop_snapshots b WHERE b.visit_id = v.id AND b.id < s.id)
              AS snapshot,
            (SELECT count(*)::int FROM price_records b WHERE b.snapshot_id = s.id AND b.id < p.id)
              AS row
       FROM price_records p
       JOIN shop_snapshots s ON s.id = p.snapshot_id
       JOIN shop_visits v ON v.id = s.visit_id
      WHERE p.id = $1`,
    [priceId],
  );
  if (rows.length === 0) return false;
  const [{ uid, snapshot, row }] = rows;
  const price = fix.kind === 'price' ? fix : null;
  const excluded = fix.kind === 'excluded' ? fix.excluded : null;
  // Always later than the fix before it: one made after reading another device's has to win, even
  // when that device's clock runs ahead.
  await tx.query(
    `INSERT INTO price_fixes (visit_uid, snapshot_index, row_index, at, kind, price, bundle, excluded)
     SELECT $1, $2, $3,
            GREATEST(date_trunc('milliseconds', clock_timestamp()),
                     max(at) + interval '1 millisecond'),
            $4, $5, $6, $7
       FROM price_fixes
      WHERE visit_uid = $1 AND snapshot_index = $2 AND row_index = $3 AND kind = $4`,
    [uid, snapshot, row, fix.kind, price?.price ?? null, price?.bundle ?? null, excluded],
  );
  // The fix is what syncs. Without this the whole visit would go too.
  await withoutSync(tx, () => applyPriceFixes(tx, uid));
  return true;
}

// Writes the latest fixes of a visit over its prices. Also when the visit arrives from another
// device, which may not have had them yet. A fix can arrive before its visit: then it waits here.
export async function applyPriceFixes(tx: Sql, visitUid: string): Promise<void> {
  await tx.query(
    `WITH latest AS (
       SELECT DISTINCT ON (snapshot_index, row_index, kind) *
         FROM price_fixes WHERE visit_uid = $1
        ORDER BY snapshot_index, row_index, kind, at DESC, uid DESC
     ), snapshots AS (
       SELECT s.id, row_number() OVER (ORDER BY s.id) - 1 AS snapshot_index
         FROM shop_snapshots s JOIN shop_visits v ON v.id = s.visit_id
        WHERE v.uid = $1 AND EXISTS (SELECT 1 FROM latest)
     ), places AS (
       SELECT p.id, s.snapshot_index,
              row_number() OVER (PARTITION BY s.id ORDER BY p.id) - 1 AS row_index
         FROM price_records p JOIN snapshots s ON s.id = p.snapshot_id
     ), outcome AS (
       SELECT places.id, prices.price, prices.bundle, left_out.excluded, left_out.at
         FROM places
         LEFT JOIN latest prices ON prices.kind = 'price'
          AND prices.snapshot_index = places.snapshot_index AND prices.row_index = places.row_index
         LEFT JOIN latest left_out ON left_out.kind = 'excluded'
          AND left_out.snapshot_index = places.snapshot_index
          AND left_out.row_index = places.row_index
        WHERE prices.uid IS NOT NULL OR left_out.uid IS NOT NULL
     )
     UPDATE price_records p SET
       price = COALESCE(o.price, p.price),
       bundle_size = COALESCE(o.bundle, p.bundle_size),
       price_source = CASE WHEN o.price IS NULL THEN p.price_source ELSE 'manual' END,
       excluded_at = CASE WHEN o.excluded IS NULL THEN p.excluded_at
                          WHEN o.excluded THEN o.at END
      FROM outcome o WHERE o.id = p.id`,
    [visitUid],
  );
}
