import { existsSync, mkdirSync, mkdtempSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { pg_trgm } from '@electric-sql/pglite/contrib/pg_trgm';
import { PGlite as OldPGlite } from 'pglite-pg18';
import { pg_trgm as oldTrgm } from 'pglite-pg18/contrib/pg_trgm';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { majorVersion, upgradeIfOld } from './upgrade.js';

// Real folders on disk: one written by PGlite 0.5 (PostgreSQL 18), upgraded by the code the app
// runs at start.
let dir: string;
let folder: string;

beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), 'pglite-upgrade-'));
  folder = path.join(dir, 'database');
});

afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

// A small PostgreSQL 18 database with what the app's has: a serial id, times, floats, a
// trigram index and a second schema (drizzle keeps its migrations in one).
async function makeOld(): Promise<void> {
  const pg = new OldPGlite(folder, { extensions: { pg_trgm: oldTrgm } });
  await pg.exec(`
    CREATE EXTENSION pg_trgm;
    CREATE SCHEMA drizzle;
    CREATE TABLE drizzle.migrations (id serial PRIMARY KEY, hash text);
    INSERT INTO drizzle.migrations (hash) VALUES ('a'), ('b');
    CREATE TABLE items (id serial PRIMARY KEY, name text NOT NULL);
    CREATE INDEX items_name_trgm ON items USING gin (name gin_trgm_ops);
    CREATE TABLE prices (
      id bigserial PRIMARY KEY,
      item_id int REFERENCES items (id),
      unit float8,
      seen_at timestamptz
    );
    INSERT INTO items (name) VALUES ('Iron Ore'), ('Mithril Ore'), ('Steel Plate');
    INSERT INTO prices (item_id, unit, seen_at) VALUES
      (1, 299.5, '2026-12-01 10:00+01'), (2, 0.1, '2026-12-02 23:30Z'), (3, NULL, NULL);
  `);
  await pg.close();
}

describe('upgradeIfOld', () => {
  it('moves a PostgreSQL 18 folder to 19 with everything in it', async () => {
    await makeOld();
    expect(majorVersion(folder)).toBe(18);

    await upgradeIfOld(folder);

    expect(majorVersion(folder)).toBe(19);
    expect(existsSync(`${folder}-pg18`)).toBe(false);
    expect(existsSync(`${folder}-upgrading`)).toBe(false);
    const pg = new PGlite(folder, { extensions: { pg_trgm } });
    try {
      await pg.exec("SET TimeZone = 'UTC'");
      const { rows } = await pg.query(
        'SELECT i.name, p.unit, p.seen_at::text AS seen_at FROM prices p JOIN items i ON i.id = p.item_id ORDER BY p.id',
      );
      expect(rows).toEqual([
        { name: 'Iron Ore', unit: 299.5, seen_at: '2026-12-01 09:00:00+00' },
        { name: 'Mithril Ore', unit: 0.1, seen_at: '2026-12-02 23:30:00+00' },
        { name: 'Steel Plate', unit: null, seen_at: null },
      ]);
      // Ids carry on where they were, and the trigram index came along.
      const added = await pg.query<{ id: number }>(
        "INSERT INTO items (name) VALUES ('Gold Ore') RETURNING id",
      );
      expect(added.rows[0].id).toBe(4);
      const index = await pg.query("SELECT 1 FROM pg_indexes WHERE indexname = 'items_name_trgm'");
      expect(index.rows).toHaveLength(1);
      const migrations = await pg.query('SELECT hash FROM drizzle.migrations ORDER BY id');
      expect(migrations.rows).toEqual([{ hash: 'a' }, { hash: 'b' }]);
    } finally {
      await pg.close();
    }
  }, 120_000);

  it('starts over after a run that stopped between the two moves', async () => {
    await makeOld();
    // The old folder moved aside, and a half-written new one left behind.
    renameSync(folder, `${folder}-pg18`);
    mkdirSync(`${folder}-upgrading`);
    writeFileSync(`${folder}-upgrading/PG_VERSION`, '19\n');

    await upgradeIfOld(folder);

    expect(majorVersion(folder)).toBe(19);
    expect(existsSync(`${folder}-pg18`)).toBe(false);
    expect(existsSync(`${folder}-upgrading`)).toBe(false);
    const pg = new PGlite(folder);
    try {
      const { rows } = await pg.query<{ n: number }>('SELECT count(*)::int AS n FROM items');
      expect(rows[0].n).toBe(3);
    } finally {
      await pg.close();
    }
  }, 120_000);

  it('leaves a new folder and a current one alone', async () => {
    await upgradeIfOld(folder);
    expect(existsSync(folder)).toBe(false);

    const pg = new PGlite(folder);
    await pg.exec('CREATE TABLE t (x int); INSERT INTO t VALUES (1)');
    await pg.close();
    // Stopped after the swap: only the old copy's deletion was left.
    mkdirSync(`${folder}-pg18`);
    await upgradeIfOld(folder);
    expect(majorVersion(folder)).toBe(19);
    expect(existsSync(`${folder}-pg18`)).toBe(false);
  }, 120_000);
});
