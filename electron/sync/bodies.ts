import type { InventoryTabBody, ShopListBody, VisitBody } from '../../shared/sync.js';
import type { Sql } from '../db/db.js';

// How each kind of document is read from this device's tables, and saved in them. Local numbers
// (a scan's or visit's id) never leave the device: documents go by uid, item id, or owner and tab.

// What a body points at in the lists every device downloads itself.
export type References = { items: number[]; maps: number[] };

export type BodyOf<Body> = {
  read(sql: Sql, key: string): Promise<Body | null>; // null: there's no such document here
  write(sql: Sql, key: string, body: Body): Promise<void>; // replaces what was there
  remove(sql: Sql, key: string): Promise<void>;
  references(key: string, body: Body): References;
};

const iso = (date: Date) => date.toISOString();
const isoOrNull = (date: Date | null) => date?.toISOString() ?? null;
const isId = (id: number | null) => id !== null;

export const shopListLine: BodyOf<ShopListBody> = {
  async read(sql, key) {
    // Bigints come back as text (electron/db/parsers.ts); float8 is exact up to 2^53.
    const { rows } = await sql.query<{
      quantity: number;
      bundle: number;
      price: number | null;
      added_at: Date;
    }>(
      'SELECT quantity, bundle, price::float8 AS price, added_at FROM shop_list WHERE item_id = $1',
      [Number(key)],
    );
    if (rows.length === 0) return null;
    const [{ quantity, bundle, price, added_at }] = rows;
    return { quantity, bundle, price, addedAt: iso(added_at) };
  },
  async write(sql, key, { quantity, bundle, price, addedAt }) {
    await sql.query(
      `INSERT INTO shop_list (item_id, quantity, bundle, price, added_at)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (item_id) DO UPDATE SET quantity = excluded.quantity, bundle = excluded.bundle,
         price = excluded.price, added_at = excluded.added_at`,
      [Number(key), quantity, bundle, price, addedAt],
    );
  },
  async remove(sql, key) {
    await sql.query('DELETE FROM shop_list WHERE item_id = $1', [Number(key)]);
  },
  references: (key) => ({ items: [Number(key)], maps: [] }),
};

// An owner never has a slash in it, so the first one ends it.
function ownerAndTab(key: string): [string, string] {
  const slash = key.indexOf('/');
  return [key.slice(0, slash), key.slice(slash + 1)];
}

export const inventoryTab: BodyOf<InventoryTabBody> = {
  async read(sql, key) {
    const place = ownerAndTab(key);
    const tab = await sql.query<{ read_at: Date }>(
      'SELECT read_at FROM inventory_tabs WHERE owner = $1 AND tab = $2',
      place,
    );
    const slots = await sql.query<{
      slot: number;
      state: string;
      item_id: number | null;
      shared_ids: number[];
      quantity: number | null;
      pixels_key: string;
      picture: string;
      seen_at: Date;
    }>(
      `SELECT slot, state, item_id, shared_ids, quantity, pixels_key, picture, seen_at
         FROM inventory_slots WHERE owner = $1 AND tab = $2 ORDER BY slot`,
      place,
    );
    if (tab.rows.length === 0 && slots.rows.length === 0) return null;
    return {
      readAt: isoOrNull(tab.rows[0]?.read_at ?? null),
      slots: slots.rows.map((row) => ({
        slot: row.slot,
        state: row.state,
        itemId: row.item_id,
        sharedIds: row.shared_ids,
        quantity: row.quantity,
        pixelsKey: row.pixels_key,
        picture: row.picture,
        seenAt: iso(row.seen_at),
      })),
    };
  },
  async write(sql, key, { readAt, slots }) {
    await this.remove(sql, key);
    const place = ownerAndTab(key);
    if (readAt !== null) {
      await sql.query('INSERT INTO inventory_tabs (owner, tab, read_at) VALUES ($1, $2, $3)', [
        ...place,
        readAt,
      ]);
    }
    for (const slot of slots) {
      await sql.query(
        `INSERT INTO inventory_slots
           (owner, tab, slot, state, item_id, shared_ids, quantity, pixels_key, picture, seen_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
        [
          ...place,
          slot.slot,
          slot.state,
          slot.itemId,
          JSON.stringify(slot.sharedIds),
          slot.quantity,
          slot.pixelsKey,
          slot.picture,
          slot.seenAt,
        ],
      );
    }
  },
  async remove(sql, key) {
    const place = ownerAndTab(key);
    await sql.query('DELETE FROM inventory_slots WHERE owner = $1 AND tab = $2', place);
    await sql.query('DELETE FROM inventory_tabs WHERE owner = $1 AND tab = $2', place);
  },
  references: (_key, { slots }) => ({
    items: slots.map((slot) => slot.itemId).filter(isId),
    maps: [],
  }),
};

export const visit: BodyOf<VisitBody> = {
  async read(sql, key) {
    const { rows: visits } = await sql.query<{
      id: string;
      shop_title: string;
      seller_name: string;
      started_at: Date;
      last_seen_at: Date;
      map_id: number | null;
      map_name_raw: string | null;
      channel: number | null;
      scan_uid: string;
      scan_started_at: Date;
      scan_ended_at: Date | null;
      source_window: string | null;
    }>(
      `SELECT v.id, v.shop_title, v.seller_name, v.started_at, v.last_seen_at, v.map_id,
              v.map_name_raw, v.channel, s.uid AS scan_uid, s.started_at AS scan_started_at,
              s.ended_at AS scan_ended_at, s.source_window
         FROM shop_visits v JOIN scan_sessions s ON s.id = v.session_id
        WHERE v.uid = $1`,
      [key],
    );
    if (visits.length === 0) return null;
    const [found] = visits;
    // pendingDocuments leaves these out; the other device would close the scan as a leftover.
    if (!found.scan_ended_at) throw new Error(`The scan of visit ${key} is still running.`);

    const { rows: snapshots } = await sql.query<{
      id: string;
      captured_at: Date;
      image_hash: string;
    }>('SELECT id, captured_at, image_hash FROM shop_snapshots WHERE visit_id = $1 ORDER BY id', [
      found.id,
    ]);
    const { rows: prices } = await sql.query<{
      snapshot_id: string;
      slot: number;
      item_name_raw: string;
      name_truncated: boolean;
      bundle_size: number | null;
      price: number | null;
      raw_price_text: string;
      ocr_confidence: number;
      sold_out: boolean;
      item_id: number | null;
      item_source: string | null;
      price_source: string;
      excluded_at: Date | null;
    }>(
      `SELECT p.snapshot_id, p.slot, p.item_name_raw, p.name_truncated, p.bundle_size,
              p.price::float8 AS price, p.raw_price_text, p.ocr_confidence, p.sold_out, p.item_id,
              p.item_source, p.price_source, p.excluded_at
         FROM price_records p JOIN shop_snapshots s ON s.id = p.snapshot_id
        WHERE s.visit_id = $1
        ORDER BY p.id`,
      [found.id],
    );
    const bySnapshot = new Map<string, typeof prices>(snapshots.map(({ id }) => [id, []]));
    for (const price of prices) bySnapshot.get(price.snapshot_id)!.push(price);

    return {
      scan: {
        uid: found.scan_uid,
        startedAt: iso(found.scan_started_at),
        endedAt: iso(found.scan_ended_at),
        sourceWindow: found.source_window,
      },
      shopTitle: found.shop_title,
      sellerName: found.seller_name,
      startedAt: iso(found.started_at),
      lastSeenAt: iso(found.last_seen_at),
      mapId: found.map_id,
      mapNameRaw: found.map_name_raw,
      channel: found.channel,
      snapshots: snapshots.map((snapshot) => ({
        capturedAt: iso(snapshot.captured_at),
        imageHash: snapshot.image_hash,
        prices: bySnapshot.get(snapshot.id)!.map((row) => ({
          slot: row.slot,
          name: row.item_name_raw,
          truncated: row.name_truncated,
          bundle: row.bundle_size,
          price: row.price,
          rawPrice: row.raw_price_text,
          confidence: row.ocr_confidence,
          soldOut: row.sold_out,
          itemId: row.item_id,
          itemSource: row.item_source,
          priceSource: row.price_source,
          excludedAt: isoOrNull(row.excluded_at),
        })),
      })),
    };
  },
  async write(sql, key, body) {
    const { scan } = body;
    // Several visits share a scan: the first to arrive makes it, the rest find it.
    const scans = await sql.query<{ id: string }>(
      `INSERT INTO scan_sessions (uid, started_at, ended_at, source_window)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (uid) DO UPDATE SET ended_at = excluded.ended_at
       RETURNING id`,
      [scan.uid, scan.startedAt, scan.endedAt, scan.sourceWindow],
    );
    const visits = await sql.query<{ id: string }>(
      `INSERT INTO shop_visits (uid, session_id, shop_title, seller_name, started_at, last_seen_at,
                                map_id, map_name_raw, channel)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       ON CONFLICT (uid) DO UPDATE SET shop_title = excluded.shop_title,
         seller_name = excluded.seller_name, started_at = excluded.started_at,
         last_seen_at = excluded.last_seen_at, map_id = excluded.map_id,
         map_name_raw = excluded.map_name_raw, channel = excluded.channel
       RETURNING id`,
      [
        key,
        scans.rows[0].id,
        body.shopTitle,
        body.sellerName,
        body.startedAt,
        body.lastSeenAt,
        body.mapId,
        body.mapNameRaw,
        body.channel,
      ],
    );
    const visitId = visits.rows[0].id;
    await sql.query('DELETE FROM shop_snapshots WHERE visit_id = $1', [visitId]); // and its prices
    for (const snapshot of body.snapshots) {
      const created = await sql.query<{ id: string }>(
        `INSERT INTO shop_snapshots (visit_id, captured_at, image_hash)
         VALUES ($1, $2, $3) RETURNING id`,
        [visitId, snapshot.capturedAt, snapshot.imageHash],
      );
      // All its prices in one statement: a first sync saves tens of thousands. In order, because
      // their ids are the order they were read in.
      await sql.query(
        `INSERT INTO price_records
           (snapshot_id, slot, item_name_raw, name_truncated, bundle_size, price, raw_price_text,
            ocr_confidence, sold_out, item_id, item_source, price_source, excluded_at)
         SELECT $1, slot, name, truncated, bundle, price, "rawPrice", confidence, "soldOut",
                "itemId", "itemSource", "priceSource", "excludedAt"
           FROM ROWS FROM (jsonb_to_recordset($2::text::jsonb) AS (
                  slot smallint, name text, truncated boolean, bundle integer, price bigint,
                  "rawPrice" text, confidence smallint, "soldOut" boolean, "itemId" integer,
                  "itemSource" text, "priceSource" text, "excludedAt" timestamptz
                )) WITH ORDINALITY AS row
          ORDER BY row.ordinality`,
        [created.rows[0].id, JSON.stringify(snapshot.prices)],
      );
    }
  },
  async remove(sql, key) {
    await sql.query('DELETE FROM shop_visits WHERE uid = $1', [key]); // and its snapshots and prices
  },
  references: (_key, { mapId, snapshots }) => ({
    items: snapshots.flatMap(({ prices }) => prices.map((row) => row.itemId)).filter(isId),
    maps: [mapId].filter(isId),
  }),
};
