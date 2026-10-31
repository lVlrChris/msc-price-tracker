import { createHash } from 'node:crypto';
import type { SavedShop, SaveShopInput, ShopRow } from '../shared/types.js';
import { getPool } from './db.js';

// Coming back to a shop within this time continues its visit, even after browsing
// other shops, so only what changed gets recorded. Shops don't change often.
const VISIT_GAP_MS = 2 * 60 * 60 * 1000;

// The renderer is untrusted, so check every field before it reaches SQL.
// A function returning `value is ShopRow` is a type guard: after it returns true,
// TypeScript treats the value as a ShopRow.
export function isShopRow(value: unknown): value is ShopRow {
  if (typeof value !== 'object' || value === null) return false;
  const row = value as Record<string, unknown>;
  const intOrNull = (v: unknown) => v === null || Number.isInteger(v);
  return (
    Number.isInteger(row.slot) &&
    typeof row.name === 'string' &&
    typeof row.truncated === 'boolean' &&
    typeof row.soldOut === 'boolean' &&
    intOrNull(row.bundle) &&
    intOrNull(row.price) &&
    typeof row.rawPrice === 'string' &&
    typeof row.confidence === 'number'
  );
}

// What makes two rows "the same listing". The slot isn't part of it, because
// scrolling moves listings to other slots.
type ListingKey = Pick<ShopRow, 'name' | 'bundle' | 'price' | 'rawPrice' | 'soldOut'>;

function listingKey(row: ListingKey): string {
  // An unreadable price (null) falls back to the raw OCR text.
  const price = row.price ?? `raw:${row.rawPrice}`;
  return JSON.stringify([row.name, row.bundle, price, row.soldOut]);
}

export async function saveShopSnapshot(input: SaveShopInput): Promise<SavedShop> {
  const imageHash = createHash('sha256').update(input.shopImage).digest('hex');

  // One transaction: the visit, snapshot and rows are saved together, or not at all.
  const client = await getPool().connect();
  try {
    await client.query('BEGIN');

    const session = await client.query<{ id: string }>(
      'SELECT id FROM scan_sessions WHERE ended_at IS NULL ORDER BY started_at DESC LIMIT 1',
    );
    if (session.rows.length === 0) {
      throw new Error('No running scan session. Start one in the Scan sessions panel first.');
    }
    const sessionId = session.rows[0].id;

    // Seen this shop earlier in this session, recently enough? Then continue that visit.
    const latest = await client.query<{ id: string; last_seen_at: Date }>(
      `SELECT id, last_seen_at FROM shop_visits
       WHERE session_id = $1 AND shop_title = $2 AND seller_name = $3
       ORDER BY last_seen_at DESC LIMIT 1`,
      [sessionId, input.shopTitle, input.sellerName],
    );
    const previous = latest.rows[0];
    const continues =
      previous !== undefined &&
      input.capturedAt.getTime() - previous.last_seen_at.getTime() <= VISIT_GAP_MS;

    let visitId: string;
    if (continues) {
      visitId = previous.id;
      await client.query(
        'UPDATE shop_visits SET last_seen_at = GREATEST(last_seen_at, $2) WHERE id = $1',
        [visitId, input.capturedAt],
      );
    } else {
      const created = await client.query<{ id: string }>(
        `INSERT INTO shop_visits (session_id, shop_title, seller_name, started_at, last_seen_at)
         VALUES ($1, $2, $3, $4, $4) RETURNING id`,
        [sessionId, input.shopTitle, input.sellerName, input.capturedAt],
      );
      visitId = created.rows[0].id;
    }

    // How many of each listing this visit has recorded so far.
    const recorded = new Map<string, number>();
    if (continues) {
      const existing = await client.query<{
        item_name_raw: string;
        bundle_size: number | null;
        price: number | null;
        raw_price_text: string;
        sold_out: boolean;
      }>(
        `SELECT p.item_name_raw, p.bundle_size, p.price, p.raw_price_text, p.sold_out
         FROM price_records p JOIN shop_snapshots s ON s.id = p.snapshot_id
         WHERE s.visit_id = $1`,
        [visitId],
      );
      for (const r of existing.rows) {
        const key = listingKey({
          name: r.item_name_raw,
          bundle: r.bundle_size,
          price: r.price,
          rawPrice: r.raw_price_text,
          soldOut: r.sold_out,
        });
        recorded.set(key, (recorded.get(key) ?? 0) + 1);
      }
    }

    const snapshot = await client.query<{ id: number }>(
      `INSERT INTO shop_snapshots (session_id, visit_id, captured_at, image_hash, shop_title, seller_name)
       VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
      [sessionId, visitId, input.capturedAt, imageHash, input.shopTitle, input.sellerName],
    );
    const snapshotId = snapshot.rows[0].id;

    // Save a row only when this capture shows more copies of a listing than the
    // visit has recorded. Two identical listings in one shop are both kept, but
    // seeing them again after scrolling adds nothing.
    const seenNow = new Map<string, number>();
    let savedRows = 0;
    for (const row of input.rows) {
      const key = listingKey(row);
      const count = (seenNow.get(key) ?? 0) + 1;
      seenNow.set(key, count);
      if (count <= (recorded.get(key) ?? 0)) continue;

      await client.query(
        `INSERT INTO price_records
           (snapshot_id, slot, item_name_raw, name_truncated, sold_out, bundle_size, price, raw_price_text, ocr_confidence)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
        [
          snapshotId,
          row.slot,
          row.name,
          row.truncated,
          row.soldOut,
          row.bundle,
          row.price,
          row.rawPrice,
          Math.round(row.confidence),
        ],
      );
      savedRows++;
    }

    await client.query('COMMIT');
    return {
      sessionId: Number(sessionId),
      visitId: Number(visitId),
      newVisit: !continues,
      snapshotId,
      savedRows,
      skippedRows: input.rows.length - savedRows,
    };
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}
