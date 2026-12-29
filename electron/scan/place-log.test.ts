import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { PlaceEvent } from '../../shared/types.js';
import { makeTestDatabase, type TestDatabase } from '../db/test-database.js';
import { isPlaceEvent, logPlace } from './place-log.js';

const at = (time: string) => new Date(`2026-12-29T${time}Z`);

describe('shops waiting for their channel', () => {
  let db: TestDatabase;
  beforeAll(async () => {
    db = await makeTestDatabase();
  }, 60_000);
  afterAll(() => db?.close());
  beforeEach(() =>
    db.query(
      'TRUNCATE scan_sessions, shop_visits, shop_snapshots, price_records, place_log RESTART IDENTITY',
    ),
  );

  const log = (event: PlaceEvent) => db.transaction((tx) => logPlace(tx, event));
  const scan = async (ended = false) => {
    const { rows } = await db.query<{ id: string }>(
      'INSERT INTO scan_sessions (started_at, ended_at) VALUES ($1, $2) RETURNING id',
      [at('20:00:00'), ended ? at('23:00:00') : null],
    );
    return rows[0].id;
  };
  const visit = (
    session: string,
    seller: string,
    started: string,
    { lastSeen = started, channel = null as number | null } = {},
  ) =>
    db.query(
      `INSERT INTO shop_visits (session_id, shop_title, seller_name, started_at, last_seen_at, channel)
       VALUES ($1, 'cheap', $2, $3, $4, $5)`,
      [session, seller, at(started), at(lastSeen), channel],
    );
  const channels = async () => {
    const { rows } = await db.query<{ seller_name: string; channel: number | null }>(
      'SELECT seller_name, channel FROM shop_visits ORDER BY id',
    );
    return Object.fromEntries(rows.map((row) => [row.seller_name, row.channel]));
  };

  it('fills in the channel once it is read, and leaves known ones alone', async () => {
    await log({ kind: 'start', at: at('20:00:00') });
    const session = await scan();
    await visit(session, 'waiting', '20:10:00');
    await visit(session, 'known', '20:11:00', { channel: 3 });
    expect(
      await log({ kind: 'map', mapId: 80002003, mapNameRaw: 'FM 3', at: at('20:12:00') }),
    ).toBe(0);
    expect(await log({ kind: 'channel', channel: 5, at: at('20:14:00') })).toBe(1);
    expect(await channels()).toEqual({ waiting: 5, known: 3 });
  });

  it('leaves out shops from before a possible channel change', async () => {
    await log({ kind: 'start', at: at('20:00:00') });
    const session = await scan();
    await visit(session, 'before', '20:10:00');
    await log({ kind: 'channel-unsure', at: at('20:11:00') });
    await visit(session, 'after', '20:12:00');
    expect(await log({ kind: 'channel', channel: 5, at: at('20:14:00') })).toBe(1);
    expect(await channels()).toEqual({ before: null, after: 5 });
  });

  it('waits 15 minutes from when you last saw the shop, and no longer', async () => {
    await log({ kind: 'start', at: at('20:00:00') });
    const session = await scan();
    await visit(session, 'too long ago', '20:14:59');
    await visit(session, 'just in time', '20:15:00');
    await visit(session, 'seen again', '20:05:00', { lastSeen: '20:20:00' });
    await log({ kind: 'channel', channel: 5, at: at('20:30:00') });
    expect(await channels()).toEqual({ 'too long ago': null, 'just in time': 5, 'seen again': 5 });
  });

  it('leaves ended scans alone, such as those of another device', async () => {
    await log({ kind: 'start', at: at('20:00:00') });
    await visit(await scan(true), 'laptop', '20:10:00');
    expect(await log({ kind: 'channel', channel: 5, at: at('20:14:00') })).toBe(0);
    expect(await channels()).toEqual({ laptop: null });
  });

  it('fills in nothing without a start in the log', async () => {
    await visit(await scan(), 'waiting', '20:10:00');
    expect(await log({ kind: 'channel', channel: 5, at: at('20:14:00') })).toBe(0);
  });

  it('keeps every event', async () => {
    await log({ kind: 'start', at: at('20:00:00') });
    await log({ kind: 'map', mapId: null, mapNameRaw: 'Hene5ys', at: at('20:01:00') });
    await log({ kind: 'channel', channel: 5, at: at('20:02:00') });
    const { rows } = await db.query(
      'SELECT kind, map_name_raw, channel, format FROM place_log ORDER BY id',
    );
    expect(rows).toEqual([
      { kind: 'start', map_name_raw: null, channel: null, format: 1 },
      { kind: 'map', map_name_raw: 'Hene5ys', channel: null, format: 1 },
      { kind: 'channel', map_name_raw: null, channel: 5, format: 1 },
    ]);
  });
});

describe('isPlaceEvent', () => {
  it.each([
    [{ kind: 'start', at: new Date() }, true],
    [{ kind: 'channel', channel: 5, at: new Date() }, true],
    [{ kind: 'channel', channel: '5', at: new Date() }, false],
    [{ kind: 'map', mapId: null, mapNameRaw: 'x'.repeat(201), at: new Date() }, false],
    [{ kind: 'start', at: new Date('nonsense') }, false],
    [{ kind: 'teleport', at: new Date() }, false],
    [null, false],
  ])('%j is %s', (event, valid) => {
    expect(isPlaceEvent(event)).toBe(valid);
  });
});
