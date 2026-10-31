// Decides which item an OCR'd shop name means. Pure: no database, so it's unit-tested.

export type CatalogItem = { id: number; name: string; isCash: boolean };
export type NameMatch = { itemId: number; method: 'exact' | 'prefix' | 'fuzzy'; candidates: number };

// One distinct name and every item carrying it, preferred item first.
type Entry = { key: string; items: CatalogItem[] };
export type Catalog = { entries: Entry[]; byKey: Map<string, Entry> };

// The shop cuts long names off with "..." (sometimes OCR'd as fewer dots or "…").
const TRUNCATION = /(\.{2,}|…)$/;

// Edits allowed per character of the name for a fuzzy match: 1 per 7, so names
// shorter than 7 characters must match exactly, and junk readings stay unmatched.
const CHARS_PER_EDIT = 7;

// Too short a prefix fits too many items to mean anything.
const MIN_PREFIX = 3;

export function normalize(name: string): string {
  return name.trim().replace(/\s+/g, ' ').toLowerCase();
}

// Players can't sell cash-shop items, so a tradable item wins a tie; then the lowest id.
function preferred(a: CatalogItem, b: CatalogItem): number {
  return Number(a.isCash) - Number(b.isCash) || a.id - b.id;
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
  for (const entry of entries) entry.items.sort(preferred);
  // "The first result" for several candidates means this order.
  entries.sort((a, b) => preferred(a.items[0], b.items[0]));
  return { entries, byKey };
}

export function matchName(raw: string, truncated: boolean, catalog: Catalog): NameMatch | null {
  const key = normalize(raw);

  if (truncated || TRUNCATION.test(key)) {
    const prefix = key.replace(TRUNCATION, '').trimEnd();
    if (prefix.length < MIN_PREFIX) return null;
    const hits = catalog.entries.filter((entry) => entry.key.startsWith(prefix));
    if (hits.length > 0) return pick(hits, 'prefix');
    // No name starts with it, so the visible part probably has a misread in it:
    // compare it with the same number of characters at the start of each name.
    return fuzzy(prefix, (entry) => entry.key.slice(0, prefix.length), catalog);
  }

  const exact = catalog.byKey.get(key);
  if (exact) return pick([exact], 'exact');
  return fuzzy(key, (entry) => entry.key, catalog);
}

function pick(entries: Entry[], method: NameMatch['method']): NameMatch {
  const candidates = entries.reduce((total, entry) => total + entry.items.length, 0);
  return { itemId: entries[0].items[0].id, method, candidates };
}

// The closest name within the allowed number of edits. Two different names equally
// close is a guess we don't make: the name stays unmatched for you to fix.
function fuzzy(target: string, keyOf: (entry: Entry) => string, catalog: Catalog): NameMatch | null {
  const allowed = Math.floor(target.length / CHARS_PER_EDIT);
  if (allowed === 0) return null;

  let best = allowed;
  let closest: Entry[] = [];
  for (const entry of catalog.entries) {
    const key = keyOf(entry);
    const distance = editDistance(target, key, best);
    if (distance > allowed) continue;
    if (distance < best || closest.length === 0) {
      best = distance;
      closest = [entry];
    } else if (distance === best) {
      closest.push(entry);
    }
  }
  if (closest.length === 0) return null;
  // Entries whose compared part is identical are the same answer (a truncated name's
  // several candidates); different compared parts at the same distance are ambiguous.
  const distinct = new Set(closest.map(keyOf));
  if (distinct.size > 1) return null;
  return pick(closest, 'fuzzy');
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
