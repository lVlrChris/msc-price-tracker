import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Worker } from 'node:worker_threads';
import type { PGlite } from '@electric-sql/pglite';
import { drizzle, type PgliteDatabase } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import type { DbHealthResult } from '../../shared/types.js';
import type { DbRequest, DbResponse, DbRows } from './db-messages.js';
import * as schema from './schema.js';

// The database is PGlite: Postgres compiled to WebAssembly, with its files in one folder (the
// app's data folder, see setDatabaseFolder). There's no server to install, so the installed app
// needs nothing else. It runs in a worker thread (db-worker.ts), so a slow query doesn't stall the
// main process, and it has one connection: queries take turns.

// The SQL files drizzle-kit generates, next to electron-dist/ in the project.
const here = path.dirname(fileURLToPath(import.meta.url));
const MIGRATIONS_FOLDER = path.join(here, '../../drizzle');

export type Rows<T> = { rows: T[]; rowCount: number };

// What plain-SQL callers get: the database itself, or a transaction (inTransaction).
export type Sql = {
  query<T = Record<string, unknown>>(text: string, params?: unknown[]): Promise<Rows<T>>;
};

let folder: string | null = null;
let worker: Worker | null = null;
let db: PgliteDatabase<typeof schema> | null = null;
let migrated: Promise<void> | null = null;

// Where the database lives. Set once at startup, before the first query: main.ts passes the app's
// data folder, so a second copy started with --user-data-dir gets a database of its own.
export function setDatabaseFolder(dataFolder: string): void {
  if (worker) throw new Error('The database is already open.');
  folder = dataFolder;
}

// Requests waiting for the worker's answer, by id.
const waiting = new Map<
  number,
  { resolve: (value: unknown) => void; reject: (e: Error) => void }
>();
let nextId = 1;

function getWorker(): Worker {
  if (!worker) {
    if (!folder) throw new Error('No database folder: call setDatabaseFolder first.');
    const started = new Worker(new URL('./db-worker.js', import.meta.url), {
      workerData: { folder },
    });
    started.on('message', (response: DbResponse) => {
      const request = waiting.get(response.id);
      waiting.delete(response.id);
      if (!request) return;
      if (response.ok) request.resolve(response.value);
      else request.reject(Object.assign(new Error(response.error.message), response.error));
    });
    // The worker is gone (it crashed, or closeDatabase ended it): nothing will answer now.
    const fail = (error: Error) => {
      for (const request of waiting.values()) request.reject(error);
      waiting.clear();
      if (worker === started) {
        worker = null;
        db = null;
        migrated = null;
      }
    };
    started.on('error', fail);
    started.on('exit', (code) =>
      fail(new Error(`The database worker stopped (exit code ${code}).`)),
    );
    worker = started;
  }
  return worker;
}

type Payload = DbRequest extends infer R ? (R extends unknown ? Omit<R, 'id'> : never) : never;
function ask<T>(payload: Payload): Promise<T> {
  const target = getWorker();
  const id = nextId++;
  return new Promise<T>((resolve, reject) => {
    waiting.set(id, { resolve: resolve as (value: unknown) => void, reject });
    target.postMessage({ id, ...payload } satisfies DbRequest);
  });
}

// Drizzle's PGlite driver uses two methods of a PGlite instance: query (with rowMode and some
// parsers) and transaction. This stands in for one, passing each call on to the worker.
type QueryOptions = {
  rowMode?: 'object' | 'array';
  parsers?: Record<number, (value: string) => unknown>;
};
type Remote = {
  query(text: string, params?: unknown[], options?: QueryOptions): Promise<DbRows & { fields: [] }>;
  exec(text: string): Promise<[]>;
  transaction<T>(work: (inside: Remote) => Promise<T>): Promise<T>;
};
function remote(tx: number | null): Remote {
  return {
    async query(text: string, params: unknown[] = [], options: QueryOptions = {}) {
      // Functions can't go to the worker, so the parsers go as type ids, each meaning "the raw
      // text". That's all Drizzle asks for; anything else would come back wrong, so it's refused.
      const raw = Object.entries(options.parsers ?? {}).map(([type, parse]) => {
        if (parse('raw') !== 'raw') throw new Error(`Unexpected parser for type ${type}.`);
        return Number(type);
      });
      const rowMode = options.rowMode ?? 'object';
      const { rows, affectedRows } = await ask<DbRows>({
        kind: 'query',
        tx,
        text,
        params,
        rowMode,
        raw,
      });
      return { rows, affectedRows, fields: [] };
    },
    async exec(text: string) {
      await ask({ kind: 'exec', tx, text });
      return [];
    },
    async transaction<T>(work: (inside: Remote) => Promise<T>): Promise<T> {
      if (tx !== null) throw new Error('Already in a transaction: Drizzle uses savepoints here.');
      const id = await ask<number>({ kind: 'begin' });
      let value: T;
      try {
        value = await work(remote(id));
      } catch (error) {
        await ask({ kind: 'end', tx: id, commit: false }).catch(() => {});
        throw error;
      }
      await ask({ kind: 'end', tx: id, commit: true });
      return value;
    },
  };
}

function asSql(target: Remote): Sql {
  return {
    async query<T>(text: string, params?: unknown[]) {
      const result = await target.query(text, params);
      return { rows: result.rows as T[], rowCount: result.affectedRows };
    },
  };
}

// For plain SQL. Placeholders are $1, $2, … as before.
export function query<T = Record<string, unknown>>(
  text: string,
  params?: unknown[],
): Promise<Rows<T>> {
  return asSql(remote(null)).query<T>(text, params);
}

// Runs work as one transaction: everything it does is saved together, or not at all if it
// throws. Inside, use the tx it's given, never query() or getDb(): there's only one connection,
// and the transaction holds it, so a query outside would wait for it forever.
export function inTransaction<T>(work: (tx: Sql) => Promise<T>): Promise<T> {
  return remote(null).transaction((inside) => work(asSql(inside)));
}

// Drizzle on the same connection. Passing the schema enables db.query.<table> lookups.
export function getDb(): PgliteDatabase<typeof schema> {
  // The stand-in has only what the driver uses, hence the cast.
  db ??= drizzle({ client: remote(null) as unknown as PGlite, schema });
  return db;
}

// Brings the database up to date, once. Every caller gets the same promise, so queries
// can wait for it. If it fails, the next caller tries again.
export function whenMigrated(): Promise<void> {
  migrated ??= migrate(getDb(), { migrationsFolder: MIGRATIONS_FOLDER }).catch((error: unknown) => {
    migrated = null;
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(`Database migration failed: ${message}`);
  });
  return migrated;
}

// Closes the database so everything is on disk, and ends the worker. On quit.
export async function closeDatabase(): Promise<void> {
  const open = worker;
  if (!open) return;
  await ask({ kind: 'close' });
  worker = null;
  db = null;
  migrated = null;
  await open.terminate();
}

export async function checkDbHealth(): Promise<DbHealthResult> {
  try {
    const result = await query<{ now: Date }>('SELECT NOW() as now');
    return { ok: true, serverTime: result.rows[0].now.toISOString() };
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown database error';
    return { ok: false, error: message };
  }
}
