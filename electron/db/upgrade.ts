import { existsSync, readFileSync } from 'node:fs';
import { rename, rm } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import { pg_trgm } from '@electric-sql/pglite/contrib/pg_trgm';
import { pgDump } from '@electric-sql/pglite-tools/pg_dump';

// PGlite 0.6 is PostgreSQL 19, and Postgres can't open a data folder an older major version
// wrote. So a folder from PGlite 0.5 (PostgreSQL 18) is moved across once, the way Postgres
// itself and PGlite's upgrade guide do it: the old version (installed as "pglite-pg18") opens
// it, pg_dump writes it out as SQL, and that SQL fills a new folder. The new copy is checked
// table by table against the old before it takes the old one's place, and the old one is
// deleted. Once every copy of the app has started on 0.6, pglite-pg18 and this file can go.

const CURRENT = 19;
const OLD = 18;

// The folder's PostgreSQL major version, from the PG_VERSION file Postgres keeps in it, or null
// for a folder that has no database yet.
export function majorVersion(folder: string): number | null {
  const file = `${folder}/PG_VERSION`;
  if (!existsSync(file)) return null;
  return Number(readFileSync(file, 'utf8').trim());
}

// Brings an old folder up to PostgreSQL 19 before the database opens it. Does nothing to a
// folder that's current or new. Each step can be cut short (the app closed or crashed), so it
// first tidies up after a run that didn't finish; the old folder is only removed once the new
// one is in its place.
export async function upgradeIfOld(folder: string): Promise<void> {
  const fresh = `${folder}-upgrading`;
  const old = `${folder}-pg${OLD}`;
  // Stopped between moving the old folder aside and moving the new one in: put the old one back
  // and start again.
  if (!existsSync(folder) && existsSync(old)) await rename(old, folder);
  await rm(fresh, { recursive: true, force: true });

  const major = majorVersion(folder);
  if (major === null || major === CURRENT) {
    // Stopped after the swap, before the old folder was deleted.
    await rm(old, { recursive: true, force: true });
    return;
  }
  if (major !== OLD) {
    throw new Error(
      `The database is from PostgreSQL ${major}; this version can only upgrade ${OLD}.`,
    );
  }

  console.log(`Upgrading the database from PostgreSQL ${OLD} to ${CURRENT}…`);
  const started = Date.now();
  // Only loaded here: most starts never need the old version.
  const { PGlite: OldPGlite } = await import('pglite-pg18');
  const { pg_trgm: oldTrgm } = await import('pglite-pg18/contrib/pg_trgm');

  const before = new OldPGlite(folder, { extensions: { pg_trgm: oldTrgm } });
  let expected: Fingerprint;
  let dump: string;
  try {
    expected = await fingerprint(before);
    // pg_dump from PostgreSQL 19 (pglite-tools goes with PGlite 0.6), as Postgres recommends:
    // the newer pg_dump knows how to read an older server. It only talks to the old instance
    // over the wire protocol, so the 0.5 instance does, whatever its type says.
    const file = await pgDump({ pg: before as unknown as PGlite });
    dump = await file.text();
  } finally {
    await before.close();
  }

  const after = new PGlite(fresh, { extensions: { pg_trgm } });
  try {
    await after.exec(dump);
    const actual = await fingerprint(after);
    const problem = compare(expected, actual);
    if (problem) throw new Error(`The upgraded database doesn't match the old one: ${problem}.`);
  } catch (error) {
    await after.close().catch(() => {});
    await rm(fresh, { recursive: true, force: true });
    throw error;
  }
  await after.close();

  await rename(folder, old);
  await rename(fresh, folder);
  await rm(old, { recursive: true, force: true });
  const tables = [...expected.values()].filter((entry) => entry.rows !== null);
  const rows = tables.reduce((sum, table) => sum + (table.rows ?? 0), 0);
  console.log(
    `Database upgraded: ${tables.length} tables, ${rows} rows, in ${Date.now() - started} ms.`,
  );
}

// Each table's row count and a hash of all its rows, and each sequence's position (with rows
// null, as it has none), by name.
type Fingerprint = Map<string, { rows: number | null; hash: string }>;
type Queryable = {
  exec(sql: string): Promise<unknown>;
  query<T>(sql: string): Promise<{ rows: T[] }>;
};

async function fingerprint(pg: Queryable): Promise<Fingerprint> {
  // Times as text depend on the time zone, so both sides use the same one.
  await pg.exec("SET TimeZone = 'UTC'");
  const prints: Fingerprint = new Map();
  const { rows: tables } = await pg.query<{ name: string }>(
    `SELECT format('%I.%I', table_schema, table_name) AS name
       FROM information_schema.tables
      WHERE table_type = 'BASE TABLE' AND table_schema NOT IN ('pg_catalog', 'information_schema')
      ORDER BY 1`,
  );
  for (const { name } of tables) {
    // Every row as text, sorted, so the hash doesn't depend on the order rows are stored in.
    const { rows } = await pg.query<{ rows: number; hash: string }>(
      `SELECT count(*)::int AS rows,
              md5(coalesce(string_agg(t::text, E'\\n' ORDER BY t::text), '')) AS hash
         FROM ${name} t`,
    );
    prints.set(name, rows[0]);
  }
  const { rows: sequences } = await pg.query<{ name: string; position: string }>(
    `SELECT format('%I.%I', schemaname, sequencename) AS name,
            coalesce(last_value, 0)::text AS position
       FROM pg_sequences ORDER BY 1`,
  );
  for (const { name, position } of sequences) prints.set(name, { rows: null, hash: position });
  return prints;
}

// What differs between the two, or null when nothing does.
function compare(expected: Fingerprint, actual: Fingerprint): string | null {
  for (const name of new Set([...expected.keys(), ...actual.keys()])) {
    const a = expected.get(name);
    const b = actual.get(name);
    if (!a) return `${name} is new`;
    if (!b) return `${name} is missing`;
    if (a.rows !== b.rows) return `${name} has ${b.rows} rows instead of ${a.rows}`;
    if (a.hash !== b.hash) return `${name} has different contents`;
  }
  return null;
}
