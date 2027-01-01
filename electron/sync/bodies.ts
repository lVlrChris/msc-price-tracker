import type {
  CraftPlanBody,
  InventoryTabBody,
  PriceFixBody,
  RecipeRef,
  ShopListBody,
  TrainingBody,
  VisitBody,
  WatchlistBody,
} from '../../shared/sync.js';
import type { Sql } from '../db/db.js';
import { applyPriceFixes } from '../prices/price-fixes.js';

// How each kind of document is read from this device's tables, and saved in them. Local numbers
// (a scan's, visit's or recipe's id) never leave the device: documents go by uid, item id, or owner
// and tab.

// What a body points at in the lists every device downloads itself.
export type References = { items: number[]; maps: number[]; recipes: RecipeRef[] };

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
  references: (key) => ({ items: [Number(key)], maps: [], recipes: [] }),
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
    recipes: [],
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
    // The other device may not have had every fix when it sent this.
    await applyPriceFixes(sql, key);
  },
  async remove(sql, key) {
    await sql.query('DELETE FROM shop_visits WHERE uid = $1', [key]); // and its snapshots and prices
  },
  references: (_key, { mapId, snapshots }) => ({
    items: snapshots.flatMap(({ prices }) => prices.map((row) => row.itemId)).filter(isId),
    maps: [mapId].filter(isId),
    recipes: [],
  }),
};

export const priceFix: BodyOf<PriceFixBody> = {
  async read(sql, key) {
    const { rows } = await sql.query<{
      visit_uid: string;
      snapshot_index: number;
      row_index: number;
      at: Date;
      kind: 'price' | 'excluded';
      price: number;
      bundle: number;
      excluded: boolean;
    }>(
      `SELECT visit_uid, snapshot_index, row_index, at, kind, price::float8 AS price, bundle, excluded
         FROM price_fixes WHERE uid = $1`,
      [key],
    );
    if (rows.length === 0) return null;
    const [{ kind, price, bundle, excluded, ...row }] = rows;
    return {
      visitUid: row.visit_uid,
      snapshot: row.snapshot_index,
      row: row.row_index,
      at: iso(row.at),
      fix: kind === 'price' ? { kind, price, bundle } : { kind, excluded },
    };
  },
  async write(sql, key, { visitUid, snapshot, row, at, fix }) {
    const price = fix.kind === 'price' ? fix : null;
    await sql.query(
      `INSERT INTO price_fixes
         (uid, visit_uid, snapshot_index, row_index, at, kind, price, bundle, excluded)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) ON CONFLICT DO NOTHING`,
      [
        ...[key, visitUid, snapshot, row, at, fix.kind],
        ...[price?.price ?? null, price?.bundle ?? null],
        fix.kind === 'excluded' ? fix.excluded : null,
      ],
    );
    await applyPriceFixes(sql, visitUid);
  },
  // The app never deletes one: undoing a fix is another fix.
  async remove(sql, key) {
    await sql.query('DELETE FROM price_fixes WHERE uid = $1', [key]);
  },
  references: () => ({ items: [], maps: [], recipes: [] }),
};

export const watch: BodyOf<WatchlistBody> = {
  async read(sql, key) {
    const { rows } = await sql.query<{
      target_price: number | null;
      note: string | null;
      added_at: Date;
    }>(
      `SELECT target_price::float8 AS target_price, note, added_at
         FROM watchlist WHERE item_id = $1`,
      [Number(key)],
    );
    if (rows.length === 0) return null;
    const [{ target_price, note, added_at }] = rows;
    return { targetPrice: target_price, note, addedAt: iso(added_at) };
  },
  async write(sql, key, { targetPrice, note, addedAt }) {
    await sql.query(
      `INSERT INTO watchlist (item_id, target_price, note, added_at) VALUES ($1, $2, $3, $4)
       ON CONFLICT (item_id) DO UPDATE SET target_price = excluded.target_price,
         note = excluded.note, added_at = excluded.added_at`,
      [Number(key), targetPrice, note, addedAt],
    );
  },
  async remove(sql, key) {
    await sql.query('DELETE FROM watchlist WHERE item_id = $1', [Number(key)]);
  },
  references: (key) => ({ items: [Number(key)], maps: [], recipes: [] }),
};

// A recipe's id on this device, or null when its list doesn't have it, or has another one there.
export async function recipeId(sql: Sql, recipe: RecipeRef): Promise<number | null> {
  const { rows } = await sql.query<{ id: number }>(
    `SELECT id FROM recipes WHERE profession_id = $1 AND tier = $2 AND recipe_index = $3
        AND result_item_id = $4`,
    [recipe.professionId, recipe.tier, recipe.index, recipe.itemId],
  );
  return rows[0]?.id ?? null;
}

type RecipeRow = {
  profession_id: number;
  tier: number;
  recipe_index: number;
  result_item_id: number;
};
const RECIPE = 'r.profession_id, r.tier, r.recipe_index, r.result_item_id';
const recipeRef = (row: RecipeRow): RecipeRef => ({
  professionId: row.profession_id,
  tier: row.tier,
  index: row.recipe_index,
  itemId: row.result_item_id,
});

// There's one plan, so its key says nothing.
export const craftPlan: BodyOf<CraftPlanBody> = {
  async read(sql) {
    const entries = await sql.query<RecipeRow & { times: number; additive: boolean }>(
      `SELECT ${RECIPE}, c.times, c.additive
         FROM craft_list c JOIN recipes r ON r.id = c.recipe_id ORDER BY c.position`,
    );
    const itself = await sql.query<RecipeRow & { item_id: number }>(
      `SELECT ${RECIPE}, c.item_id
         FROM craft_itself c JOIN recipes r ON r.id = c.recipe_id ORDER BY c.item_id`,
    );
    return {
      entries: entries.rows.map((row) => ({
        recipe: recipeRef(row),
        times: row.times,
        additive: row.additive,
      })),
      craftItself: itself.rows.map((row) => ({ itemId: row.item_id, recipe: recipeRef(row) })),
    };
  },
  async write(sql, key, { entries, craftItself }) {
    await this.remove(sql, key);
    for (const [position, { recipe, times, additive }] of entries.entries()) {
      await sql.query(
        `INSERT INTO craft_list (recipe_id, times, position, additive) VALUES ($1, $2, $3, $4)
         ON CONFLICT DO NOTHING`,
        [await recipeId(sql, recipe), times, position, additive],
      );
    }
    for (const { itemId, recipe } of craftItself) {
      await sql.query(
        'INSERT INTO craft_itself (item_id, recipe_id) VALUES ($1, $2) ON CONFLICT DO NOTHING',
        [itemId, await recipeId(sql, recipe)],
      );
    }
  },
  async remove(sql) {
    await sql.query('DELETE FROM craft_list');
    await sql.query('DELETE FROM craft_itself');
  },
  references: (_key, { entries, craftItself }) => ({
    items: craftItself.map(({ itemId }) => itemId),
    maps: [],
    recipes: [...entries, ...craftItself].map(({ recipe }) => recipe),
  }),
};

export const trainingSession: BodyOf<TrainingBody> = {
  async read(sql, key) {
    const { rows } = await sql.query<{
      id: string;
      map_id: number | null;
      map_name_raw: string | null;
      started_at: Date;
      ended_at: Date;
      exp_gained: number;
      levels_gained: number;
      deaths: number;
      exp_lost: number;
      mesos_gained: number | null;
      used_read: boolean;
    }>(
      `SELECT id, map_id, map_name_raw, started_at, ended_at, exp_gained::float8 AS exp_gained,
              levels_gained, deaths, exp_lost::float8 AS exp_lost,
              mesos_gained::float8 AS mesos_gained, used_read
         FROM training_sessions WHERE uid = $1`,
      [key],
    );
    if (rows.length === 0) return null;
    const [found] = rows;
    const readings = await sql.query<{
      at: Date;
      exp: number;
      percent_hundredths: number;
      mesos: number | null;
    }>(
      `SELECT at, exp::float8 AS exp, percent_hundredths, mesos::float8 AS mesos
         FROM exp_readings WHERE session_id = $1 ORDER BY at`,
      [found.id],
    );
    const itemsIn = async (table: 'training_loot' | 'training_used') => {
      const items = await sql.query<{ name: string; item_id: number | null; count: number }>(
        `SELECT name, item_id, count FROM ${table} WHERE session_id = $1 ORDER BY name`,
        [found.id],
      );
      return items.rows.map(({ name, item_id, count }) => ({ name, itemId: item_id, count }));
    };
    return {
      mapId: found.map_id,
      mapNameRaw: found.map_name_raw,
      startedAt: iso(found.started_at),
      endedAt: iso(found.ended_at),
      expGained: found.exp_gained,
      levelsGained: found.levels_gained,
      deaths: found.deaths,
      expLost: found.exp_lost,
      mesosGained: found.mesos_gained,
      readings: readings.rows.map((row) => [
        iso(row.at),
        row.exp,
        row.percent_hundredths,
        row.mesos,
      ]),
      loot: await itemsIn('training_loot'),
      used: found.used_read ? await itemsIn('training_used') : null,
    };
  },
  async write(sql, key, body) {
    const { rows } = await sql.query<{ id: string }>(
      `INSERT INTO training_sessions (uid, map_id, map_name_raw, started_at, ended_at, exp_gained,
                                      levels_gained, deaths, exp_lost, mesos_gained, used_read)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
       ON CONFLICT (uid) DO UPDATE SET map_id = excluded.map_id,
         map_name_raw = excluded.map_name_raw, started_at = excluded.started_at,
         ended_at = excluded.ended_at, exp_gained = excluded.exp_gained,
         levels_gained = excluded.levels_gained, deaths = excluded.deaths,
         exp_lost = excluded.exp_lost, mesos_gained = excluded.mesos_gained,
         used_read = excluded.used_read
       RETURNING id`,
      [
        key,
        body.mapId,
        body.mapNameRaw,
        body.startedAt,
        body.endedAt,
        body.expGained,
        body.levelsGained,
        body.deaths,
        body.expLost,
        body.mesosGained,
        body.used !== null,
      ],
    );
    const [{ id }] = rows;
    await sql.query('DELETE FROM exp_readings WHERE session_id = $1', [id]);
    // In one statement: a long session has thousands.
    await sql.query(
      `INSERT INTO exp_readings (session_id, at, exp, percent_hundredths, mesos)
       SELECT $1, (row->>0)::timestamptz, (row->>1)::bigint, (row->>2)::smallint, (row->>3)::bigint
         FROM jsonb_array_elements($2::text::jsonb) AS row
       ON CONFLICT DO NOTHING`,
      [id, JSON.stringify(body.readings)],
    );
    for (const [table, items] of [
      ['training_loot', body.loot],
      ['training_used', body.used ?? []],
    ] as const) {
      await sql.query(`DELETE FROM ${table} WHERE session_id = $1`, [id]);
      await sql.query(
        `INSERT INTO ${table} (session_id, name, item_id, count)
         SELECT $1, name, "itemId", count
           FROM jsonb_to_recordset($2::text::jsonb) AS (name text, "itemId" integer, count integer)
         ON CONFLICT DO NOTHING`,
        [id, JSON.stringify(items)],
      );
    }
  },
  async remove(sql, key) {
    await sql.query('DELETE FROM training_sessions WHERE uid = $1', [key]); // and what's in it
  },
  references: (_key, { mapId, loot, used }) => ({
    items: [...loot, ...(used ?? [])].map(({ itemId }) => itemId).filter(isId),
    maps: [mapId].filter(isId),
    recipes: [],
  }),
};
