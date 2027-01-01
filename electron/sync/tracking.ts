import type { SyncKind } from '../../shared/sync.js';
import type { Sql } from '../db/db.js';

// Which documents changed, and when. The database notes every change itself, with triggers
// (drizzle/0027_sync.sql, 0029_sync_rest.sql and 0031_price_fixes.sql); this turns that on, and reads
// what it noted. Every function here takes the transaction or database to work on, so the tests can
// give it one of their own.

export type Pending = { kind: SyncKind; key: string; changedAt: string; deleted: boolean };

// What syncs, in this order: the small lists first, so a first sync has them at once.
export const SYNC_KINDS: readonly SyncKind[] = [
  'shop-list',
  'inventory-tab',
  'watchlist',
  'craft-plan',
  'visit',
  'price-fix',
  'training',
];

// From now on, every change to this kind is noted. Doing it again changes nothing.
export async function startTracking(sql: Sql, kind: SyncKind): Promise<void> {
  await sql.query('INSERT INTO sync_state (kind) VALUES ($1) ON CONFLICT DO NOTHING', [kind]);
}

// Every document of a kind this device has.
const ALL_KEYS: Record<SyncKind, string> = {
  'shop-list': 'SELECT item_id::text AS key FROM shop_list',
  'inventory-tab': `SELECT owner || '/' || tab AS key FROM inventory_tabs
                    UNION SELECT owner || '/' || tab FROM inventory_slots`,
  watchlist: 'SELECT item_id::text AS key FROM watchlist',
  // An empty one isn't sent by itself: it would say nothing new.
  'craft-plan': `SELECT 'plan' AS key
                  WHERE EXISTS (SELECT 1 FROM craft_list) OR EXISTS (SELECT 1 FROM craft_itself)`,
  visit: 'SELECT uid::text AS key FROM shop_visits',
  'price-fix': 'SELECT uid::text AS key FROM price_fixes',
  training: 'SELECT uid::text AS key FROM training_sessions',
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

// A change the server doesn't have yet. Visits of a scan that's still running wait until it ends:
// they keep changing, and no other device should see a running scan. A training session is saved
// every few seconds, and can be carried on for 5 minutes after (AWAY_GRACE_MS in
// src/training/training.ts), so it waits until 10 minutes after its last save.
const PENDING = `NOT sent AND kind = ANY($1::text[]) AND NOT EXISTS (
  SELECT 1 FROM shop_visits v JOIN scan_sessions s ON s.id = v.session_id
   WHERE v.uid = CASE WHEN d.kind = 'visit' THEN d.key::uuid END AND s.ended_at IS NULL)
  AND NOT EXISTS (
  SELECT 1 FROM training_sessions t
   WHERE t.uid = CASE WHEN d.kind = 'training' THEN d.key::uuid END
     AND t.ended_at > now() - interval '10 minutes')`;

// The changes of these kinds the server doesn't have yet, oldest first.
export async function pendingDocuments(
  sql: Sql,
  limit: number,
  kinds: readonly SyncKind[] = SYNC_KINDS,
): Promise<Pending[]> {
  const { rows } = await sql.query<{
    kind: SyncKind;
    key: string;
    changed_at: Date;
    deleted: boolean;
  }>(
    `SELECT kind, key, changed_at, deleted FROM sync_documents d
      WHERE ${PENDING} ORDER BY changed_at, kind, key LIMIT $2`,
    [kinds, limit],
  );
  return rows.map((row) => ({
    kind: row.kind,
    key: row.key,
    changedAt: row.changed_at.toISOString(),
    deleted: row.deleted,
  }));
}

export async function countPending(sql: Sql, kinds: readonly SyncKind[]): Promise<number> {
  const { rows } = await sql.query<{ count: number }>(
    `SELECT count(*)::int AS count FROM sync_documents d WHERE ${PENDING}`,
    [kinds],
  );
  return rows[0].count;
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

// How far this device has read the server's changes of a kind.
export async function readUpTo(sql: Sql, kind: SyncKind): Promise<number> {
  const { rows } = await sql.query<{ read_up_to: number }>(
    'SELECT read_up_to::float8 AS read_up_to FROM sync_state WHERE kind = $1',
    [kind],
  );
  return rows[0]?.read_up_to ?? 0;
}

export async function saveReadUpTo(sql: Sql, kind: SyncKind, change: number): Promise<void> {
  await sql.query('UPDATE sync_state SET read_up_to = $2 WHERE kind = $1', [kind, change]);
}

// For a server that has none of this device's changes: read it from the start, and send everything.
// Each document keeps the time it changed, so whichever device has the latest still wins.
export async function startOver(sql: Sql): Promise<void> {
  await sql.query('UPDATE sync_state SET read_up_to = 0');
  await sql.query('UPDATE sync_documents SET sent = false');
}

// Sync is off: changes are no longer noted. What was noted goes too. It would be out of date when
// sync is turned on again, so this device then starts like a new one.
export async function stopTracking(tx: Sql): Promise<void> {
  await tx.query('DELETE FROM sync_state');
  await tx.query('DELETE FROM sync_documents');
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
