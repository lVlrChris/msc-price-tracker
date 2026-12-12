// Which listing a tooltip belongs to. Pure: no database, so it's unit-tested.
//
// The hovered row is hidden in the frame that shows its tooltip (the cursor and the
// box cover it), so its name and price come from an earlier frame: the open shop visit
// (shop-visit.ts) remembers the last reading of each slot while the shop stays open.
import type { ShopReading, ShopRow } from '../../shared/types.js';
import { listingKey } from './listings.js';
import { CHARS_PER_EDIT, editDistance, normalize, TRUNCATION } from '../catalog/name-matching.js';
import { withoutEnhancement } from '../reading/parsing.js';

export type ShopTooltip = NonNullable<ShopReading['tooltip']>;

// Adds a frame's rows to what's remembered about each slot. A slot that now shows a
// different listing means you scrolled (or something sold), and then the other
// remembered slots can't be trusted either: start over from this frame.
export function rememberRows(
  remembered: Map<number, ShopRow>,
  rows: ShopRow[],
): Map<number, ShopRow> {
  const moved = rows.some((row) => {
    const before = remembered.get(row.slot);
    return before !== undefined && listingKey(before) !== listingKey(row);
  });
  const next = new Map(moved ? [] : remembered);
  for (const row of rows) next.set(row.slot, row);
  return next;
}

// Whether a row's name can be the tooltip's full name. A truncated name must be the
// start of it. Either reading can have a letter wrong, so allow 1 edit per 7 characters
// (at least 1), like fuzzy name matching does. The row doesn't show an enhancement level.
export function nameFitsTitle(row: Pick<ShopRow, 'name' | 'truncated'>, title: string): boolean {
  const name = normalize(row.name);
  const full = normalize(withoutEnhancement(title));
  const truncated = row.truncated || TRUNCATION.test(name);
  const visible = truncated ? name.replace(TRUNCATION, '').trimEnd() : name;
  const compared = truncated ? full.slice(0, visible.length) : full;
  const allowed = Math.max(1, Math.floor(visible.length / CHARS_PER_EDIT));
  return visible.length > 0 && editDistance(visible, compared, allowed) <= allowed;
}

// The remembered row in one of the tooltip's slots whose name fits its title. Exactly
// one must fit: none or several (two listings of the same item next to each other) is
// no answer, because a wrong item is worse than none.
export function hoveredListing(tooltip: ShopTooltip, rows: Map<number, ShopRow>): ShopRow | null {
  const fits = tooltip.slots
    .map((slot) => rows.get(slot))
    .filter((row) => row !== undefined && nameFitsTitle(row, tooltip.title));
  return fits.length === 1 ? fits[0]! : null;
}
