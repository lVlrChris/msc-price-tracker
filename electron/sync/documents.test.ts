import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { SyncDocument, SyncKind, TrainingBody } from '../../shared/sync.js';
import { makeTestDatabase, type TestDatabase } from '../db/test-database.js';
import { savePriceFix, type PriceFix } from '../prices/price-fixes.js';
import { checkDocument } from './checks.js';
import { applyDocument, readDocument, type Applied } from './documents.js';
import {
  countPending,
  markSent,
  pendingDocuments,
  queueUntracked,
  startTracking,
  SYNC_KINDS,
  withoutSync,
} from './tracking.js';

// Two devices, each with a database of its own, that hand each other documents. There's no server
// yet: send() is what it will do, without the network in between.
let pc: TestDatabase;
let laptop: TestDatabase;

const KINDS: SyncKind[] = ['shop-list', 'inventory-tab', 'visit'];
const ORE = 4010000;
const CAP = 1002000;

beforeAll(async () => {
  [pc, laptop] = await Promise.all([makeTestDatabase(), makeTestDatabase()]);
  for (const device of [pc, laptop]) {
    await device.query(
      `INSERT INTO items (id, name, category, is_cash) VALUES
         ($1, 'Bronze Ore', 'Etc', false), ($2, 'Red Bandana', 'Equip', false)`,
      [ORE, CAP],
    );
    await device.query(
      `INSERT INTO maps (id, name, street_name) VALUES (910000001, 'Free Market 1', 'Free Market')`,
    );
  }
}, 60_000);

afterAll(async () => {
  await Promise.all([pc?.close(), laptop?.close()]);
});

beforeEach(async () => {
  for (const device of [pc, laptop]) {
    await device.query(
      `TRUNCATE scan_sessions, shop_visits, shop_snapshots, price_records, price_fixes, shop_list,
                inventory_slots, inventory_tabs, watchlist, craft_list, craft_itself,
                training_sessions, exp_readings, training_loot, training_used,
                recipes, recipe_ingredients, sync_state, sync_documents RESTART IDENTITY`,
    );
    for (const kind of SYNC_KINDS) await startTracking(device, kind);
  }
});

const take = (device: TestDatabase) =>
  device.transaction(async (tx) => {
    const documents: SyncDocument[] = [];
    for (const change of await pendingDocuments(tx, 100)) {
      documents.push(await readDocument(tx, change));
    }
    // As they'd arrive: only what JSON can carry.
    return JSON.parse(JSON.stringify(documents)) as SyncDocument[];
  });

const apply = (device: TestDatabase, document: SyncDocument): Promise<Applied> =>
  device.transaction((tx) => applyDocument(tx, document));

// Everything new on one device goes to the other.
async function send(from: TestDatabase, to: TestDatabase): Promise<Applied['kind'][]> {
  const results: Applied['kind'][] = [];
  for (const document of await take(from)) {
    results.push((await apply(to, document)).kind);
    await markSent(from, document);
  }
  return results;
}

const listOre = (device: TestDatabase, price: number) =>
  device.query(
    `INSERT INTO shop_list (item_id, quantity, bundle, price) VALUES ($1, 200, 100, $2)
     ON CONFLICT (item_id) DO UPDATE SET price = excluded.price`,
    [ORE, price],
  );
const orePrice = async (device: TestDatabase) =>
  (
    await device.query<{ price: number }>(
      'SELECT price::float8 AS price FROM shop_list WHERE item_id = $1',
      [ORE],
    )
  ).rows[0]?.price;

// A scan with one visit, one snapshot and two prices. Returns the visit's number on this device.
async function scanShop(device: TestDatabase, { running = false, seller = 'Calbiin' } = {}) {
  const scan = await device.query<{ id: string }>(
    `INSERT INTO scan_sessions (started_at, ended_at, source_window)
     VALUES ('2026-12-19 20:00Z', $1, 'MapleStory') RETURNING id`,
    [running ? null : '2026-12-19T20:30:00Z'],
  );
  const visit = await device.query<{ id: string }>(
    `INSERT INTO shop_visits (session_id, shop_title, seller_name, started_at, last_seen_at, map_id,
                              map_name_raw, channel)
     VALUES ($1, 'cheap ores', $2, '2026-12-19 20:01Z', '2026-12-19 20:02Z', 910000001,
             'Free Market 1', 3) RETURNING id`,
    [scan.rows[0].id, seller],
  );
  const snapshot = await device.query<{ id: string }>(
    `INSERT INTO shop_snapshots (visit_id, captured_at, image_hash)
     VALUES ($1, '2026-12-19 20:01Z', 'abc') RETURNING id`,
    [visit.rows[0].id],
  );
  await device.query(
    `INSERT INTO price_records (snapshot_id, slot, item_name_raw, name_truncated, bundle_size, price,
                                raw_price_text, ocr_confidence, sold_out, item_id, item_source)
     VALUES ($1, 0, 'Bronze 0re', false, 100, 8888888888, '8,888,888,888', 91, false, $2, 'fuzzy'),
            ($1, 1, 'Red Ban', true, null, null, '8?9', 40, true, $3, 'tooltip')`,
    [snapshot.rows[0].id, ORE, CAP],
  );
  return Number(visit.rows[0].id);
}

// Every document a device holds, in full, whatever was sent before.
async function everything(device: TestDatabase): Promise<SyncDocument[]> {
  const { rows } = await device.query<{ kind: SyncKind; key: string; deleted: boolean }>(
    'SELECT kind, key, deleted FROM sync_documents ORDER BY kind, key',
  );
  return Promise.all(rows.map((row) => readDocument(device, { ...row, changedAt: '' })));
}

describe('noting changes', () => {
  it('notes nothing while sync is off', async () => {
    await pc.query('TRUNCATE sync_state');
    await listOre(pc, 500);
    await scanShop(pc);
    expect(await pendingDocuments(pc, 100)).toEqual([]);
  });

  it('notes a document once, however often it changes', async () => {
    await listOre(pc, 500);
    await listOre(pc, 600);
    expect(await pendingDocuments(pc, 100)).toMatchObject([
      { kind: 'shop-list', key: String(ORE), deleted: false },
    ]);
  });

  it('keeps a document waiting when it changes while being sent', async () => {
    await listOre(pc, 500);
    const [sending] = await pendingDocuments(pc, 100);
    await listOre(pc, 600);
    await markSent(pc, sending);
    expect(await pendingDocuments(pc, 100)).toHaveLength(1);
  });

  it('holds back the visits of a running scan until it ends', async () => {
    await scanShop(pc, { running: true });
    expect(await pendingDocuments(pc, 100)).toEqual([]);
    await pc.query('UPDATE scan_sessions SET ended_at = now()');
    expect(await pendingDocuments(pc, 100)).toMatchObject([{ kind: 'visit' }]);
  });

  it('sends a visit again when one of its rows gets its item', async () => {
    await scanShop(pc);
    await send(pc, laptop);
    await pc.query(`UPDATE price_records SET item_source = 'tooltip' WHERE slot = 0`);
    expect(await take(pc)).toMatchObject([{ kind: 'visit' }]);
  });

  it('keeps quiet about changes made without sync, and only those', async () => {
    await scanShop(pc);
    await send(pc, laptop);
    await pc.transaction(async (tx) => {
      await withoutSync(tx, () => tx.query(`UPDATE price_records SET item_source = 'exact'`));
      await tx.query('INSERT INTO shop_list (item_id, quantity) VALUES ($1, 1)', [CAP]);
    });
    expect(await pendingDocuments(pc, 100)).toMatchObject([{ kind: 'shop-list' }]);
  });

  it('queues what was there before sync was turned on', async () => {
    await pc.query('TRUNCATE sync_state');
    await listOre(pc, 500);
    await scanShop(pc);
    await pc.query(
      `INSERT INTO inventory_tabs (owner, tab, read_at) VALUES ('storage', 'All', now())`,
    );
    for (const kind of KINDS) {
      await startTracking(pc, kind);
      expect(await queueUntracked(pc, kind)).toBe(1);
    }
    expect(await send(pc, laptop)).toEqual(['applied', 'applied', 'applied']);
    expect(await everything(laptop)).toEqual(await everything(pc));
  });
});

describe('two devices', () => {
  it('have the same visit, down to each price', async () => {
    await scanShop(pc);
    expect(await send(pc, laptop)).toEqual(['applied']);
    const documents = await everything(laptop);
    expect(documents).toEqual(await everything(pc));
    expect(documents).toMatchObject([
      {
        body: {
          sellerName: 'Calbiin',
          scan: { endedAt: '2026-12-19T20:30:00.000Z' },
          snapshots: [{ prices: [{ price: 8888888888 }, { price: null, itemSource: 'tooltip' }] }],
        },
      },
    ]);
  });

  it('keep their own scans apart, though both number them from 1', async () => {
    expect(await scanShop(pc, { seller: 'Calbiin' })).toBe(1);
    expect(await scanShop(laptop, { seller: 'Windia' })).toBe(1);
    await send(pc, laptop);
    await send(laptop, pc);
    for (const device of [pc, laptop]) {
      const { rows } = await device.query('SELECT seller_name FROM shop_visits ORDER BY 1');
      expect(rows).toEqual([{ seller_name: 'Calbiin' }, { seller_name: 'Windia' }]);
    }
  });

  it('put two visits of one scan in one scan', async () => {
    await scanShop(pc);
    await pc.query(
      `INSERT INTO shop_visits (session_id, shop_title, seller_name, started_at, last_seen_at)
       SELECT id, 'scrolls', 'Windia', started_at, ended_at FROM scan_sessions`,
    );
    await send(pc, laptop);
    const { rows } = await laptop.query(
      'SELECT (SELECT count(*)::int FROM scan_sessions) AS scans, count(*)::int AS visits FROM shop_visits',
    );
    expect(rows).toEqual([{ scans: 1, visits: 2 }]);
  });

  it("don't send back what they received", async () => {
    await listOre(pc, 500);
    await scanShop(pc);
    await send(pc, laptop);
    expect(await pendingDocuments(laptop, 100)).toEqual([]);
  });

  it('replace an inventory tab, with the slots that emptied', async () => {
    const readSlots = (device: TestDatabase, slots: number[]) =>
      device.transaction(async (tx) => {
        await tx.query('DELETE FROM inventory_slots');
        await tx.query(
          `INSERT INTO inventory_tabs (owner, tab, read_at) VALUES ('character', 'Set Up', now())
           ON CONFLICT (owner, tab) DO UPDATE SET read_at = excluded.read_at`,
        );
        for (const slot of slots) {
          await tx.query(
            `INSERT INTO inventory_slots
               (owner, tab, slot, state, item_id, shared_ids, quantity, pixels_key, picture, seen_at)
             VALUES ('character', 'Set Up', $1, 'shared', null, '[2040000,2040001]', 12, 'k', 'data:', now())`,
            [slot],
          );
        }
      });
    await readSlots(pc, [0, 1, 2]);
    await send(pc, laptop);
    await readSlots(laptop, [1]);
    await send(laptop, pc);
    expect(await everything(pc)).toEqual(await everything(laptop));
    expect(await everything(pc)).toMatchObject([
      { key: 'character/Set Up', body: { slots: [{ slot: 1, sharedIds: [2040000, 2040001] }] } },
    ]);
  });
});

describe('price fixes', () => {
  const fix = (device: TestDatabase, slot: number, change: PriceFix) =>
    device.transaction(async (tx) => {
      const { rows } = await tx.query<{ id: string }>(
        'SELECT id FROM price_records WHERE slot = $1',
        [slot],
      );
      return savePriceFix(tx, Number(rows[0].id), change);
    });
  const priced = (price: number, bundle = 1): PriceFix => ({ kind: 'price', price, bundle });
  const shown = async (device: TestDatabase) => {
    const { rows } = await device.query<{
      price: number | null;
      bundle: number | null;
      source: string;
      out: boolean;
    }>(
      `SELECT price::float8 AS price, bundle_size AS bundle, price_source AS source,
              excluded_at IS NOT NULL AS out FROM price_records ORDER BY slot`,
    );
    return rows.map(({ price, bundle, source, out }) =>
      [price, bundle, source, ...(out ? ['out'] : [])].join(' '),
    );
  };
  const both = async () => {
    const onPc = await shown(pc);
    expect(await shown(laptop)).toEqual(onPc);
    return onPc;
  };
  const READ = '8888888888 100 ocr';

  beforeEach(async () => {
    await scanShop(pc);
    await send(pc, laptop);
  });

  it('keep both when each device fixes another price of one visit', async () => {
    await fix(pc, 0, priced(500, 10));
    await fix(laptop, 1, priced(850));
    const [fromPc, fromLaptop] = [await take(pc), await take(laptop)];
    for (const document of fromPc) await apply(laptop, document);
    for (const document of fromLaptop) await apply(pc, document);
    expect(await both()).toEqual(['500 10 manual', '850 1 manual']);
  });

  it('send only the fix, not the visit', async () => {
    await fix(pc, 1, priced(850));
    expect(await take(pc)).toMatchObject([
      { kind: 'price-fix', body: { snapshot: 0, row: 1, fix: priced(850) } },
    ]);
  });

  it('keep a correction on one device and leaving it out on the other', async () => {
    await fix(pc, 0, priced(500));
    await fix(laptop, 0, { kind: 'excluded', excluded: true });
    await send(pc, laptop);
    await send(laptop, pc);
    expect((await both())[0]).toBe('500 1 manual out');
    await fix(pc, 0, { kind: 'excluded', excluded: false });
    await send(pc, laptop);
    expect((await both())[0]).toBe('500 1 manual');
  });

  it('let the latest correction of the same price win, in whichever order they arrive', async () => {
    await fix(pc, 0, priced(500));
    await new Promise((resolve) => setTimeout(resolve, 5));
    await fix(laptop, 0, priced(600));
    await send(laptop, pc);
    await send(pc, laptop);
    expect((await both())[0]).toBe('600 1 manual');
  });

  it('count as later than the fix they were made after, even with a clock behind', async () => {
    await fix(pc, 0, priced(500));
    await pc.query(`UPDATE price_fixes SET at = at + interval '1 minute'`);
    await send(pc, laptop);
    await fix(laptop, 0, priced(600));
    await send(laptop, pc);
    expect((await both())[0]).toBe('600 1 manual');
  });

  it('stay when the visit arrives again without them', async () => {
    await fix(laptop, 1, priced(850));
    await pc.query(`UPDATE price_records SET item_source = 'tooltip' WHERE slot = 0`);
    expect(await send(pc, laptop)).toEqual(['applied']);
    expect(await shown(laptop)).toEqual([READ, '850 1 manual']);
  });

  it('wait for a visit that arrives after them', async () => {
    await fix(pc, 1, priced(850));
    const [late] = await take(pc);
    const visits = await everything(pc);
    await laptop.query(
      'TRUNCATE scan_sessions, shop_visits, shop_snapshots, price_records, sync_documents',
    );
    expect(await apply(laptop, late)).toEqual({ kind: 'applied' });
    const visit = visits.find(({ kind }) => kind === 'visit')!;
    await apply(laptop, { ...visit, changedAt: new Date().toISOString() });
    expect((await both())[1]).toBe('850 1 manual');
  });

  it('find the right row in a later snapshot', async () => {
    await pc.query(
      `WITH later AS (
         INSERT INTO shop_snapshots (visit_id, captured_at, image_hash)
         SELECT id, last_seen_at, 'def' FROM shop_visits RETURNING id)
       INSERT INTO price_records (snapshot_id, slot, item_name_raw, name_truncated, bundle_size,
                                  price, raw_price_text, ocr_confidence)
       SELECT id, 2, 'Scroll', false, 1, 70, '70', 90 FROM later`,
    );
    await send(pc, laptop);
    await fix(pc, 2, priced(7000));
    await send(pc, laptop);
    expect(await both()).toEqual([READ, '  ocr', '7000 1 manual']);
  });

  it('are refused for a reading that is gone', async () => {
    expect(await pc.transaction((tx) => savePriceFix(tx, 999, priced(1)))).toBe(false);
  });
});

// The journal's recipes, in an order of the device's own, so their ids differ.
async function learnRecipes(device: TestDatabase, places: [index: number, makes: number][]) {
  for (const [index, makes] of places) {
    await device.query(
      `INSERT INTO recipes (profession_id, profession, tier, recipe_index, result_item_id,
                            result_count, meso)
       VALUES (1, 'Smithing', 2, $1, $2, 1, 0)`,
      [index, makes],
    );
  }
}

describe('the watchlist', () => {
  it('is the same on both, also after taking an item off', async () => {
    await pc.query(
      `INSERT INTO watchlist (item_id, target_price, note) VALUES ($1, 9999999999, 'for gloves'), ($2, null, null)`,
      [ORE, CAP],
    );
    expect(await send(pc, laptop)).toEqual(['applied', 'applied']);
    expect(await everything(laptop)).toEqual(await everything(pc));
    expect(await everything(laptop)).toMatchObject([
      { key: String(CAP), body: { targetPrice: null } },
      { key: String(ORE), body: { targetPrice: 9999999999, note: 'for gloves' } },
    ]);
    await laptop.query('DELETE FROM watchlist WHERE item_id = $1', [ORE]);
    await send(laptop, pc);
    expect((await pc.query('SELECT item_id FROM watchlist')).rows).toEqual([{ item_id: CAP }]);
  });
});

describe('the craft plan', () => {
  // As the app saves it: everything out, and everything in again.
  const savePlan = (device: TestDatabase, makes: number[]) =>
    device.transaction(async (tx) => {
      await tx.query('DELETE FROM craft_list');
      await tx.query('DELETE FROM craft_itself');
      for (const [position, item] of makes.entries()) {
        await tx.query(
          `INSERT INTO craft_list (recipe_id, times, position, additive)
           SELECT id, 3, $2, true FROM recipes WHERE result_item_id = $1`,
          [item, position],
        );
        await tx.query(
          'INSERT INTO craft_itself (item_id, recipe_id) SELECT $1, id FROM recipes WHERE result_item_id = $1',
          [item],
        );
      }
    });
  const planned = async (device: TestDatabase) => {
    const { rows } = await device.query<{ item: number }>(
      `SELECT r.result_item_id AS item FROM craft_list c JOIN recipes r ON r.id = c.recipe_id
        ORDER BY c.position`,
    );
    return rows.map((row) => row.item);
  };

  it('keeps its recipes and their order, though recipes have other ids there', async () => {
    await learnRecipes(pc, [
      [0, ORE],
      [1, CAP],
    ]);
    await learnRecipes(laptop, [
      [1, CAP],
      [0, ORE],
    ]);
    await savePlan(pc, [CAP, ORE]);
    expect(await send(pc, laptop)).toEqual(['applied']); // one document, however many rows
    expect(await planned(laptop)).toEqual([CAP, ORE]);
    expect(await everything(laptop)).toEqual(await everything(pc));
    await savePlan(laptop, []);
    await send(laptop, pc);
    expect(await planned(pc)).toEqual([]);
  });

  it('waits when the recipe in that place is another one here', async () => {
    await learnRecipes(pc, [[0, ORE]]);
    await learnRecipes(laptop, [[0, CAP]]);
    await savePlan(pc, [ORE]);
    const recipe = { professionId: 1, tier: 2, index: 0, itemId: ORE };
    const [document] = await take(pc);
    expect(await apply(laptop, document)).toMatchObject({
      kind: 'missing',
      references: { recipes: [recipe, recipe] },
    });
    expect(await planned(laptop)).toEqual([]);
  });

  it("isn't sent by a device that never made one", async () => {
    expect(await queueUntracked(pc, 'craft-plan')).toBe(0);
  });
});

describe('training', () => {
  async function train(device: TestDatabase, minutesAgo: number, used = true) {
    const { rows } = await device.query<{ id: string }>(
      `INSERT INTO training_sessions (map_id, map_name_raw, started_at, ended_at, exp_gained,
                                      levels_gained, deaths, exp_lost, mesos_gained, used_read)
       VALUES (910000001, 'Free Market 1', now() - interval '3 hours',
               now() - make_interval(mins => $1), 5000000000, 1, 2, 300, 12345, $2) RETURNING id`,
      [minutesAgo, used],
    );
    await device.query(
      `INSERT INTO exp_readings (session_id, at, exp, percent_hundredths, mesos)
       VALUES ($1, '2026-12-19 20:00:01.250Z', 5000000000, 5608, null),
              ($1, '2026-12-19 20:00:04Z', 5000000100, 5609, 12345)`,
      [rows[0].id],
    );
    await device.query(
      `INSERT INTO training_loot (session_id, name, item_id, count)
       VALUES ($1, 'Bronze Ore', $2, 12), ($1, 'Event Coin', null, 3)`,
      [rows[0].id, ORE],
    );
    if (used) {
      await device.query(
        `INSERT INTO training_used (session_id, name, item_id, count) VALUES ($1, 'Red Potion', null, 40)`,
        [rows[0].id],
      );
    }
  }

  it('is the same on both, with its readings, loot and what was used', async () => {
    await train(pc, 60);
    await train(pc, 30, false); // the quick slots weren't read
    expect(await send(pc, laptop)).toEqual(['applied', 'applied']);
    const documents = await everything(laptop);
    expect(documents).toEqual(await everything(pc));
    expect(documents.map(({ body }) => (body as TrainingBody).used).filter(Boolean)).toEqual([
      [{ name: 'Red Potion', itemId: null, count: 40 }],
    ]);
    expect(documents[0].body).toMatchObject({
      expGained: 5000000000,
      readings: [
        ['2026-12-19T20:00:01.250Z', 5000000000, 5608, null],
        ['2026-12-19T20:00:04.000Z', 5000000100, 5609, 12345],
      ],
      loot: [
        { name: 'Bronze Ore', itemId: ORE, count: 12 },
        { name: 'Event Coin', itemId: null },
      ],
    });
  });

  it('waits until 10 minutes after the last save', async () => {
    await train(pc, 9);
    expect(await countPending(pc, SYNC_KINDS)).toBe(0);
    expect(await take(pc)).toEqual([]);
    await pc.query(`UPDATE training_sessions SET ended_at = ended_at - interval '2 minutes'`);
    expect(await take(pc)).toMatchObject([{ kind: 'training' }]);
  });

  it('is replaced by a later version, and goes when it is deleted', async () => {
    await train(pc, 60);
    await send(pc, laptop);
    await pc.query(`DELETE FROM training_loot WHERE name = 'Event Coin'`);
    await send(pc, laptop);
    expect(await everything(laptop)).toEqual(await everything(pc));
    await pc.query('DELETE FROM training_sessions');
    expect(await take(pc)).toMatchObject([{ kind: 'training', body: null }]);
    await send(pc, laptop);
    const { rows } = await laptop.query('SELECT count(*)::int AS readings FROM exp_readings');
    expect(rows).toEqual([{ readings: 0 }]);
  });
});

it('checks what it reads: every kind passes its own check', async () => {
  await learnRecipes(pc, [[0, ORE]]);
  await listOre(pc, 500);
  await scanShop(pc);
  await pc.query(
    `INSERT INTO inventory_tabs (owner, tab, read_at) VALUES ('storage', 'All', now())`,
  );
  await pc.query('INSERT INTO watchlist (item_id) VALUES ($1)', [ORE]);
  await pc.query(
    'INSERT INTO craft_list (recipe_id, times, position) SELECT id, 1, 0 FROM recipes',
  );
  await pc.query(
    `INSERT INTO training_sessions (started_at, ended_at, exp_gained, levels_gained, deaths, exp_lost)
     VALUES ('2026-12-19 20:00Z', '2026-12-19 21:00Z', 0, 0, 0, 0)`,
  );
  await pc.transaction(async (tx) => {
    await savePriceFix(tx, 1, { kind: 'price', price: 500, bundle: 1 });
  });
  const documents = await take(pc);
  expect(documents.map(({ kind }) => kind).sort()).toEqual([...SYNC_KINDS].sort());
  for (const document of documents) {
    expect(checkDocument(document.kind, document)).toEqual({ ok: true, document });
  }
});

describe('deleting', () => {
  it('deletes the line on the other device, and it stays away', async () => {
    await listOre(pc, 500);
    const [old] = await take(pc);
    await send(pc, laptop);
    await laptop.query('DELETE FROM shop_list');
    expect(await send(laptop, pc)).toEqual(['applied']);
    expect(await orePrice(pc)).toBeUndefined();
    // The version from before arrives late: it must not bring the line back.
    expect(await apply(pc, old)).toEqual({ kind: 'older' });
    expect(await orePrice(pc)).toBeUndefined();
  });

  it('lets a line come back when you add it again', async () => {
    await listOre(pc, 500);
    await pc.query('DELETE FROM shop_list');
    await listOre(pc, 700);
    await send(pc, laptop);
    expect(await orePrice(laptop)).toBe(700);
  });

  it('deletes a visit with its prices', async () => {
    await scanShop(pc);
    await send(pc, laptop);
    await pc.query('DELETE FROM shop_visits');
    expect(await take(pc)).toMatchObject([{ kind: 'visit', body: null }]);
    await send(pc, laptop);
    const { rows } = await laptop.query('SELECT count(*)::int AS prices FROM price_records');
    expect(rows).toEqual([{ prices: 0 }]);
  });
});

describe('when both devices change the same line', () => {
  it('both end up with the latest change, whichever is sent first', async () => {
    for (const pcFirst of [true, false]) {
      await listOre(pc, 500);
      await new Promise((resolve) => setTimeout(resolve, 5));
      await listOre(laptop, 600 + Number(pcFirst));
      const [fromPc, fromLaptop] = [await take(pc), await take(laptop)];
      const orders = pcFirst ? [fromPc, fromLaptop] : [fromLaptop, fromPc];
      for (const document of orders.flat()) {
        await apply(pc, document);
        await apply(laptop, document);
      }
      expect(await orePrice(pc)).toBe(600 + Number(pcFirst));
      expect(await orePrice(laptop)).toBe(600 + Number(pcFirst));
    }
  });

  it('counts a change as newer than the one it was made after, even with a clock behind', async () => {
    await listOre(pc, 500);
    const [document] = await take(pc);
    const ahead = new Date(Date.now() + 60_000).toISOString(); // the PC's clock is a minute fast
    await apply(laptop, { ...document, changedAt: ahead });
    await listOre(laptop, 450);
    const [change] = await take(laptop);
    expect(new Date(change.changedAt).getTime()).toBe(new Date(ahead).getTime() + 1);
  });

  it('changes nothing when a document arrives twice', async () => {
    await scanShop(pc);
    const [document] = await take(pc);
    expect(await apply(laptop, document)).toEqual({ kind: 'applied' });
    expect(await apply(laptop, document)).toEqual({ kind: 'older' });
    const { rows } = await laptop.query('SELECT count(*)::int AS prices FROM price_records');
    expect(rows).toEqual([{ prices: 2 }]);
  });
});

describe('items and maps a device does not know', () => {
  it('saves nothing and says which are missing, so it can be tried again', async () => {
    await scanShop(pc);
    const [document] = await take(pc);
    await laptop.query('DELETE FROM items WHERE id = $1', [CAP]);
    await laptop.query('DELETE FROM maps');

    const missing = { items: [CAP], maps: [910000001], recipes: [] };
    expect(await apply(laptop, document)).toEqual({ kind: 'missing', references: missing });
    const { rows } = await laptop.query('SELECT count(*)::int AS scans FROM scan_sessions');
    expect(rows).toEqual([{ scans: 0 }]);

    await laptop.query(
      `INSERT INTO items (id, name, category, is_cash) VALUES ($1, 'Red Bandana', 'Equip', false)`,
      [CAP],
    );
    await laptop.query(
      `INSERT INTO maps (id, name, street_name) VALUES (910000001, 'Free Market 1', 'Free Market')`,
    );
    expect(await apply(laptop, document)).toEqual({ kind: 'applied' });
  });
});
