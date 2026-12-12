import type { InferInsertModel } from 'drizzle-orm';
import type { items } from '../db/schema.js';

// One row for the items table, typed straight from the schema.
export type NewItem = InferInsertModel<typeof items>;

// maplestory.io's item list for MapleStory Classic World (region MCW, version 1).
export const ITEM_LIST_URL = 'https://maplestory.io/api/MCW/1/item';

// The API is outside our control, so every entry is checked instead of trusted.
// An entry that doesn't fit is skipped: one odd item shouldn't block the other 7,000.
export function parseItemList(json: unknown): NewItem[] {
  if (!Array.isArray(json)) throw new Error('Expected the item list to be an array');
  return json.map(toItem).filter((item) => item !== null);
}

function toItem(entry: unknown): NewItem | null {
  if (typeof entry !== 'object' || entry === null) return null;
  const { id, name, isCash, typeInfo } = entry as Record<string, unknown>;
  const category =
    typeof typeInfo === 'object' && typeInfo !== null
      ? (typeInfo as Record<string, unknown>).overallCategory
      : undefined;

  if (!Number.isInteger(id) || typeof name !== 'string' || typeof isCash !== 'boolean') return null;
  if (typeof category !== 'string') return null;

  // A few names have stray spaces around them, which would break exact name matching.
  const trimmed = name.trim();
  if (trimmed === '') return null;

  return { id: id as number, name: trimmed, category, isCash };
}

// One item's details, which carry what an NPC shop pays for it (the item list doesn't).
export const itemDetailsUrl = (id: number) => `${ITEM_LIST_URL}/${id}`;

// What an NPC pays for one of the item, from its details: `metaInfo.price`, in mesos. 0 is a real
// answer (quest items, some starter gear: an NPC pays nothing), and so is no price at all: the
// game's own default (skins, hair, coupons; 422 of 2,655 items). Null only for details that
// aren't an object, or a price that isn't a whole number of mesos, so it's asked again.
export function parseNpcPrice(json: unknown): number | null {
  if (typeof json !== 'object' || json === null) return null;
  const { metaInfo } = json as Record<string, unknown>;
  if (metaInfo === undefined) return 0;
  if (typeof metaInfo !== 'object' || metaInfo === null) return null;
  const { price } = metaInfo as Record<string, unknown>;
  if (price === undefined) return 0;
  return Number.isInteger(price) && (price as number) >= 0 ? (price as number) : null;
}
