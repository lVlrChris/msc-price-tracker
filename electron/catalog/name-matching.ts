// Decides which item an OCR'd shop name means. Pure: no database, so it's unit-tested.

export type CatalogItem = { id: number; name: string; isCash: boolean };
export type NameMatch = {
  itemId: number;
  method: 'exact' | 'prefix' | 'fuzzy';
  candidates: number;
};

// One distinct name and every item carrying it, preferred item first.
type Entry = { key: string; items: CatalogItem[] };
export type Catalog = { entries: Entry[]; byKey: Map<string, Entry>; byId: Map<number, Entry> };

// The shop cuts long names off with "..." (sometimes OCR'd as fewer dots or "…").
export const TRUNCATION = /(\.{2,}|…)$/;

// Edits allowed per character of the name for a fuzzy match: 1 per 7, so names
// shorter than 7 characters must match exactly, and junk readings stay unmatched.
export const CHARS_PER_EDIT = 7;

// More edits are allowed, 1 per 3 characters, when only one name is that close: every
// other name is at least CLEAR_MARGIN edits further away. This catches a short name with
// a stray character read off the shop border ("Silver Ore |"), while "heat" stays
// unmatched: it's one edit from both "Heart" and "Meat".
export const CHARS_PER_EDIT_ALONE = 3;
export const CLEAR_MARGIN = 2;

// Looser still, 1 per 2 characters, among the few items a shop row's icon showed: the icon
// already agrees, so the name only has to pick within them, not find one item in 7,000. Seen
// live: "Meba" read as "hMeha" every time, 2 edits in 5 letters (row-identity.ts).
export const CHARS_PER_EDIT_AMONG_ICON = 2;

// Too short a prefix fits too many items to mean anything.
const MIN_PREFIX = 3;

export function normalize(name: string): string {
  return name.trim().replace(/\s+/g, ' ').toLowerCase();
}

// Players can't sell cash-shop items, so a tradable item wins a tie; then the lowest id.
function preferred(a: CatalogItem, b: CatalogItem): number {
  return Number(a.isCash) - Number(b.isCash) || a.id - b.id;
}

// Every name as it's written, with its preferred item. Names that differ only in capitals are one
// entry, but stay two names here.
export function namedItems({ entries }: Catalog): { id: number; name: string }[] {
  return entries.flatMap(({ items }) =>
    [...new Set(items.map((item) => item.name))].map((name) => ({ id: items[0].id, name })),
  );
}

export function buildCatalog(items: CatalogItem[]): Catalog {
  const byKey = new Map<string, Entry>();
  for (const item of items) {
    const key = normalize(item.name);
    const entry = byKey.get(key);
    if (entry) entry.items.push(item);
    else byKey.set(key, { key, items: [item] });
  }
  const entries = [...byKey.values()];
  const byId = new Map<number, Entry>();
  for (const entry of entries) {
    entry.items.sort(preferred);
    for (const item of entry.items) byId.set(item.id, entry);
  }
  return { entries, byKey, byId };
}

// `charsPerEditAlone`: how loose the alone limit is, for a catalog that's already narrowed.
export function matchName(
  raw: string,
  truncated: boolean,
  catalog: Catalog,
  charsPerEditAlone = CHARS_PER_EDIT_ALONE,
): NameMatch | null {
  const key = normalize(raw);

  if (truncated || TRUNCATION.test(key)) {
    const prefix = key.replace(TRUNCATION, '').trimEnd();
    if (prefix.length < MIN_PREFIX) return null;
    const hits = catalog.entries.filter((entry) => entry.key.startsWith(prefix));
    if (hits.length > 1) return null; // e.g. "Overall Armor DEF Scroll..." fits Lesser, Greater, ...
    if (hits.length === 1) return pick(hits[0], 'prefix');
    // No name starts with it, so the visible part probably has a misread in it:
    // compare it with the same number of characters at the start of each name.
    return fuzzy(prefix, (entry) => entry.key.slice(0, prefix.length), catalog, charsPerEditAlone);
  }

  const exact = catalog.byKey.get(key);
  if (exact) return pick(exact, 'exact');
  return fuzzy(key, (entry) => entry.key, catalog, charsPerEditAlone);
}

// Several items can share one name (different ids, same item to a player): the preferred one wins.
function pick(entry: Entry, method: NameMatch['method']): NameMatch {
  return { itemId: entry.items[0].id, method, candidates: entry.items.length };
}

// The closest name within the allowed number of edits, or within the looser number
// when no other name comes near. Two different names equally close is a guess we don't
// make: the name stays unmatched for you to fix. For a truncated name that includes
// several full names sharing the same start.
function fuzzy(
  target: string,
  keyOf: (entry: Entry) => string,
  catalog: Catalog,
  charsPerEditAlone: number,
): NameMatch | null {
  const allowed = Math.floor(target.length / CHARS_PER_EDIT);
  const allowedAlone = Math.floor(target.length / charsPerEditAlone);
  const near = nearEntries(target, keyOf, catalog, charsPerEditAlone);
  if (near.length === 0) return null;

  const [closest, runnerUp] = near;
  if (runnerUp?.distance === closest.distance) return null;
  const alone = !runnerUp || runnerUp.distance >= closest.distance + CLEAR_MARGIN;
  if (closest.distance <= allowed || (alone && closest.distance <= allowedAlone)) {
    return pick(closest.entry, 'fuzzy');
  }
  return null;
}

// Every name close enough to matter, closest first: as the best distance drops, so does the
// limit, since only names within CLEAR_MARGIN of the best can stop it from standing alone.
function nearEntries(
  target: string,
  keyOf: (entry: Entry) => string,
  catalog: Catalog,
  charsPerEditAlone = CHARS_PER_EDIT_ALONE,
): { entry: Entry; distance: number }[] {
  const allowedAlone = Math.floor(target.length / charsPerEditAlone);
  if (allowedAlone === 0) return [];

  const near: { entry: Entry; distance: number }[] = [];
  let limit = allowedAlone + CLEAR_MARGIN - 1;
  for (const entry of catalog.entries) {
    const distance = editDistance(target, keyOf(entry), limit);
    if (distance > limit) continue;
    near.push({ entry, distance });
    limit = Math.min(limit, distance + CLEAR_MARGIN - 1);
  }
  return near.sort((a, b) => a.distance - b.distance);
}

// The items a name that matched nothing could be, by name, for showing it: never to pick
// one. A cut-off name's are the names it starts; failing that, as for a full name, the
// closest names within the looser number of edits.
export function candidatesFor(raw: string, catalog: Catalog): CatalogItem[] {
  const key = normalize(raw);
  const cutOff = TRUNCATION.test(key);
  const target = cutOff ? key.replace(TRUNCATION, '').trimEnd() : key;
  if (target.length < MIN_PREFIX) return [];

  let entries = cutOff ? catalog.entries.filter((entry) => entry.key.startsWith(target)) : [];
  if (entries.length === 0) {
    const keyOf = (entry: Entry) => (cutOff ? entry.key.slice(0, target.length) : entry.key);
    const near = nearEntries(target, keyOf, catalog);
    const allowedAlone = Math.floor(target.length / CHARS_PER_EDIT_ALONE);
    entries = near
      .filter(({ distance }) => distance === near[0].distance && distance <= allowedAlone)
      .map(({ entry }) => entry);
  }
  return entries.map((entry) => entry.items[0]).sort((a, b) => a.name.localeCompare(b.name));
}

// Levenshtein distance: how many single-character insertions, deletions or replacements
// turn a into b. Gives up early (returns max + 1) once the answer must exceed max.
export function editDistance(a: string, b: string, max: number): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let previous = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const current = [i];
    let rowMin = i;
    for (let j = 1; j <= b.length; j++) {
      const replace = previous[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1);
      current[j] = Math.min(replace, previous[j] + 1, current[j - 1] + 1);
      rowMin = Math.min(rowMin, current[j]);
    }
    if (rowMin > max) return max + 1;
    previous = current;
  }
  return previous[b.length];
}
