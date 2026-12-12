import type { ItemRef, WatchedItem, WatchMatch, WatchMatchInput } from '../../shared/types.js';
import { nameFitsTitle } from './hovered-listing.js';
import { isRechargeable } from '../catalog/rechargeable.js';
import { TRUNCATION } from '../catalog/name-matching.js';

// What a scanned row means for the watchlist (the kinds are described at WatchMatch in
// shared/types.d.ts). `item` is the row's item as the open shop visit settled it
// (shop-visit.ts); its itemId is null when nothing knows. Prices compare per unit, like the target.
export function watchMatch(
  row: WatchMatchInput['row'],
  item: ItemRef,
  watchlist: WatchedItem[],
): WatchMatch {
  if (row.soldOut) return { kind: 'none' };

  // Known item: the item decides, even when the name was cut off.
  if (item.itemId !== null) {
    const watch = watchlist.find((w) => w.itemId === item.itemId);
    if (!watch) return { kind: 'none' };
    // A throwing star stack is one item: its price is the stack's.
    const bundle = isRechargeable(item.itemId) ? 1 : (row.bundle ?? 1);
    const unitPrice = row.price === null ? null : row.price / bundle;
    if (watch.targetPrice !== null && unitPrice !== null && unitPrice <= watch.targetPrice) {
      return { kind: 'below', watch, unitPrice };
    }
    return { kind: 'seen', watch, unitPrice };
  }

  // No item, and the name is cut off: which watched items could it be the start of?
  // Only cut-off names: a whole name without an item is a misread, and fitting it to the
  // nearest watched name would be a guess.
  if (row.truncated || TRUNCATION.test(row.name)) {
    const watches = watchlist.filter((w) => nameFitsTitle(row, w.name));
    if (watches.length > 0) return { kind: 'maybe', watches };
  }
  return { kind: 'none' };
}
