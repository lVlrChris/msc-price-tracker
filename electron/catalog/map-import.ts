import { count, sql } from 'drizzle-orm';
import { getDb, inTransaction, query } from '../db/db.js';
import { MAP_LIST_URL, parseMapList } from './map-catalog.js';
import { mapleFetch } from './maplestory-api.js';
import { buildMapCatalog, mapByName, type MapCatalog } from './map-matching.js';
import { maps } from '../db/schema.js';
import { withoutSync } from '../sync/tracking.js';

// Downloads the whole map list and saves every map. Running it again is safe: a map that
// already exists gets its fields refreshed. One INSERT: the 350 or so maps stay far below
// Postgres's limit, which is also why, unlike the items, there are no batches.
export async function importMaps(): Promise<number> {
  const response = await mapleFetch(MAP_LIST_URL, {
    signal: AbortSignal.timeout(60_000),
  });
  if (!response.ok) throw new Error(`Map list download failed: HTTP ${response.status}`);

  const rows = parseMapList(await response.json());
  if (rows.length === 0) throw new Error('The map list download contained no usable maps');

  await getDb()
    .insert(maps)
    .values(rows)
    .onConflictDoUpdate({
      target: maps.id,
      set: { name: sql`excluded.name`, streetName: sql`excluded.street_name` },
    });
  return rows.length;
}

// The list rarely changes, so it's only downloaded while the table is still empty.
// Returns how many maps were imported, or null when nothing needed doing.
export async function importMapsIfEmpty(): Promise<number | null> {
  const [{ total }] = await getDb().select({ total: count() }).from(maps);
  if (total > 0) return null;
  return importMaps();
}

// The map list, loaded once. An empty table isn't kept, so a list imported later still counts.
let catalog: MapCatalog | null = null;

export async function getMapCatalog(): Promise<MapCatalog> {
  if (catalog) return catalog;
  const rows = await getDb().select().from(maps);
  const loaded = buildMapCatalog(rows);
  if (rows.length > 0) catalog = loaded;
  return loaded;
}

// Matches the saved training sessions that have a name but no map again: the matching rules may
// have improved since, and sessions in one map have to share its id to be compared. Only fills in
// what's missing; map_name_raw stays as read. Returns how many sessions got their map.
export async function rematchTrainingMaps(): Promise<number> {
  const current = await getMapCatalog();
  const { rows } = await query<{ name: string }>(
    `SELECT DISTINCT map_name_raw AS name FROM training_sessions
      WHERE map_id IS NULL AND map_name_raw IS NOT NULL`,
  );
  let matched = 0;
  for (const { name } of rows) {
    const mapId = mapByName(name, current);
    if (mapId === null) continue;
    // Every device works this out by itself, so it isn't sent to the others.
    const { rowCount } = await inTransaction((tx) =>
      withoutSync(tx, () =>
        tx.query(
          'UPDATE training_sessions SET map_id = $1 WHERE map_id IS NULL AND map_name_raw = $2',
          [mapId, name],
        ),
      ),
    );
    matched += rowCount;
  }
  return matched;
}
