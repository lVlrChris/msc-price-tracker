import { parentPort, workerData } from 'node:worker_threads';
import { PGlite, type ParserOptions, type Transaction } from '@electric-sql/pglite';
import { pg_trgm } from '@electric-sql/pglite/contrib/pg_trgm';
import type { DbErrorInfo, DbRequest, DbResponse, DbRows } from './db-messages.js';
import { upgradeIfOld } from './upgrade.js';

// The database itself, in a worker thread (db.ts starts it). PGlite runs Postgres as WebAssembly
// on the thread that calls it, so a slow query here doesn't stall the main process: windows,
// the scan and the overlay keep going while it runs.

const port = parentPort!;
const { folder } = workerData as { folder: string };

// Values come back as they did from the node-postgres driver the app used before: bigints as
// strings (PGlite gives numbers, which lose digits past 2^53), and a date as local midnight.
const INT8 = 20;
const INT8_ARRAY = 1016;
const DATE = 1082;
const parsers: ParserOptions = {
  [INT8]: (value) => value,
  [INT8_ARRAY]: (value) => parseArray(value),
  [DATE]: (value) => {
    const [year, month, day] = value.split('-').map(Number);
    return new Date(year, month - 1, day);
  },
};

// A Postgres array as text, '{1,2,NULL}', into strings (bigint arrays only, so no quoting).
function parseArray(text: string): (string | null)[] {
  const inner = text.slice(1, -1);
  if (inner === '') return [];
  return inner.split(',').map((item) => (item === 'NULL' ? null : item));
}

// A folder from PGlite 0.5 (PostgreSQL 18) is upgraded first, once. Requests that come in
// meanwhile wait: the port only hands them over once the listener at the bottom is attached.
await upgradeIfOld(folder);
const pg = new PGlite(folder, { extensions: { pg_trgm }, parsers });
// Times in plain SQL come back in UTC, as on the Postgres server before. Queries run in the
// order they're sent, so this one is first.
void pg.exec("SET TimeZone = 'UTC'");

// Open transactions, by the number db.ts knows them by. Each one holds the database until
// db.ts says how it ends; other queries wait their turn meanwhile.
type Open = { tx: Transaction; end: (commit: boolean) => void; done: Promise<void> };
const open = new Map<number, Open>();
let nextTx = 1;
const ROLLBACK = Symbol('rollback');

// Answers once the transaction has started, so the queries db.ts sends next find it.
function begin(): Promise<number> {
  const id = nextTx++;
  return new Promise((started, failed) => {
    // The callback reads `done`: PGlite only calls it later, once it has the database.
    const done: Promise<void> = pg
      .transaction(async (tx) => {
        const commit = await new Promise<boolean>((end) => {
          open.set(id, { tx, end, done });
          started(id);
        });
        // Throwing is how PGlite is told to roll back.
        if (!commit) throw ROLLBACK;
      })
      .catch((error: unknown) => {
        if (error !== ROLLBACK) throw error;
      })
      .finally(() => open.delete(id));
    done.catch(failed); // only matters when it fails before starting: otherwise end() reports it
  });
}

async function end(id: number, commit: boolean): Promise<void> {
  const entry = open.get(id);
  if (!entry) throw new Error(`No open transaction ${id}.`);
  entry.end(commit);
  await entry.done;
}

// Postgres's autovacuum would keep the planner's statistics fresh and clear out the old copies
// of updated rows; PGlite has no background processes, so it's done here instead: once things
// have been quiet for a minute, at most once an hour. Without statistics the planner guesses
// one row per table and picks plans that are many times slower.
const QUIET_MS = 60_000;
const MAINTAIN_EVERY_MS = 60 * 60_000;
let lastMaintained = 0;
let quietTimer: NodeJS.Timeout | null = null;
function noteActivity(): void {
  if (quietTimer) clearTimeout(quietTimer);
  quietTimer = setTimeout(() => void maintain(), QUIET_MS);
  quietTimer.unref();
}
async function maintain(): Promise<void> {
  if (Date.now() - lastMaintained < MAINTAIN_EVERY_MS || open.size > 0) return;
  lastMaintained = Date.now();
  await pg.exec('VACUUM ANALYZE').catch((error: unknown) => console.error('VACUUM failed', error));
}
// A database that has never been analyzed (new, or just copied in) gets it straight away.
void pg
  .query<{ never: boolean }>(
    "SELECT bool_or(reltuples < 0) AS never FROM pg_class WHERE relkind = 'r' AND relnamespace = 'public'::regnamespace",
  )
  .then(async ({ rows }) => {
    if (rows[0]?.never) await pg.exec('ANALYZE');
  })
  .catch((error: unknown) => console.error('ANALYZE failed', error));

async function handle(request: DbRequest): Promise<unknown> {
  switch (request.kind) {
    case 'query': {
      const target = request.tx === null ? pg : open.get(request.tx)?.tx;
      if (!target) throw new Error(`No open transaction ${request.tx}.`);
      // Drizzle asks for some types as the raw text, to read them itself.
      const raw = Object.fromEntries(request.raw.map((type) => [type, (value: string) => value]));
      const result = await target.query(request.text, request.params, {
        rowMode: request.rowMode,
        parsers: raw,
      });
      return { rows: result.rows, affectedRows: result.affectedRows ?? 0 } satisfies DbRows;
    }
    case 'exec': {
      const target = request.tx === null ? pg : open.get(request.tx)?.tx;
      if (!target) throw new Error(`No open transaction ${request.tx}.`);
      await target.exec(request.text);
      return null;
    }
    case 'begin':
      return begin();
    case 'end':
      return end(request.tx, request.commit);
    case 'close':
      if (quietTimer) clearTimeout(quietTimer);
      await pg.close();
      return null;
  }
}

// The fields of a Postgres error worth keeping (code, detail, constraint…); the rest don't clone.
const ERROR_FIELDS = ['code', 'detail', 'hint', 'constraint', 'table', 'column', 'schema'];
function describe(error: unknown): DbErrorInfo {
  if (!(error instanceof Error)) return { message: String(error) };
  const kept: DbErrorInfo = { message: error.message };
  for (const field of ERROR_FIELDS) {
    const value: unknown = (error as unknown as Record<string, unknown>)[field];
    if (typeof value === 'string') kept[field] = value;
  }
  return kept;
}

port.on('message', (request: DbRequest) => {
  noteActivity();
  handle(request).then(
    (value) => port.postMessage({ id: request.id, ok: true, value } satisfies DbResponse),
    (error: unknown) =>
      port.postMessage({ id: request.id, ok: false, error: describe(error) } satisfies DbResponse),
  );
});
