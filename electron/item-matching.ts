import { and, eq, inArray, isNull, ne, or, sql } from 'drizzle-orm';
import { getDb } from './db.js';
import type { ResolvedName, ShopRow } from '../shared/types.js';
import type { ItemOf, Listing } from './listings.js';
import {
  buildCatalog,
  candidatesFor,
  matchName,
  type Catalog,
  type CatalogItem,
  type NameMatch,
} from './name-matching.js';
import { withoutEnhancement } from './parsing.js';
import { hasIcon } from './icon-presence.js';
import { identifyRow, type RowVerdict } from './row-identity.js';
import { itemNameMatches, items, priceRecords, shopSnapshots } from './schema.js';

// The item list, loaded once: 7,000+ names are matched against on every save.
let catalog: Catalog | null = null;
// What each scanned name matched, null for nothing: every saved frame asks about every row,
// and a fuzzy search compares a name with the whole list.
const nameMatches = new Map<string, NameMatch | null>();
// The items each name that matched nothing could be: the Prices view asks on every search.
const nameCandidates = new Map<string, CatalogItem[]>();

async function getCatalog(): Promise<Catalog | null> {
  if (!catalog) {
    const rows = await getDb()
      .select({ id: items.id, name: items.name, isCash: items.isCash })
      .from(items);
    if (rows.length === 0) return null; // not imported yet
    catalog = buildCatalog(rows);
  }
  return catalog;
}

// Call after the items table changes, so matching uses the new list.
export function forgetCatalog(): void {
  catalog = null;
  nameMatches.clear();
  nameCandidates.clear();
}

function matchOnce(name: string, truncated: boolean, current: Catalog): NameMatch | null {
  let match = nameMatches.get(name);
  if (match === undefined) {
    match = matchName(name, truncated, current);
    nameMatches.set(name, match);
  }
  return match;
}

// For telling listings apart when saving. A name ending in "..." counts as cut off whatever
// its flag says, so the name alone gives the same answer as matchNewNames.
export async function getItemOf(): Promise<ItemOf> {
  const current = await getCatalog();
  if (!current) return () => null; // not imported yet: names go by their text
  return (name) => matchOnce(name, false, current)?.itemId ?? null;
}

// What a new row's icon adds to its name, for saving it (row-identity.ts). Nothing while the
// item list isn't imported.
export async function getRowIdentifier(): Promise<
  (row: Pick<ShopRow, 'name' | 'truncated' | 'iconIds'>) => RowVerdict
> {
  const current = await getCatalog();
  if (!current) return () => ({ kind: 'name' });
  return (row) => identifyRow(row, current, hasIcon);
}

// The rows with what each one's icon settled, for the scan panel to show the item as soon as
// the shop is read. Unchanged while the item list isn't imported.
export async function withIconVerdicts(rows: ShopRow[]): Promise<ShopRow[]> {
  const current = await getCatalog();
  if (!current) return rows;
  return rows.map((row): ShopRow => {
    const verdict = identifyRow(row, current, hasIcon);
    if (verdict.kind === 'name') return { ...row, byIcon: null };
    if (verdict.kind === 'disputed') return { ...row, byIcon: verdict };
    // identifyRow gives the id the name's entry prefers, so that's its first item.
    const { name } = current.byId.get(verdict.itemId)!.items[0];
    return { ...row, byIcon: { kind: 'icon', itemId: verdict.itemId, name } };
  });
}

// The items a name with no match could be. Empty while the item list isn't imported.
export async function getCandidatesOf(): Promise<(name: string) => CatalogItem[]> {
  const current = await getCatalog();
  if (!current) return () => [];
  return (name) => {
    let candidates = nameCandidates.get(name);
    if (!candidates) {
      candidates = candidatesFor(name, current);
      nameCandidates.set(name, candidates);
    }
    return candidates;
  };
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
    const match = matchOnce(name, truncated, current);
    if (match) matches.push({ nameRaw: name, ...match });
  }

  // Another save may have matched the same name a moment ago: keep whichever came first.
  if (matches.length > 0) await db.insert(itemNameMatches).values(matches).onConflictDoNothing();
  return matches.length;
}

// A hover tooltip showed this listing's full name: store its item on the listing's
// records in this visit (usually saved by an earlier capture, before you hovered).
// Records that already have an item from a tooltip keep it; one from the icon, or a
// dispute, gives way, because a tooltip names the item outright. Returns the item, or
// null when the title matches no item.
export async function identifyListing(
  visitId: number,
  listing: Listing,
  title: string,
): Promise<number | null> {
  const current = await getCatalog();
  if (!current) return null;
  const match = matchName(withoutEnhancement(title), false, current);
  if (!match) return null;

  const db = getDb();
  const visitSnapshots = db
    .select({ id: shopSnapshots.id })
    .from(shopSnapshots)
    .where(eq(shopSnapshots.visitId, visitId));
  // The same listing as listingKey() means: an unreadable price compares by its raw text.
  await db
    .update(priceRecords)
    .set({ itemId: match.itemId, itemSource: 'tooltip' })
    .where(
      and(
        inArray(priceRecords.snapshotId, visitSnapshots),
        or(isNull(priceRecords.itemSource), ne(priceRecords.itemSource, 'tooltip')),
        eq(priceRecords.itemNameRaw, listing.name),
        listing.bundle === null
          ? isNull(priceRecords.bundleSize)
          : eq(priceRecords.bundleSize, listing.bundle),
        listing.price === null
          ? and(isNull(priceRecords.price), eq(priceRecords.rawPriceText, listing.rawPrice))
          : eq(priceRecords.price, listing.price),
        eq(priceRecords.soldOut, listing.soldOut),
      ),
    );
  return match.itemId;
}

// Which item each of these scanned names was matched to, for the scan panel to show
// the full or corrected name. Matches any new names first. Unmatched names are left out.
export async function resolveNames(names: string[]): Promise<ResolvedName[]> {
  await matchNewNames();
  if (names.length === 0) return [];
  const stored = await getDb()
    .select({
      nameRaw: itemNameMatches.nameRaw,
      itemId: items.id,
      itemName: items.name,
      method: itemNameMatches.method,
    })
    .from(itemNameMatches)
    .innerJoin(items, eq(items.id, itemNameMatches.itemId))
    .where(inArray(itemNameMatches.nameRaw, names));

  // A misread of a listing the visit already has ("hMeba" for "Meba") isn't saved: saving
  // matched it to the same item, so it's no new row (shop-snapshots.ts). With no record, it
  // has no row in item_name_matches either, so match it the way saving did.
  const current = await getCatalog();
  if (!current) return stored;
  const found = new Set(stored.map((row) => row.nameRaw));
  const unsaved = names.flatMap((name): ResolvedName[] => {
    if (found.has(name)) return [];
    const match = matchOnce(name, false, current);
    if (!match) return [];
    const { name: itemName } = current.byId.get(match.itemId)!.items[0];
    return [{ nameRaw: name, itemId: match.itemId, itemName, method: match.method }];
  });
  return [...stored, ...unsaved];
}
