import { eq, isNull, sql } from 'drizzle-orm';
import { getDb } from './db.js';
import { buildCatalog, matchName, type Catalog } from './name-matching.js';
import { itemNameMatches, items, priceRecords } from './schema.js';

// The item list, loaded once: 7,000+ names are matched against on every save.
let catalog: Catalog | null = null;
// Names that matched nothing, so the next save doesn't redo the fuzzy search for them.
const unmatchable = new Set<string>();

async function getCatalog(): Promise<Catalog | null> {
  if (!catalog) {
    const rows = await getDb().select({ id: items.id, name: items.name, isCash: items.isCash }).from(items);
    if (rows.length === 0) return null; // not imported yet
    catalog = buildCatalog(rows);
  }
  return catalog;
}

// Call after the items table changes, so matching uses the new list.
export function forgetCatalog(): void {
  catalog = null;
  unmatchable.clear();
}

// Matches every scanned name that has no match yet. Returns how many it matched.
export async function matchNewNames(): Promise<number> {
  const current = await getCatalog();
  if (!current) return 0;

  const db = getDb();
  // Distinct names with no row in item_name_matches (a left join that found nothing).
  const unmatched = await db
    .select({
      name: priceRecords.itemNameRaw,
      truncated: sql<boolean>`bool_or(${priceRecords.nameTruncated})`,
    })
    .from(priceRecords)
    .leftJoin(itemNameMatches, eq(itemNameMatches.nameRaw, priceRecords.itemNameRaw))
    .where(isNull(itemNameMatches.nameRaw))
    .groupBy(priceRecords.itemNameRaw);

  const matches = [];
  for (const { name, truncated } of unmatched) {
    if (unmatchable.has(name)) continue;
    const match = matchName(name, truncated, current);
    if (match) matches.push({ nameRaw: name, ...match });
    else unmatchable.add(name);
  }

  // Another save may have matched the same name a moment ago: keep whichever came first.
  if (matches.length > 0) await db.insert(itemNameMatches).values(matches).onConflictDoNothing();
  return matches.length;
}
