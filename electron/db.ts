import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { Pool } from 'pg';
import type { DbHealthResult } from '../shared/types.js';
import * as schema from './schema.js';

// The SQL files drizzle-kit generates, next to electron-dist/ in the project.
const MIGRATIONS_FOLDER = path.join(path.dirname(fileURLToPath(import.meta.url)), '../drizzle');

// Lazily created so the app can start even if DATABASE_URL is missing;
// the first query attempt will surface a clear error instead of crashing on boot.
let pool: Pool | null = null;
let db: NodePgDatabase<typeof schema> | null = null;
let migrated: Promise<void> | null = null;

export function getPool(): Pool {
  if (!pool) {
    const connectionString = process.env.DATABASE_URL;
    if (!connectionString) {
      throw new Error('DATABASE_URL is not set. Copy .env.example to .env and fill it in.');
    }
    pool = new Pool({ connectionString });
  }
  return pool;
}

// Drizzle on top of the same pool. Passing the schema enables db.query.<table> lookups.
export function getDb(): NodePgDatabase<typeof schema> {
  db ??= drizzle(getPool(), { schema });
  return db;
}

// Brings the database up to date, once. Every caller gets the same promise, so queries
// can wait for it. If it fails (say the database was down), the next caller tries again.
export function whenMigrated(): Promise<void> {
  migrated ??= migrate(getDb(), { migrationsFolder: MIGRATIONS_FOLDER }).catch((error: unknown) => {
    migrated = null;
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(`Database migration failed: ${message}`);
  });
  return migrated;
}

export async function checkDbHealth(): Promise<DbHealthResult> {
  try {
    const result = await getPool().query<{ now: Date }>('SELECT NOW() as now');
    return { ok: true, serverTime: result.rows[0].now.toISOString() };
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown database error';
    return { ok: false, error: message };
  }
}
