import type { SyncKind } from '../../shared/sync.js';
import type { Sql } from '../db/db.js';

// Which documents changed, and when. The database notes every change itself, with triggers
// (drizzle/0027_sync.sql); this turns that on, and reads what it noted. Every function here takes
// the transaction or database to work on, so the tests can give it one of their own.

export type Pending = { kind: SyncKind; key: string; changedAt: string; deleted: boolean };

// From now on, every change to this kind is noted. Doing it again changes nothing.
export async function startTracking(sql: Sql, kind: SyncKind): Promise<void> {
  await sql.query('INSERT INTO sync_state (kind) VALUES ($1) ON CONFLICT DO NOTHING', [kind]);
}

// Every document of a kind this device has.
const ALL_KEYS: Record<SyncKind, string> = {
  'shop-list': 'SELECT item_id::text AS key FROM shop_list',
  'inventory-tab': `SELECT owner || '/' || tab AS key FROM inventory_tabs
                    UNION SELECT owner || '/' || tab FROM inventory_slots`,
  visit: 'SELECT uid::text AS key FROM shop_visits',
};

// Notes the documents from before tracking started as changed now, so they get sent. A device that
// joins others reads theirs first: what it got from them is known by then, and isn't sent back.
// Returns how many it noted.
export async function queueUntracked(sql: Sql, kind: SyncKind): Promise<number> {
  const { rowCount } = await sql.query(
    `INSERT INTO sync_documents (kind, key, changed_at, deleted, sent)
     SELECT $1, key, date_trunc('milliseconds', clock_timestamp()), false, false
       FROM (${ALL_KEYS[kind]}) AS here
     ON CONFLICT DO NOTHING`,
    [kind],
  );
  return rowCount;
}

// The changes the server doesn't have yet, oldest first. Visits of a scan that's still running
// wait until it ends: they keep changing, and no other device should see a running scan.
export async function pendingDocuments(sql: Sql, limit: number): Promise<Pending[]> {
  const { rows } = await sql.query<{
    kind: SyncKind;
    key: string;
    changed_at: Date;
    deleted: boolean;
  }>(
    `SELECT kind, key, changed_at, deleted FROM sync_documents d
      WHERE NOT sent AND NOT EXISTS (
        SELECT 1 FROM shop_visits v JOIN scan_sessions s ON s.id = v.session_id
         WHERE v.uid = CASE WHEN d.kind = 'visit' THEN d.key::uuid END AND s.ended_at IS NULL)
      ORDER BY changed_at, kind, key
      LIMIT $1`,
    [limit],
  );
  return rows.map((row) => ({
    kind: row.kind,
    key: row.key,
    changedAt: row.changed_at.toISOString(),
    deleted: row.deleted,
  }));
}

// The server has this change. A document that changed again while it was being sent stays pending.
export async function markSent(
  sql: Sql,
  { kind, key, changedAt }: Pick<Pending, 'kind' | 'key' | 'changedAt'>,
): Promise<void> {
  await sql.query(
    'UPDATE sync_documents SET sent = true WHERE kind = $1 AND key = $2 AND changed_at = $3',
    [kind, key, changedAt],
  );
}

// Runs work without noting what it changes: for a change every device makes by itself (matching
// names again), and for one that came from another device. Needs a transaction: the silence is the
// transaction's own, and ends with it at the latest.
export async function withoutSync<T>(tx: Sql, work: () => Promise<T>): Promise<T> {
  await tx.query("SELECT set_config('app.sync_silent', 'on', true)");
  const result = await work();
  // Not in a finally: after an error Postgres refuses everything until the rollback, which ends
  // the silence too.
  await tx.query("SELECT set_config('app.sync_silent', 'off', true)");
  return result;
}
