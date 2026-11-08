import type { SavedShop, SaveShopInput, ShopRow } from '../shared/types.js';
import { getPool } from './db.js';
import { getItemOf, getRowIdentifier } from './item-matching.js';
import { pickNewRows, shopMoved, stillSameShop, type Listing } from './listings.js';

// Coming back to a shop within this time continues its visit, even after browsing
// other shops, so only what changed gets recorded. Shops don't change often.
const VISIT_GAP_MS = 2 * 60 * 60 * 1000;

// The most items one icon is shared by is about 52 (a strength of scroll); this leaves room.
const MAX_ICON_IDS = 200;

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
    typeof row.confidence === 'number' &&
    Array.isArray(row.iconIds) &&
    row.iconIds.length <= MAX_ICON_IDS &&
    row.iconIds.every((id) => Number.isInteger(id)) &&
    // Only for showing: the save works it out again from iconIds.
    (row.byIcon === null || (typeof row.byIcon === 'object' && 'kind' in row.byIcon))
  );
}

// The hovered listing is worked out afterwards, in main.ts.
export async function saveShopSnapshot(input: SaveShopInput): Promise<Omit<SavedShop, 'hovered'>> {
  const { imageHash } = input;
  // Before the transaction, which holds a connection.
  const itemOf = await getItemOf();
  const identify = await getRowIdentifier();

  // One transaction: the visit, snapshot and rows are saved together, or not at all.
  const client = await getPool().connect();
  try {
    await client.query('BEGIN');

    // The scan says which session it belongs to; only a session that is still running
    // accepts new rows. (Checked inside the transaction, on the same connection.)
    const sessionId = input.sessionId;
    const session = await client.query<{ ended_at: Date | null }>(
      'SELECT ended_at FROM scan_sessions WHERE id = $1',
      [sessionId],
    );
    if (session.rows.length === 0) throw new Error(`Scan session ${sessionId} doesn't exist.`);
    if (session.rows[0].ended_at) throw new Error(`Scan session ${sessionId} has already ended.`);

    type VisitRow = {
      id: string;
      shop_title: string;
      seller_name: string;
      last_seen_at: Date;
      map_id: number | null;
      channel: number | null;
    };
    const visitColumns = 'id, shop_title, seller_name, last_seen_at, map_id, channel';
    const { mapId, mapNameRaw, channel } = input;
    const here = (visit: VisitRow) =>
      !shopMoved({ mapId: visit.map_id, channel: visit.channel }, { mapId, channel });
    const reading = { title: input.shopTitle, seller: input.sellerName };

    // The shop's window stayed open since the last save: still that visit, even if OCR
    // reads the seller differently this time (a sprite over the name label).
    // The visit this capture continues; undefined for a new one.
    let previous: VisitRow | undefined;
    if (input.openVisitId !== null) {
      const open = await client.query<VisitRow>(
        `SELECT ${visitColumns} FROM shop_visits WHERE id = $1 AND session_id = $2`,
        [input.openVisitId, sessionId],
      );
      const visit = open.rows[0];
      if (
        visit &&
        here(visit) &&
        stillSameShop({ title: visit.shop_title, seller: visit.seller_name }, reading)
      ) {
        previous = visit;
      }
    }

    // Otherwise: seen this shop earlier in this session, recently enough? Then continue
    // that visit. A shop is known by its seller: a character runs one shop at a time, and
    // the title is unreliable (the seller's own sprite can cover it, and OCR then reads
    // something different every capture). Only when no seller name was read does the
    // title decide.
    if (!previous) {
      const latest = await client.query<VisitRow>(
        `SELECT ${visitColumns} FROM shop_visits
         WHERE session_id = $1 AND seller_name = $3 AND ($3 <> '' OR shop_title = $2)
         ORDER BY last_seen_at DESC LIMIT 1`,
        [sessionId, input.shopTitle, input.sellerName],
      );
      const visit = latest.rows[0];
      if (
        visit &&
        input.capturedAt.getTime() - visit.last_seen_at.getTime() <= VISIT_GAP_MS &&
        here(visit)
      ) {
        previous = visit;
      }
    }
    const continues = previous !== undefined;

    let visitId: string;
    if (previous) {
      visitId = previous.id;
      // What wasn't known when the visit started may be known by now.
      await client.query(
        `UPDATE shop_visits SET last_seen_at = GREATEST(last_seen_at, $2),
           map_id = COALESCE(map_id, $3), map_name_raw = COALESCE(map_name_raw, $4),
           channel = COALESCE(channel, $5)
         WHERE id = $1`,
        [visitId, input.capturedAt, mapId, mapNameRaw, channel],
      );
    } else {
      const created = await client.query<{ id: string }>(
        `INSERT INTO shop_visits
           (session_id, shop_title, seller_name, started_at, last_seen_at, map_id, map_name_raw, channel)
         VALUES ($1, $2, $3, $4, $4, $5, $6, $7) RETURNING id`,
        [
          sessionId,
          input.shopTitle,
          input.sellerName,
          input.capturedAt,
          mapId,
          mapNameRaw,
          channel,
        ],
      );
      visitId = created.rows[0].id;
    }

    // Everything this visit has recorded so far.
    let recorded: Listing[] = [];
    if (continues) {
      const existing = await client.query<{
        item_name_raw: string;
        bundle_size: number | null;
        price: number | null;
        raw_price_text: string;
        sold_out: boolean;
      }>(
        // price::float8: node-postgres reads a bigint as a string, and pickNewRows compares
        // it with the scan's number. float8 holds every whole number up to 2^53 exactly.
        `SELECT p.item_name_raw, p.bundle_size, p.price::float8 AS price, p.raw_price_text, p.sold_out
         FROM price_records p JOIN shop_snapshots s ON s.id = p.snapshot_id
         WHERE s.visit_id = $1`,
        [visitId],
      );
      recorded = existing.rows.map((r) => ({
        name: r.item_name_raw,
        bundle: r.bundle_size,
        price: r.price,
        rawPrice: r.raw_price_text,
        soldOut: r.sold_out,
      }));
    }

    // A snapshot only when something new was seen. The scan saves every frame in which
    // the shop changed, many a second while the mouse moves over it; a snapshot for
    // each would be thousands an hour with nothing in them.
    const newRows = pickNewRows(recorded, input.rows, itemOf);
    let snapshotId: string | null = null;
    if (newRows.length > 0) {
      const snapshot = await client.query<{ id: string }>(
        `INSERT INTO shop_snapshots (visit_id, captured_at, image_hash)
         VALUES ($1, $2, $3) RETURNING id`,
        [visitId, input.capturedAt, imageHash],
      );
      snapshotId = snapshot.rows[0].id;
    }
    for (const row of newRows) {
      // The union becomes the two flat columns here, as a slot's match does in fromMatch.
      const verdict = identify(row);
      const itemId = verdict.kind === 'icon' ? verdict.itemId : null;
      const itemSource = verdict.kind === 'name' ? null : verdict.kind;
      await client.query(
        `INSERT INTO price_records
           (snapshot_id, slot, item_name_raw, name_truncated, sold_out, bundle_size, price, raw_price_text, ocr_confidence, item_id, item_source)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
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
          itemId,
          itemSource,
        ],
      );
    }

    await client.query('COMMIT');
    return {
      sessionId: Number(sessionId),
      visitId: Number(visitId),
      newVisit: !continues,
      snapshotId: snapshotId === null ? null : Number(snapshotId),
      savedRows: newRows.length,
      skippedRows: input.rows.length - newRows.length,
    };
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}
