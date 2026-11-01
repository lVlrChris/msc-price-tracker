import type { ItemRef, ShopRow, WatchedItem } from '../shared/types.js';
import { nameFitsTitle } from './hovered-listing.js';
import { TRUNCATION } from './name-matching.js';

// What a scanned shop row means for the watchlist:
// - none: not a watched item (or sold, so there's nothing to buy)
// - maybe: a cut-off name with no item yet that fits one or more watched items; a hover
//   tooltip settles it
// - seen: a watched item, above its target or without one (unitPrice null when the
//   price couldn't be read)
// - below: a watched item at or below its target
export type WatchMatch =
  | { kind: 'none' }
  | { kind: 'maybe'; watches: WatchedItem[] }
  | { kind: 'seen'; watch: WatchedItem; unitPrice: number | null }
  | { kind: 'below'; watch: WatchedItem; unitPrice: number };

// `item` is the row's item as the scan panel resolved it (tooltip first, then the name's
// match); its itemId is null when neither knows. Prices compare per unit, like the target.
export function watchMatch(
  row: Pick<ShopRow, 'name' | 'truncated' | 'soldOut' | 'bundle' | 'price'>,
  item: ItemRef,
  watchlist: WatchedItem[],
): WatchMatch {
  if (row.soldOut) return { kind: 'none' };

  // Known item: the item decides, even when the name was cut off.
  if (item.itemId !== null) {
    const watch = watchlist.find((w) => w.itemId === item.itemId);
    if (!watch) return { kind: 'none' };
    const unitPrice = row.price === null ? null : row.price / (row.bundle ?? 1);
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
