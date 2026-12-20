import { copyFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type {
  ChangesResponse,
  PairCode,
  Paired,
  PushResponse,
  SyncDevice,
  SyncEnvelope,
} from '../../shared/sync.js';
import { createApp } from './app.ts';
import { Store } from './store.ts';

// The service as devices see it: every test goes through its requests, on a real SQLite database
// in memory. Only the clock is ours.
const SETUP_CODE = 'a-setup-code-for-tests';
const MINUTE = 60_000;

let time: number;
let store: Store;
let app: ReturnType<typeof createApp>;
const now = () => time;

beforeEach(() => {
  time = Date.parse('2026-12-20T12:00:00Z');
  store = new Store(':memory:', now);
  app = createApp({ store, setupCode: SETUP_CODE, now });
});
afterEach(() => store.close());

async function ask(
  method: string,
  url: string,
  { key, body }: { key?: string; body?: unknown } = {},
) {
  const response = await app.request(url, {
    method,
    headers: { ...(key && { Authorization: `Bearer ${key}` }) },
    ...(body !== undefined && { body: typeof body === 'string' ? body : JSON.stringify(body) }),
  });
  const text = await response.text();
  return {
    status: response.status,
    body: text.startsWith('{') || text.startsWith('[') ? JSON.parse(text) : text,
  };
}

async function firstDevice(deviceName = 'PC'): Promise<Paired> {
  const { status, body } = await ask('POST', '/v1/spaces', {
    body: { setupCode: SETUP_CODE, deviceName },
  });
  expect(status).toBe(200);
  return body;
}
const pairCode = async (device: Paired): Promise<PairCode> =>
  (await ask('POST', '/v1/pair-codes', device)).body;
const pair = (code: string, deviceName = 'Laptop') =>
  ask('POST', '/v1/pair', { body: { code, deviceName } });
const join = async (device: Paired): Promise<Paired> =>
  (await pair((await pairCode(device)).code)).body;

// A shop list line, changed this many minutes after noon.
const line = (key: string, price: number | null, minutes = 0, format = 1): SyncEnvelope => ({
  kind: 'shop-list',
  key,
  format,
  changedAt: new Date(Date.parse('2026-12-20T12:00:00Z') + minutes * MINUTE).toISOString(),
  body: price === null ? null : { quantity: 200, price },
});

const tryPush = ({ key, serverId }: Paired, documents: unknown[], seen = 0) =>
  ask('POST', '/v1/push', { key, body: { serverId, seen, documents } });
const push = async (device: Paired, ...documents: SyncEnvelope[]): Promise<PushResponse> => {
  const { status, body } = await tryPush(device, documents);
  expect(status).toBe(200);
  return body;
};
const tryChanges = ({ key, serverId }: Paired, after = 0, kind = 'shop-list', seen = after) =>
  ask('GET', `/v1/changes?kind=${kind}&after=${after}&serverId=${serverId}&seen=${seen}`, { key });
const changes = async (device: Paired, after = 0, kind?: string): Promise<ChangesResponse> => {
  const { status, body } = await tryChanges(device, after, kind);
  expect(status).toBe(200);
  return body;
};

describe('pairing', () => {
  it('needs the setup code to start a space', async () => {
    const wrong = await ask('POST', '/v1/spaces', {
      body: { setupCode: 'something else entirely', deviceName: 'PC' },
    });
    expect(wrong).toMatchObject({ status: 403, body: { error: 'wrong-code' } });
    expect((await firstDevice()).key).toHaveLength(43);
  });

  it('takes a code as someone types it', async () => {
    const pc = await firstDevice();
    const { code } = await pairCode(pc);
    expect(code).toMatch(/^[2-9A-HJKMNP-Z]{4}-[2-9A-HJKMNP-Z]{4}$/);
    expect((await pair(` ${code.toLowerCase().replace('-', ' ')} `)).status).toBe(200);
  });

  it('takes a code once', async () => {
    const { code } = await pairCode(await firstDevice());
    expect((await pair(code)).status).toBe(200);
    expect(await pair(code)).toMatchObject({ status: 403, body: { error: 'wrong-code' } });
  });

  it('takes a code for ten minutes', async () => {
    const pc = await firstDevice();
    const { code, expiresAt } = await pairCode(pc);
    expect(expiresAt).toBe('2026-12-20T12:10:00.000Z');
    time += 10 * MINUTE;
    expect((await pair(code)).status).toBe(403);
  });

  it('replaces a code when you ask for another', async () => {
    const pc = await firstDevice();
    const { code: first } = await pairCode(pc);
    const { code: second } = await pairCode(pc);
    expect((await pair(first)).status).toBe(403);
    expect((await pair(second)).status).toBe(200);
  });

  it('stops someone trying codes, but not the devices already paired', async () => {
    const pc = await firstDevice();
    const { code } = await pairCode(pc);
    for (let i = 0; i < 10; i++) expect((await pair('AAAA-AAAA')).status).toBe(403);
    expect(await pair(code)).toMatchObject({ status: 429, body: { error: 'too-many-attempts' } });
    expect((await changes(pc)).documents).toEqual([]);
    time += 10 * MINUTE;
    expect((await pair((await pairCode(pc)).code)).status).toBe(200);
  });

  it('keeps no key or code that can be read back', async () => {
    const pc = await firstDevice();
    const { code } = await pairCode(pc);
    const kept = JSON.stringify([
      store['all']('SELECT * FROM devices'),
      store['all']('SELECT * FROM pair_codes'),
    ]);
    expect(kept).toContain('PC');
    expect(kept).not.toContain(pc.key);
    expect(kept).not.toContain(code);
    expect(kept).not.toContain(code.replace('-', ''));
  });
});

describe('devices', () => {
  it('lists them, and which one is asking', async () => {
    const pc = await firstDevice();
    time += 5 * MINUTE;
    const laptop = await join(pc);
    const { body } = await ask('GET', '/v1/devices', laptop);
    expect(body as SyncDevice[]).toMatchObject([
      { name: 'PC', current: false, addedAt: '2026-12-20T12:00:00.000Z' },
      { name: 'Laptop', current: true, addedAt: '2026-12-20T12:05:00.000Z' },
    ]);
    expect(body[0].lastSeenAt).toBe('2026-12-20T12:05:00.000Z'); // it asked for the code
  });

  it('lets a removed device in no more, and the others stay', async () => {
    const pc = await firstDevice();
    const laptop = await join(pc);
    await push(laptop, line('1', 500));
    expect((await ask('DELETE', `/v1/devices/${laptop.deviceId}`, pc)).status).toBe(204);
    expect(await tryChanges(laptop)).toMatchObject({ status: 401, body: { error: 'not-paired' } });
    expect((await changes(pc)).documents).toHaveLength(1);
  });

  it('deletes everything with the last device', async () => {
    const pc = await firstDevice();
    await push(pc, line('1', 500));
    await ask('DELETE', `/v1/devices/${pc.deviceId}`, pc);
    expect(store['all']('SELECT * FROM documents')).toEqual([]);
    expect(store['all']('SELECT * FROM spaces')).toEqual([]);
  });

  it("can't see or remove a device or document of another space", async () => {
    const pc = await firstDevice();
    const stranger = await firstDevice('Stranger');
    await push(pc, line('1', 500));
    expect((await changes(stranger)).documents).toEqual([]);
    expect((await ask('GET', '/v1/devices', stranger)).body).toHaveLength(1);
    expect((await ask('DELETE', `/v1/devices/${pc.deviceId}`, stranger)).status).toBe(404);
    expect((await changes(pc)).documents).toHaveLength(1);
  });

  it.each([
    ['GET', '/v1/devices'],
    ['DELETE', '/v1/devices/x'],
    ['POST', '/v1/pair-codes'],
    ['POST', '/v1/push'],
    ['GET', '/v1/changes'],
  ])('refuses %s %s without a key, or with a wrong one', async (method, url) => {
    expect((await ask(method, url)).status).toBe(401);
    expect((await ask(method, url, { key: 'wrong' })).status).toBe(401);
  });
});

describe('documents', () => {
  it('go from one device to the other as they were', async () => {
    const pc = await firstDevice();
    const laptop = await join(pc);
    const documents = [line('1', 500), line('2', null, 1)];
    expect(await push(pc, ...documents)).toEqual({ results: ['stored', 'stored'], lastChange: 2 });
    expect(await changes(laptop)).toEqual({ documents, readUpTo: 2, more: false });
  });

  it('come once: the next request starts after the last one', async () => {
    const pc = await firstDevice();
    await push(pc, line('1', 500), line('2', 600));
    expect(await changes(pc, 2)).toEqual({ documents: [], readUpTo: 2, more: false });
    await push(pc, line('1', 550, 5));
    expect(await changes(pc, 2)).toMatchObject({ documents: [{ key: '1' }], readUpTo: 3 });
    // A new device gets only the latest of each, in the order they changed.
    expect((await changes(pc)).documents.map(({ key }) => key)).toEqual(['2', '1']);
  });

  it('are read per kind', async () => {
    const pc = await firstDevice();
    const tab = { ...line('character/Use', 1), kind: 'inventory-tab' };
    await push(pc, line('1', 500), tab);
    expect((await changes(pc)).documents).toEqual([line('1', 500)]);
    expect((await changes(pc, 0, 'inventory-tab')).documents).toEqual([tab]);
  });

  it('keep the latest change, also when an older one arrives later', async () => {
    const pc = await firstDevice();
    await push(pc, line('1', 600, 10));
    expect(await push(pc, line('1', 500, 5))).toEqual({ results: ['older'], lastChange: 1 });
    expect((await changes(pc)).documents).toEqual([line('1', 600, 10)]);
  });

  it('can be sent again when the answer got lost', async () => {
    const pc = await firstDevice();
    await push(pc, line('1', 500));
    expect(await push(pc, line('1', 500))).toEqual({ results: ['stored'], lastChange: 1 });
    // At the very same moment, but something else: the one that came first stays.
    expect((await push(pc, line('1', 999))).results).toEqual(['older']);
  });

  it('are never replaced by an older format', async () => {
    const pc = await firstDevice();
    await push(pc, line('1', 500, 0, 2));
    expect((await push(pc, line('1', 600, 5, 1))).results).toEqual(['newer-format']);
    expect((await changes(pc)).documents).toEqual([line('1', 500, 0, 2)]);
  });

  it('come in pages, without missing or repeating any', async () => {
    const pc = await firstDevice();
    const keys = Array.from({ length: 1200 }, (_, i) => String(i));
    for (let i = 0; i < keys.length; i += 400) {
      await push(pc, ...keys.slice(i, i + 400).map((key) => line(key, 1)));
    }
    const read: string[] = [];
    let page: ChangesResponse = { documents: [], readUpTo: 0, more: true };
    let pages = 0;
    while (page.more) {
      page = await changes(pc, page.readUpTo);
      read.push(...page.documents.map(({ key }) => key));
      pages++;
    }
    expect(read).toEqual(keys);
    expect(pages).toBe(3);
  });

  it('end a page early when they are large', async () => {
    const pc = await firstDevice();
    const large = (key: string) => ({ ...line(key, 1), body: { picture: 'x'.repeat(3_000_000) } });
    await push(pc, large('1'), large('2'), large('3'));
    expect(await changes(pc)).toMatchObject({
      documents: [{ key: '1' }, { key: '2' }],
      more: true,
    });
    expect(await changes(pc, 2)).toMatchObject({ documents: [{ key: '3' }], more: false });
  });

  it('are all stored, or none', async () => {
    const pc = await firstDevice();
    const bad = { ...line('2', 500), changedAt: 'yesterday' };
    expect(await tryPush(pc, [line('1', 500), bad])).toMatchObject({
      status: 400,
      body: { error: 'bad-request', message: expect.stringContaining('documents.1.changedAt') },
    });
    expect((await changes(pc)).documents).toEqual([]);
  });

  it.each([
    ['no JSON', 'hello'],
    ['no documents', { serverId: 'x', seen: 0, documents: [] }],
    [
      'a body that is no object',
      { serverId: 'x', seen: 0, documents: [{ ...line('1', 1), body: 5 }] },
    ],
    ['a strange kind', { serverId: 'x', seen: 0, documents: [{ ...line('1', 1), kind: '../x' }] }],
  ])('are refused with %s', async (_what, body) => {
    const { key } = await firstDevice();
    expect(await ask('POST', '/v1/push', { key, body })).toMatchObject({
      status: 400,
      body: { error: 'bad-request' },
    });
  });

  it('are refused when there is too much at once', async () => {
    const pc = await firstDevice();
    const huge = { ...line('1', 1), body: { picture: 'x'.repeat(17 * 1024 * 1024) } };
    expect(await tryPush(pc, [huge])).toMatchObject({ status: 413, body: { error: 'too-large' } });
  });
});

describe('a server that is not the one a device knew', () => {
  it('says so, with its own id', async () => {
    const pc = await firstDevice();
    const elsewhere = { ...pc, serverId: 'another' };
    const answer = { status: 409, body: { error: 'other-server', serverId: pc.serverId } };
    expect(await tryChanges(elsewhere)).toMatchObject(answer);
    expect(await tryPush(elsewhere, [line('1', 500)])).toMatchObject(answer);
  });

  it('notices it was put back from an older copy, and tells every device', async () => {
    const folder = mkdtempSync(path.join(tmpdir(), 'sync-service-'));
    const file = path.join(folder, 'sync.db');
    const open = () => {
      store = new Store(file, now);
      app = createApp({ store, setupCode: SETUP_CODE, now });
    };
    try {
      store.close();
      open();
      const pc = await firstDevice();
      const laptop = await join(pc);
      await push(pc, line('1', 500));
      store.close(); // which also empties the file beside it into the database
      copyFileSync(file, `${file}.copy`);
      open();
      await push(pc, line('2', 600), line('3', 700)); // lastChange: 3
      store.close();
      copyFileSync(`${file}.copy`, file);
      open();

      expect(await tryPush(pc, [line('4', 800)], 3)).toMatchObject({ status: 409 });
      // The laptop had only read up to 1, which by itself looks fine.
      const told = await tryChanges(laptop, 1);
      expect(told).toMatchObject({ status: 409, body: { error: 'other-server' } });
      // Starting over works, with the keys they had.
      const { serverId } = told.body;
      expect(serverId).not.toBe(pc.serverId);
      await push({ ...pc, serverId }, line('1', 500), line('2', 600), line('3', 700));
      expect((await changes({ ...laptop, serverId })).documents).toHaveLength(3);
    } finally {
      store.close();
      store = new Store(':memory:'); // for afterEach
      rmSync(folder, { recursive: true, force: true });
    }
  });
});

it('answers Kubernetes without a key', async () => {
  expect(await ask('GET', '/healthz')).toEqual({ status: 200, body: 'ok' });
  expect((await ask('GET', '/elsewhere')).status).toBe(404);
});
