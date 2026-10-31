import type { ScanSession } from '../shared/types.js';
import { getPool } from './db.js';

// The shape Postgres hands back, before we translate it into app terms.
type ScanSessionRow = {
  id: string; // pg returns BIGINT as a string: it can exceed JS's safe integer range
  started_at: Date;
  ended_at: Date | null;
  source_window: string | null;
};

function toScanSession(row: ScanSessionRow): ScanSession {
  return {
    id: Number(row.id),
    startedAt: row.started_at,
    endedAt: row.ended_at,
    sourceWindow: row.source_window,
  };
}

export async function endSession(id: number): Promise<ScanSession> {
  const { rows } = await getPool().query<ScanSessionRow>(
    `UPDATE scan_sessions SET ended_at = NOW() WHERE id = $1 AND ended_at IS NULL RETURNING ${COLUMNS}`,
    [id],
  );

  if (rows.length === 0) {
    throw new Error(`No running session found with id ${id}`);
  }

  return toScanSession(rows[0]);
}

const COLUMNS = 'id, started_at, ended_at, source_window';

export async function startSession(sourceWindow: string | null): Promise<ScanSession> {
  const { rows } = await getPool().query<ScanSessionRow>(
    `INSERT INTO scan_sessions (source_window) VALUES ($1) RETURNING ${COLUMNS}`,
    [sourceWindow],
  );
  return toScanSession(rows[0]);
}

export async function listSessions(limit = 20): Promise<ScanSession[]> {
  const { rows } = await getPool().query<ScanSessionRow>(
    `SELECT ${COLUMNS} FROM scan_sessions ORDER BY started_at DESC LIMIT $1`,
    [limit],
  );
  return rows.map(toScanSession);
}
