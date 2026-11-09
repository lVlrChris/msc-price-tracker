import type { SlotMatch } from './icon-matching.js';
import { nameInTitle } from './tooltip-name.js';

// What a slot is known to hold, and how a new reading changes that. Pure, so it's unit-tested.

export type StoredSlot = {
  // `item` is settled. `shared`: one of `sharedIds`, which have the same icon. `unknown`: nothing
  // fits, and it's only stored for a slot nothing better is known about.
  state: 'item' | 'shared' | 'unknown';
  itemId: number | null;
  sharedIds: number[];
  quantity: number | null;
  pixelsKey: string;
};

export type SlotReading = { match: SlotMatch; quantity: number | null; pixelsKey: string };

function fromMatch(match: SlotMatch, quantity: number | null, pixelsKey: string): StoredSlot {
  if (match.kind === 'item') {
    return { state: 'item', itemId: match.item.id, sharedIds: [], quantity, pixelsKey };
  }
  if (match.kind === 'shared') {
    const sharedIds = match.items.map((item) => item.id);
    return { state: 'shared', itemId: null, sharedIds, quantity, pixelsKey };
  }
  return { state: 'unknown', itemId: null, sharedIds: [], quantity, pixelsKey };
}

// What the slot holds after this reading, or null for empty. Only a slot really seen empty clears
// what it held. Unknown means something is in the way (a cursor, a selected slot, a tooltip), so
// the old reading stays. Identical pixels change nothing. A new unknown only counts once it has
// looked the same twice (`seenBefore`): the cursor moves on, an item without an icon doesn't.
// A name from a tooltip stays while the slot's icon still fits it. The cursor that showed the
// tooltip changes the pixels as it leaves, so dropping the name then would undo it straight away.
export function nextSlot(
  previous: StoredSlot | null,
  reading: SlotReading,
  seenBefore: boolean,
): StoredSlot | null {
  const { match, quantity, pixelsKey } = reading;
  if (match.kind === 'empty') return null;
  if (previous && match.kind === 'unknown') return previous;
  if (match.kind === 'unknown' && !seenBefore) return null;
  if (previous?.pixelsKey === pixelsKey) return previous;

  const next = fromMatch(match, quantity, pixelsKey);
  if (
    previous?.state === 'item' &&
    previous.itemId !== null &&
    next.sharedIds.includes(previous.itemId)
  ) {
    return { ...previous, quantity: quantity ?? previous.quantity, pixelsKey };
  }
  if (match.kind === 'unknown' || quantity !== null) return next;
  // Every item shows a number, so without one something is in the way: the cursor over an empty
  // slot matches an item with a nearly blank icon. So it can't bring in a new item. The same item
  // keeps the number it had.
  const sameItem = previous?.state === 'item' && previous.itemId === next.itemId;
  return sameItem ? { ...next, quantity: previous.quantity } : previous;
}

// A shared-icon slot a tooltip might belong to, and the names sharing its icon.
export type HoverCandidate = { slot: number; names: Map<string, number> };

// Which slot the title settles, and to which item. Exactly one candidate slot must fit, like a
// hovered shop row: two slots of the same kind side by side is no answer.
export function settleHover(
  title: string,
  candidates: HoverCandidate[],
): { slot: number; itemId: number } | null {
  const fits = candidates.flatMap(({ slot, names }) => {
    const name = nameInTitle(title, [...names.keys()]);
    return name === null ? [] : [{ slot, itemId: names.get(name)! }];
  });
  return fits.length === 1 ? fits[0] : null;
}
