import { count, countDistinct, desc, eq, isNull, sql } from 'drizzle-orm';
import type { ScanSession, ScanSessionSummary } from '../shared/types.js';
import { getDb, getPool } from './db.js';
import { priceRecords, scanSessions, shopSnapshots, shopVisits } from './schema.js';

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

// Recent scans with what each one collected, following the chain
// session → shop visits → snapshots → price records.
// Left joins keep scans that saw no shop at all; they simply count zero.
export async function listSessions(limit = 20): Promise<ScanSessionSummary[]> {
  return getDb()
    .select({
      id: scanSessions.id,
      startedAt: scanSessions.startedAt,
      endedAt: scanSessions.endedAt,
      sourceWindow: scanSessions.sourceWindow,
      shops: countDistinct(shopVisits.id),
      rows: count(priceRecords.id),
      sold: sql<number>`count(*) filter (where ${priceRecords.soldOut})`.mapWith(Number),
    })
    .from(scanSessions)
    .leftJoin(shopVisits, eq(shopVisits.sessionId, scanSessions.id))
    .leftJoin(shopSnapshots, eq(shopSnapshots.visitId, shopVisits.id))
    .leftJoin(priceRecords, eq(priceRecords.snapshotId, shopSnapshots.id))
    .groupBy(scanSessions.id)
    .orderBy(desc(scanSessions.startedAt))
    .limit(limit);
}

// A session still open when the app starts was left behind by a crash or by closing the
// app mid-scan (only one copy of the app runs at a time). End each one at the last moment
// the scan saw a shop, or at its start when it never saw one. Returns how many it closed.
export async function closeStaleSessions(): Promise<number> {
  const lastSeen = sql<Date>`(select max(${shopVisits.lastSeenAt}) from ${shopVisits}
                              where ${shopVisits.sessionId} = ${scanSessions.id})`;
  const closed = await getDb()
    .update(scanSessions)
    .set({ endedAt: sql`coalesce(${lastSeen}, ${scanSessions.startedAt})` })
    .where(isNull(scanSessions.endedAt))
    .returning({ id: scanSessions.id });
  return closed.length;
}
