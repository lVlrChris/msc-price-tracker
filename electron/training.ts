import type { PastTraining, TrainingSave } from '../shared/types.js';
import { inTransaction, query } from './db.js';

// Training sessions: one stay in one map, with what the EXP bar read (src/training.ts). The
// panel saves a session every few seconds while it gains EXP; each save brings only the new
// readings.

const MAX_READINGS = 10_000;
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
      r.percent < 100
    );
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
    ];
    let id = input.id;
    if (id === null) {
      const created = await tx.query<{ id: string }>(
        `INSERT INTO training_sessions
           (map_id, map_name_raw, started_at, ended_at, exp_gained, levels_gained, deaths, exp_lost)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         RETURNING id`,
        values,
      );
      id = Number(created.rows[0].id);
    } else {
      const updated = await tx.query(
        `UPDATE training_sessions
            SET map_id = COALESCE(map_id, $2), map_name_raw = COALESCE(map_name_raw, $3),
                started_at = $4, ended_at = $5, exp_gained = $6, levels_gained = $7,
                deaths = $8, exp_lost = $9
          WHERE id = $1`,
        [id, ...values],
      );
      if (updated.rowCount === 0) throw new Error(`Training session ${id} doesn't exist.`);
    }
    for (const reading of input.readings) {
      await tx.query(
        `INSERT INTO exp_readings (session_id, at, exp, percent_hundredths)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT DO NOTHING`,
        [id, reading.at, reading.exp, Math.round(reading.percent * 100)],
      );
    }
    return id;
  });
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
