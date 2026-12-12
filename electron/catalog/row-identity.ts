import type { ShopRow } from '../../shared/types.js';
import {
  buildCatalog,
  CHARS_PER_EDIT_AMONG_ICON,
  matchName,
  type Catalog,
  type NameMatch,
} from './name-matching.js';

// Which item a shop row is, from its name and its icon together. Pure, so it's unit-tested.
//
// Each narrows the other. The icon gives one item, or a group sharing that art (a scroll's icon
// only shows Lesser, Intermediate, Greater...). The name then picks within the group, so a cut-off
// "Hat Accuracy Scroll: Inter..." that fits several items by name alone is one item here. Neither
// decides alone, and when they disagree nobody does: a believable wrong item is worse than none.

// - name: the icon adds nothing (no icon read, or it agrees), so the name's match stands as today.
// - icon: the name had no match of its own, and the icon's items narrowed it to this one.
// - disputed: the name matched an item the icon rules out. No item until a tooltip settles it.
export type RowVerdict = { kind: 'name' } | { kind: 'icon'; itemId: number } | { kind: 'disputed' };

// `hasIcon`: whether the matcher has an icon for an item. One without (maplestory.io has none for
// 170 items, mostly cash Equip) can't be what the icon shows, so the icon can't rule it out.
export function identifyRow(
  row: Pick<ShopRow, 'name' | 'truncated' | 'iconIds'>,
  catalog: Catalog,
  hasIcon: (itemId: number) => boolean,
): RowVerdict {
  // Ids the catalog doesn't have (an item removed since) can't be compared by name.
  const iconItems = row.iconIds.flatMap((id) => {
    const item = catalog.byId.get(id)?.items.find((candidate) => candidate.id === id);
    return item ? [item] : [];
  });
  if (iconItems.length === 0) return { kind: 'name' };
  const iconNames = new Set(iconItems.map((item) => catalog.byId.get(item.id)!.key));

  // Compared by name, not id: a few names exist under several ids, all the same item to a player.
  const byName = matchName(row.name, row.truncated, catalog);
  if (byName) {
    const named = catalog.byId.get(byName.itemId)!;
    if (iconNames.has(named.key)) return { kind: 'name' };
    // The icon matched a look-alike of an item it has no picture of.
    if (!named.items.some((item) => hasIcon(item.id))) return { kind: 'name' };
    return { kind: 'disputed' };
  }

  // The same rules as matching against every item, only against the icon's few, and a little
  // looser where one of them stands alone: the icon is evidence too.
  const narrowed = matchName(
    row.name,
    row.truncated,
    buildCatalog(iconItems),
    CHARS_PER_EDIT_AMONG_ICON,
  );
  if (!narrowed) return { kind: 'name' };
  // The id the whole catalog prefers for that name, so these listings group with the name's own.
  return { kind: 'icon', itemId: catalog.byId.get(narrowed.itemId)!.items[0].id };
}

// Where a listing's item came from, as price_records.item_source stores it (schema.ts).
export type ItemSource = 'exact' | 'prefix' | 'fuzzy' | 'tooltip' | 'icon' | 'disputed';
export type ListingItem = { itemId: number | null; itemSource: ItemSource | null };

// The item a listing is saved with: the icon's, when it narrowed the name; none, when it rules
// out the name's match; else the name's match, and how it was made. Null for no match at all.
export function listingItem(verdict: RowVerdict, byName: NameMatch | null): ListingItem {
  if (verdict.kind === 'icon') return { itemId: verdict.itemId, itemSource: 'icon' };
  if (verdict.kind === 'disputed') return { itemId: null, itemSource: 'disputed' };
  return byName
    ? { itemId: byName.itemId, itemSource: byName.method }
    : { itemId: null, itemSource: null };
}
