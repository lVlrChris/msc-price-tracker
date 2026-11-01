import type { ItemRef, WatchedItem, WatchMatch, WatchMatchInput } from '../shared/types.js';
import { nameFitsTitle } from './hovered-listing.js';
import { isItemRef } from './price-context.js';
import { TRUNCATION } from './name-matching.js';

// What a scanned row means for the watchlist (the kinds are described at WatchMatch in
// shared/types.d.ts). `item` is the row's item as the scan panel resolved it (tooltip first, then the name's
// match); its itemId is null when neither knows. Prices compare per unit, like the target.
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

// Is `value` a list of rows to match, as the scan panel sends it? Checked before use.
export function isWatchMatchInputList(value: unknown, maxRows = 50): value is WatchMatchInput[] {
  const whole = (v: unknown, min: number) => Number.isInteger(v) && (v as number) >= min;
  return (
    Array.isArray(value) &&
    value.length <= maxRows &&
    value.every((entry) => {
      if (typeof entry !== 'object' || entry === null) return false;
      const { row, item } = entry as Record<string, unknown>;
      if (typeof row !== 'object' || row === null || !isItemRef(item)) return false;
      const { name, truncated, soldOut, bundle, price } = row as Record<string, unknown>;
      return (
        typeof name === 'string' &&
        name.length <= 200 &&
        typeof truncated === 'boolean' &&
        typeof soldOut === 'boolean' &&
        (bundle === null || whole(bundle, 1)) &&
        (price === null || whole(price, 0))
      );
    })
  );
}
