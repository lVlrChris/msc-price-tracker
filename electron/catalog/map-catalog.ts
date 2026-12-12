import type { InferInsertModel } from 'drizzle-orm';
import type { maps } from '../db/schema.js';

// One row for the maps table, typed straight from the schema.
export type NewMap = InferInsertModel<typeof maps>;

// maplestory.io's map list for MapleStory Classic World (region MCW, version 1).
export const MAP_LIST_URL = 'https://maplestory.io/api/MCW/1/map';

// Like the item list: every entry is checked, and one that doesn't fit is skipped.
export function parseMapList(json: unknown): NewMap[] {
  if (!Array.isArray(json)) throw new Error('Expected the map list to be an array');
  return json.map(toMap).filter((map) => map !== null);
}

function toMap(entry: unknown): NewMap | null {
  if (typeof entry !== 'object' || entry === null) return null;
  const { id, name, streetName } = entry as Record<string, unknown>;
  if (!Number.isInteger(id) || typeof name !== 'string' || typeof streetName !== 'string') {
    return null;
  }
  const trimmed = name.trim();
  if (trimmed === '') return null;
  return { id: id as number, name: trimmed, streetName: streetName.trim() };
}
