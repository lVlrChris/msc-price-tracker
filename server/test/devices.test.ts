import { copyFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { makeTestDatabase, type TestDatabase } from '../../electron/db/test-database.js';
import type { Link } from '../../electron/sync/link.js';
import { Sync, type SyncOptions } from '../../electron/sync/sync.js';
import { createApp } from '../src/app.ts';
import { Store } from '../src/store.ts';

// The app's side of sync with the real service: two devices, each with the app's own database and
// loop, and between them the service's requests without a network. It's in the service's tests and
// not the app's, because it needs the packages of both.

const SETUP_CODE = 'a-setup-code-for-tests';
const ADDRESS = 'https://sync.test';
const ORE = 4010000;
const CAP = 1002000;
const NEW_ITEM = 4099999; // in the game, but not in a device's list

let databases: TestDatabase[];
let folder: string;
let store: Store;
let server: ReturnType<typeof createApp>;
let online: boolean;
let devices: Device[];

beforeAll(async () => {
  databases = await Promise.all([makeTestDatabase(), makeTestDatabase()]);
}, 60_000);
afterAll(() => Promise.all(databases.map((db) => db.close())));

function openStore(file: string) {
  store = new Store(path.join(folder, file));
  server = createApp({ store, setupCode: SETUP_CODE });
}

beforeEach(async () => {
  folder = mkdtempSync(path.join(tmpdir(), 'sync-devices-'));
  openStore('sync.db');
  online = true;
  devices = [];
  vi.spyOn(console, 'error').mockImplementation(() => {});
  for (const db of databases) {
    await db.query(
      `TRUNCATE scan_sessions, shop_visits, shop_snapshots, price_records, price_fixes, shop_list,
                inventory_slots, inventory_tabs, sync_state, sync_documents, items, maps
       RESTART IDENTITY CASCADE`,
    );
    await db.query(
      `INSERT INTO items (id, name, category, is_cash) VALUES
         ($1, 'Bronze Ore', 'Etc', false), ($2, 'Red Bandana', 'Equip', false)`,
      [ORE, CAP],
    );
  }
});
afterEach(async () => {
  for (const device of devices) await device.sync.finish();
  store.close();
  rmSync(folder, { recursive: true });
  vi.restoreAllMocks();
});

type Device = { db: TestDatabase; sync: Sync; link: () => Link | null; data: string[] };

async function device(which: 0 | 1, options: Partial<SyncOptions> = {}, saved: Link | null = null) {
  const db = databases[which];
  let link = saved;
  const data: string[] = [];
  const sync = await Sync.open({
    db,
    link: {
      load: async () => link,
      save: async (next) => void (link = next),
      clear: () => void (link = null),
    },
    learn: async () => {},
    onData: (kinds) => void data.push(...kinds),
    fetch: async (url, init) => {
      if (!online) throw new TypeError('fetch failed');
      return server.request(String(url), init);
    },
    ...{ lookEveryMs: 5, askEveryMs: 20 },
    ...options,
  });
  sync.start();
  const made: Device = { db, sync, link: () => link, data };
  devices.push(made);
  return made;
}

// The PC with sync set up, and the laptop joined with a code from it.
async function pair(pc: Device, laptop: Device) {
  expect(await pc.sync.setUp(ADDRESS, SETUP_CODE, 'PC')).toEqual({ ok: true });
  await until(pc, 'up-to-date');
  const { code } = await pc.sync.pairCode();
  expect(await laptop.sync.join(ADDRESS, code, 'Laptop')).toEqual({ ok: true });
  await until(laptop, 'up-to-date');
}

const until = ({ sync }: Device, state: string) =>
  vi.waitFor(() => expect(sync.getStatus()).toMatchObject({ on: true, state }), WAIT);
const WAIT = { timeout: 5_000, interval: 5 };

const list = (db: TestDatabase, item: number, price: number) =>
  db.query(
    `INSERT INTO shop_list (item_id, quantity, bundle, price) VALUES ($1, 200, 100, $2)
     ON CONFLICT (item_id) DO UPDATE SET price = excluded.price`,
    [item, price],
  );
const prices = async ({ db }: Device) => {
  const { rows } = await db.query<{ item_id: number; price: number }>(
    'SELECT item_id, price::float8 AS price FROM shop_list ORDER BY item_id',
  );
  return Object.fromEntries(rows.map((row) => [row.item_id, row.price]));
};
const pricesBecome = (on: Device, expected: Record<number, number>) =>
  vi.waitFor(async () => expect(await prices(on)).toEqual(expected), WAIT);

async function startScan(db: TestDatabase) {
  const { rows } = await db.query<{ id: string }>(
    'INSERT INTO scan_sessions (started_at) VALUES (now()) RETURNING id',
  );
  await db.query(
    `INSERT INTO shop_visits (session_id, shop_title, seller_name, started_at, last_seen_at)
     VALUES ($1, 'cheap ores', 'Calbiin', now(), now())`,
    [rows[0].id],
  );
  return () => db.query('UPDATE scan_sessions SET ended_at = now() WHERE id = $1', [rows[0].id]);
}
const visits = async ({ db }: Device) =>
  (await db.query<{ count: number }>('SELECT count(*)::int AS count FROM shop_visits')).rows[0]
    .count;

it('gives a device that joins everything, and then passes changes both ways', async () => {
  const [pc, laptop] = await Promise.all([device(0), device(1)]);
  await list(pc.db, ORE, 900);
  await (
    await startScan(pc.db)
  )();
  await pair(pc, laptop);
  expect(await prices(laptop)).toEqual({ [ORE]: 900 });
  expect(await visits(laptop)).toBe(1);
  expect(laptop.data).toEqual(['shop-list', 'visit']);

  await list(laptop.db, CAP, 5000);
  await pricesBecome(pc, { [ORE]: 900, [CAP]: 5000 });
  await pc.db.query('DELETE FROM shop_list WHERE item_id = $1', [ORE]);
  await pricesBecome(laptop, { [CAP]: 5000 });
  expect((await laptop.sync.devices()).map(({ name, current }) => [name, current])).toEqual([
    ['PC', false],
    ['Laptop', true],
  ]);
});

it('keeps what only the joining device has, and the shared one where both have it', async () => {
  const [pc, laptop] = await Promise.all([device(0), device(1)]);
  await list(pc.db, ORE, 900);
  await list(laptop.db, ORE, 1);
  await list(laptop.db, CAP, 5000);
  await pair(pc, laptop);
  expect(await prices(laptop)).toEqual({ [ORE]: 900, [CAP]: 5000 });
  await pricesBecome(pc, { [ORE]: 900, [CAP]: 5000 });
});

it('keeps changes made while the server is away, and sends them when it is back', async () => {
  const [pc, laptop] = await Promise.all([device(0), device(1)]);
  await list(pc.db, ORE, 900);
  await pair(pc, laptop);
  online = false;
  await until(pc, 'offline');
  await list(pc.db, ORE, 950);
  await vi.waitFor(() => expect(pc.sync.getStatus()).toMatchObject({ waiting: 1 }), WAIT);
  expect(pc.link()!.syncedAt).not.toBeNull(); // for "since when", also after a restart
  online = true;
  await pricesBecome(laptop, { [ORE]: 950 });
  await until(pc, 'up-to-date');
});

it('sends a scan after it ends', async () => {
  const [pc, laptop] = await Promise.all([device(0), device(1)]);
  await pair(pc, laptop);
  const end = await startScan(pc.db);
  await list(pc.db, ORE, 900);
  await pricesBecome(laptop, { [ORE]: 900 });
  expect(await visits(laptop)).toBe(0);
  await end();
  await vi.waitFor(async () => expect(await visits(laptop)).toBe(1), WAIT);
});

it('goes on after a restart, with the connection it saved', async () => {
  const [pc, laptop] = await Promise.all([device(0), device(1)]);
  await pair(pc, laptop);
  await laptop.sync.finish();
  await list(pc.db, ORE, 900);
  await list(laptop.db, CAP, 5000); // noted by the database, whether the loop runs or not
  const restarted = await device(1, {}, laptop.link());
  await pricesBecome(restarted, { [ORE]: 900, [CAP]: 5000 });
  await pricesBecome(pc, { [ORE]: 900, [CAP]: 5000 });
});

it('starts with a kind that is new in an update, on devices that were paired before it', async () => {
  const [pc, laptop] = [await device(0), await device(1)];
  await pair(pc, laptop);
  for (const each of [pc, laptop]) await each.sync.finish();
  // As the version before left it: this kind wasn't tracked yet.
  await pc.db.query("DELETE FROM sync_state WHERE kind = 'watchlist'");
  await laptop.db.query("DELETE FROM sync_state WHERE kind = 'watchlist'");
  await pc.db.query('INSERT INTO watchlist (item_id, target_price) VALUES ($1, 700)', [ORE]);
  await device(0, {}, pc.link());
  const after = await device(1, {}, laptop.link());
  await vi.waitFor(async () => {
    const { rows } = await after.db.query('SELECT item_id FROM watchlist');
    expect(rows).toEqual([{ item_id: ORE }]);
  }, WAIT);
});

it('sends the last change when the app closes right after it', async () => {
  // Long waits: only closing can have sent it.
  const [pc, laptop] = await Promise.all([device(0, { lookEveryMs: 60_000 }), device(1)]);
  await pair(pc, laptop);
  await list(pc.db, ORE, 900);
  await pc.sync.finish();
  await pricesBecome(laptop, { [ORE]: 900 });
});

it('closes promptly when the server never answers', async () => {
  let stuck = false;
  const pc = await device(0, {
    lookEveryMs: 60_000,
    fetch: (url, init) =>
      stuck
        ? new Promise((_, reject) => {
            init!.signal!.addEventListener('abort', () => reject(init!.signal!.reason));
          })
        : Promise.resolve(server.request(String(url), init)),
  });
  expect(await pc.sync.setUp(ADDRESS, SETUP_CODE, 'PC')).toEqual({ ok: true });
  await until(pc, 'up-to-date');
  stuck = true;
  await list(pc.db, ORE, 900);
  const started = Date.now();
  await pc.sync.finish();
  expect(Date.now() - started).toBeLessThan(4_000);
});

it('closes promptly while the item list is downloading, and does not start again', async () => {
  const learn = vi.fn(() => new Promise<void>(() => {}));
  const pc = await device(0, { learn });
  await pc.sync.setUp(ADDRESS, SETUP_CODE, 'PC');
  await until(pc, 'up-to-date');
  fromAnother(NEW_ITEM, 1, LINE);
  await vi.waitFor(() => expect(learn).toHaveBeenCalled(), WAIT);
  const started = Date.now();
  await pc.sync.finish();
  expect(Date.now() - started).toBeLessThan(7_000);
  devices = []; // its loop never ends, so afterEach can't wait for it
  const asked = vi.spyOn(server, 'request');
  pc.sync.start();
  await new Promise((resolve) => setTimeout(resolve, 100));
  expect(asked).not.toHaveBeenCalled();
}, 10_000);

it('gives a server that was put back from an older copy what it lost', async () => {
  const [pc, laptop] = await Promise.all([device(0), device(1)]);
  await list(pc.db, ORE, 900);
  await pair(pc, laptop);
  online = false;
  await Promise.all([until(pc, 'offline'), until(laptop, 'offline')]);
  store.close();
  copyFileSync(path.join(folder, 'sync.db'), path.join(folder, 'older.db'));
  openStore('sync.db');
  online = true;
  await list(pc.db, ORE, 950);
  await pricesBecome(laptop, { [ORE]: 950 });
  await until(pc, 'up-to-date');

  const { serverId } = pc.link()!;
  online = false;
  await Promise.all([until(pc, 'offline'), until(laptop, 'offline')]);
  store.close();
  openStore('older.db');
  online = true;
  await vi.waitFor(() => expect(pc.link()!.serverId).not.toBe(serverId), WAIT);
  await Promise.all([until(pc, 'up-to-date'), until(laptop, 'up-to-date')]);
  await pricesBecome(pc, { [ORE]: 950 });
  const kept = store.changes({ id: '', spaceId: 1 }, 'shop-list', 0).documents;
  expect(kept.map(({ body }) => body)).toMatchObject([{ price: 950 }]);
});

it('can be paired again after it was removed, with the changes it made since', async () => {
  const [pc, laptop] = await Promise.all([device(0), device(1)]);
  await list(pc.db, ORE, 900);
  await pair(pc, laptop);
  await pc.sync.removeDevice(laptop.link()!.deviceId);
  await until(laptop, 'not-paired');
  await list(laptop.db, ORE, 950);
  const { code } = await pc.sync.pairCode();
  expect(await laptop.sync.join(ADDRESS, code, 'Laptop')).toEqual({ ok: true });
  await pricesBecome(pc, { [ORE]: 950 });
});

it('stops when turned off, and starts like a new device after that', async () => {
  const [pc, laptop] = await Promise.all([device(0), device(1)]);
  await list(pc.db, ORE, 900);
  await pair(pc, laptop);
  await laptop.sync.turnOff();
  expect(laptop.sync.getStatus()).toEqual({ on: false });
  expect(laptop.link()).toBeNull();
  expect(await prices(laptop)).toEqual({ [ORE]: 900 }); // it keeps its data
  expect(await pc.sync.devices()).toHaveLength(1);
  await list(laptop.db, ORE, 1);
  const noted = await laptop.db.query('SELECT 1 FROM sync_documents');
  expect(noted.rows).toEqual([]);
  const { code } = await pc.sync.pairCode();
  await laptop.sync.join(ADDRESS, code, 'Laptop');
  await pricesBecome(laptop, { [ORE]: 900 });
});

it('refuses a wrong code and a wrong address, and stays off', async () => {
  const pc = await device(0);
  expect(await pc.sync.setUp(ADDRESS, 'not-the-setup-code', 'PC')).toMatchObject({ ok: false });
  expect(await pc.sync.join(ADDRESS, 'ABCD-EFGH', 'PC')).toMatchObject({ ok: false });
  expect(await pc.sync.setUp('http://sync.test', SETUP_CODE, 'PC')).toMatchObject({ ok: false });
  online = false;
  expect(await pc.sync.setUp(ADDRESS, SETUP_CODE, 'PC')).toMatchObject({ ok: false });
  expect(pc.sync.getStatus()).toEqual({ on: false });
});

// What another device would send, put on the server directly.
const fromAnother = (key: number, format: number, body: Record<string, unknown>) =>
  store.push({ id: '', spaceId: 1 }, [
    { kind: 'shop-list', key: String(key), format, changedAt: new Date().toISOString(), body },
  ]);
const LINE = { quantity: 1, bundle: 1, price: 70, addedAt: '2026-12-20T12:00:00.000Z' };

it('pauses only the kind that comes in a newer format, without overwriting it', async () => {
  const [pc, laptop] = await Promise.all([device(0), device(1)]);
  await pair(pc, laptop);
  fromAnother(CAP, 2, { ...LINE, color: 'red' });
  const paused = [{ kind: 'shop-list', why: 'newer-format' }];
  await vi.waitFor(() => expect(pc.sync.getStatus()).toMatchObject({ paused }), WAIT);
  await list(pc.db, CAP, 5);
  await (
    await startScan(pc.db)
  )();
  await vi.waitFor(async () => expect(await visits(laptop)).toBe(1), WAIT); // the rest goes on
  const kept = store.changes({ id: '', spaceId: 1 }, 'shop-list', 0).documents;
  expect(kept).toMatchObject([{ format: 2, body: { color: 'red' } }]);
  expect(await prices(pc)).toEqual({ [CAP]: 5 });
});

it('pauses a kind with a document that is not what it should be', async () => {
  const pc = await device(0);
  await pc.sync.setUp(ADDRESS, SETUP_CODE, 'PC');
  await until(pc, 'up-to-date');
  fromAnother(CAP, 1, { ...LINE, quantity: 'many' });
  const paused = [{ kind: 'shop-list', why: 'unreadable' }];
  await vi.waitFor(() => expect(pc.sync.getStatus()).toMatchObject({ paused }), WAIT);
  expect(await prices(pc)).toEqual({});
});

it('downloads the item list again for an item it does not know', async () => {
  const learn = vi.fn(async () => {
    await databases[0].query(
      `INSERT INTO items (id, name, category, is_cash) VALUES ($1, 'New Hat', 'Equip', false)`,
      [NEW_ITEM],
    );
  });
  const pc = await device(0, { learn });
  await pc.sync.setUp(ADDRESS, SETUP_CODE, 'PC');
  await until(pc, 'up-to-date');
  fromAnother(NEW_ITEM, 1, LINE);
  await pricesBecome(pc, { [NEW_ITEM]: 70 });
  expect(learn).toHaveBeenCalledExactlyOnceWith({ items: [NEW_ITEM], maps: [], recipes: [] });
});

it('pauses when the item is not in the list either, and saves nothing', async () => {
  const learn = vi.fn(async () => {});
  const pc = await device(0, { learn });
  await pc.sync.setUp(ADDRESS, SETUP_CODE, 'PC');
  await until(pc, 'up-to-date');
  fromAnother(NEW_ITEM, 1, LINE);
  const paused = [{ kind: 'shop-list', why: 'unknown-items' }];
  await vi.waitFor(() => expect(pc.sync.getStatus()).toMatchObject({ paused }), WAIT);
  expect(learn).toHaveBeenCalledOnce();
  expect(await prices(pc)).toEqual({});
});
