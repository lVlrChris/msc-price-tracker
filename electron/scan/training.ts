import type { PastTraining, SavedTraining, TrainingSave } from '../../shared/types.js';
import { listItemNames } from '../catalog/item-matching.js';
import { inTransaction, query } from '../db/db.js';

// Training sessions: one stay in one map, with what the EXP bar read (src/training/training.ts). The
// panel saves a session every few seconds while it gains EXP; each save brings only the new
// readings.

const MAX_READINGS = 10_000;
const MAX_LOOT = 1000; // different items in one session, picked up or used
const MAX_EXP = 1e15; // far above any level's EXP, and still exact as a JavaScript number

// Checks a session sent by the panel (training:save): untrusted until then.
export function isTrainingSave(value: unknown): value is TrainingSave {
  if (typeof value !== 'object' || value === null) return false;
  const input = value as Record<string, unknown>;
  const count = (v: unknown, max: number) =>
    typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= max;
  const date = (v: unknown) => v instanceof Date && !Number.isNaN(v.getTime());
  const reading = (v: unknown) => {
    if (typeof v !== 'object' || v === null) return false;
    const r = v as Record<string, unknown>;
    return (
      date(r.at) &&
      count(r.exp, MAX_EXP) &&
      typeof r.percent === 'number' &&
      r.percent >= 0 &&
      r.percent < 100 &&
      (r.mesos === null || count(r.mesos, MAX_EXP))
    );
  };
  const item = (v: unknown) => {
    if (typeof v !== 'object' || v === null) return false;
    const i = v as Record<string, unknown>;
    return (
      (i.itemId === null || count(i.itemId, 2 ** 31 - 1)) &&
      typeof i.name === 'string' &&
      i.name.length <= 200 &&
      count(i.count, 2 ** 31 - 1)
    );
  };
  const items = (v: unknown) => Array.isArray(v) && v.length <= MAX_LOOT && v.every(item);
  const loot = (v: unknown) => {
    if (v === null) return true;
    if (typeof v !== 'object') return false;
    const picked = v as Record<string, unknown>;
    return count(picked.mesos, MAX_EXP) && items(picked.items);
  };
  return (
    (input.id === null || count(input.id, Number.MAX_SAFE_INTEGER)) &&
    (input.mapId === null || count(input.mapId, 2 ** 31 - 1)) &&
    (input.mapNameRaw === null ||
      (typeof input.mapNameRaw === 'string' && input.mapNameRaw.length <= 200)) &&
    date(input.startedAt) &&
    date(input.endedAt) &&
    count(input.expGained, MAX_EXP) &&
    count(input.levelsGained, 1000) &&
    count(input.deaths, 1000) &&
    count(input.expLost, MAX_EXP) &&
    loot(input.loot) &&
    (input.used === null || items(input.used)) &&
    Array.isArray(input.readings) &&
    input.readings.length <= MAX_READINGS &&
    input.readings.every(reading)
  );
}

// Creates the session (id null) or updates it, and adds the new readings, in one transaction.
// A map learned after the session started fills in the one it didn't know.
export function saveTraining(input: TrainingSave): Promise<number> {
  return inTransaction(async (tx) => {
    const values = [
      input.mapId,
      input.mapNameRaw,
      input.startedAt,
      input.endedAt,
      input.expGained,
      input.levelsGained,
      input.deaths,
      input.expLost,
      input.loot?.mesos ?? null,
      input.used !== null,
    ];
    let id = input.id;
    if (id === null) {
      const created = await tx.query<{ id: string }>(
        `INSERT INTO training_sessions
           (map_id, map_name_raw, started_at, ended_at, exp_gained, levels_gained, deaths, exp_lost,
            mesos_gained, used_read)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
         RETURNING id`,
        values,
      );
      id = Number(created.rows[0].id);
    } else {
      const updated = await tx.query(
        `UPDATE training_sessions
            SET map_id = COALESCE(map_id, $2), map_name_raw = COALESCE(map_name_raw, $3),
                started_at = $4, ended_at = $5, exp_gained = $6, levels_gained = $7,
                deaths = $8, exp_lost = $9, mesos_gained = COALESCE($10, mesos_gained),
                used_read = used_read OR $11
          WHERE id = $1`,
        [id, ...values],
      );
      if (updated.rowCount === 0) throw new Error(`Training session ${id} doesn't exist.`);
    }
    for (const reading of input.readings) {
      await tx.query(
        `INSERT INTO exp_readings (session_id, at, exp, percent_hundredths, mesos)
         VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT DO NOTHING`,
        [id, reading.at, reading.exp, Math.round(reading.percent * 100), reading.mesos],
      );
    }
    for (const { itemId, name, count } of input.loot?.items ?? []) {
      await tx.query(
        `INSERT INTO training_loot (session_id, name, item_id, count)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (session_id, name) DO UPDATE
           SET count = EXCLUDED.count, item_id = COALESCE(EXCLUDED.item_id, training_loot.item_id)`,
        [id, name, itemId, count],
      );
    }
    for (const { itemId, name, count } of input.used ?? []) {
      await tx.query(
        `INSERT INTO training_used (session_id, name, item_id, count)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (session_id, name) DO UPDATE SET count = EXCLUDED.count`,
        [id, name, itemId, count],
      );
    }
    return id;
  });
}

// The session saved last, with its readings in order, so a panel that reloads can carry it on
// (src/training/training.ts, resumeTraining). Its map as the place watcher reads it: the map list's name
// when the id matched, else the name read.
export async function latestTraining(): Promise<SavedTraining | null> {
  const { rows } = await query<{
    id: string;
    map_id: number | null;
    map_name: string | null;
    map_name_raw: string | null;
    started_at: Date;
    ended_at: Date;
    mesos_gained: string | null;
    used_read: boolean;
  }>(
    `SELECT s.id, s.map_id, m.name AS map_name, s.map_name_raw, s.started_at, s.ended_at,
            s.mesos_gained, s.used_read
       FROM training_sessions s
       LEFT JOIN maps m ON m.id = s.map_id
      ORDER BY s.ended_at DESC
      LIMIT 1`,
  );
  const session = rows[0];
  if (!session) return null;
  const readings = await query<{
    at: Date;
    exp: string;
    percent_hundredths: number;
    mesos: string | null;
  }>(
    `SELECT at, exp, percent_hundredths, mesos FROM exp_readings WHERE session_id = $1 ORDER BY at`,
    [session.id],
  );
  const items = await query<{ item_id: number | null; name: string; count: number }>(
    `SELECT item_id, name, count FROM training_loot
      WHERE session_id = $1 ORDER BY count DESC, name`,
    [session.id],
  );
  const used = await query<{ item_id: number | null; name: string; count: number }>(
    `SELECT item_id, name, count FROM training_used
      WHERE session_id = $1 ORDER BY count DESC, name`,
    [session.id],
  );
  // What the last hour gained goes across maps, so the sessions before it count too.
  const before = await query<{ at: Date; exp: string; percent_hundredths: number }>(
    `SELECT at, exp, percent_hundredths FROM exp_readings
      WHERE session_id <> $1 AND at >= $2::timestamptz - interval '1 hour' AND at < $3
      ORDER BY at`,
    [session.id, session.ended_at, session.started_at],
  );
  // One saved without its item gets it once the item list knows the name.
  const names = items.rows.some((item) => item.item_id === null) ? await listItemNames() : [];
  const idOf = (name: string) => names.find((item) => item.name === name)?.id ?? null;
  const raw = session.map_name_raw;
  return {
    id: Number(session.id),
    map:
      raw === null ? null : { mapId: session.map_id, name: session.map_name ?? raw, rawName: raw },
    startedAt: session.started_at,
    endedAt: session.ended_at,
    loot:
      session.mesos_gained === null
        ? null
        : {
            mesos: Number(session.mesos_gained),
            items: items.rows.map(({ item_id, name, count }) => ({
              itemId: item_id ?? idOf(name),
              name,
              count,
            })),
          },
    used: session.used_read
      ? used.rows.map(({ item_id, name, count }) => ({ itemId: item_id, name, count }))
      : null,
    readings: readings.rows.map((r) => ({
      at: r.at,
      exp: Number(r.exp),
      percent: r.percent_hundredths / 100,
      mesos: r.mesos === null ? null : Number(r.mesos),
    })),
    before: before.rows.map((r) => ({
      at: r.at,
      exp: Number(r.exp),
      percent: r.percent_hundredths / 100,
    })),
  };
}

// Earlier sessions in a map, the latest first: by its id when the map matched the map list,
// else by the name read.
export async function listTrainingInMap(
  mapId: number | null,
  mapNameRaw: string,
): Promise<PastTraining[]> {
  const { rows } = await query<{
    id: string;
    started_at: Date;
    ended_at: Date;
    exp_gained: string;
  }>(
    `SELECT id, started_at, ended_at, exp_gained
       FROM training_sessions
      WHERE ${mapId === null ? 'map_id IS NULL AND map_name_raw = $1' : 'map_id = $1'}
      ORDER BY started_at DESC
      LIMIT 20`,
    [mapId ?? mapNameRaw],
  );
  return rows.map((row) => ({
    id: Number(row.id),
    startedAt: row.started_at,
    endedAt: row.ended_at,
    expGained: Number(row.exp_gained),
  }));
}
