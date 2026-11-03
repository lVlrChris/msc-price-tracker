import { count, sql } from 'drizzle-orm';
import { getDb } from './db.js';
import { MAP_LIST_URL, parseMapList } from './map-catalog.js';
import { buildMapCatalog, type MapCatalog } from './map-matching.js';
import { maps } from './schema.js';

// Downloads the whole map list and saves every map. Running it again is safe: a map that
// already exists gets its fields refreshed. One INSERT: the 350 or so maps stay far below
// Postgres's limit, which is also why, unlike the items, there are no batches.
export async function importMaps(): Promise<number> {
  const response = await fetch(MAP_LIST_URL, {
    headers: { 'User-Agent': 'ms-price-tracker (personal price tracker)' },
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
