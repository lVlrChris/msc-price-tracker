import { Pool } from 'pg';
import type { DbHealthResult } from '../shared/types.js';

// Lazily created so the app can start even if DATABASE_URL is missing;
// the first query attempt will surface a clear error instead of crashing on boot.
let pool: Pool | null = null;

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

export async function checkDbHealth(): Promise<DbHealthResult> {
  try {
    const result = await getPool().query<{ now: Date }>('SELECT NOW() as now');
    return { ok: true, serverTime: result.rows[0].now.toISOString() };
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown database error';
    return { ok: false, error: message };
  }
}
