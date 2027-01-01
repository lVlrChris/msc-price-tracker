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

// In place of a slot's pixels when the items have moved: what it held is no longer sure.
export const MOVED = 'moved';

// What the slot holds after this reading, or null for empty. Only a slot really seen empty clears
// what it held. Unknown means something is in the way (a cursor, a selected slot, a tooltip), so
// the old reading stays. Identical pixels change nothing. A new unknown only counts once it has
// looked the same twice (`seenBefore`): the cursor moves on, an item without an icon doesn't.
// A name from a tooltip stays while the slot's icon still fits it. The cursor that showed the
// tooltip changes the pixels as it leaves, so dropping the name then would undo it straight away.
// Only once the items have moved (movedFrom) does the same icon no longer mean the same scroll.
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
    previous.pixelsKey !== MOVED &&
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

const idsIn = (slot: StoredSlot | null): number[] =>
  slot === null ? [] : slot.itemId !== null ? [slot.itemId] : slot.sharedIds;

const overlap = (a: number[], b: number[]) => a.some((id) => b.includes(id));

// `icon`: every item whose icon the slot showed in this read.
export type SlotChange = {
  slot: number;
  before: StoredSlot | null;
  after: StoredSlot | null;
  icon: number[];
};

// From which slot on the items have moved, going by one read of a tab, or null. When the game sorts
// a tab, or closes a gap in it, a scroll can land in a slot that showed the same icon, and the
// slot's name from a tooltip would now be another scroll's. Its own pixels can't tell, so the slots
// around it have to.
//
// Dragging changes two slots at most: they swap, or one empties and the other fills. So it's a
// move when three slots hold another item, or when one does and another emptied or filled.
// `changes`: every slot read, by slot number.
export function movedFrom(changes: SlotChange[]): number | null {
  let replaced = 0;
  let emptiedOrFilled = 0;
  let first: number | null = null; // its index in `changes`
  for (const [index, { before, after }] of changes.entries()) {
    const [was, is] = [idsIn(before), idsIn(after)];
    if (was.length > 0 && is.length > 0) {
      if (overlap(was, is)) continue;
      replaced++;
    } else if ((before === null) !== (after === null)) emptiedOrFilled++;
    else continue;
    first ??= index;
  }
  if (first === null || !(replaced >= 3 || (replaced >= 1 && emptiedOrFilled >= 1))) return null;
  // It can have started just before that: with three of one icon in a row, taking out the first
  // only shows at the end of the row. So the slots before it with that icon count too.
  const edge = [...idsIn(changes[first].before), ...idsIn(changes[first].after)];
  let from = first;
  while (
    from > 0 &&
    changes[from - 1].slot === changes[from].slot - 1 &&
    overlap(changes[from - 1].icon, edge)
  ) {
    from--;
  }
  return changes[from].slot;
}

// Slots that must hold what was stored, and their share of the slots read, to place a scrolled
// grid. Items move a little between scans, so not all of them can be asked for.
const MIN_AGREE = 5;
const MIN_AGREE_SHARE = 0.6;
// How many more must fit there than anywhere else: a tab full of the same arrows fits everywhere.
const AGREE_LEAD = 3;

// The slot at the grid's top-left, by finding what it shows among the tab's stored slots, or null
// when that's not clear. `icons`: for each position read, the items whose icon it showed.
export function findFirstSlot(
  icons: { position: number; ids: number[] }[],
  stored: Map<number, StoredSlot>,
  columns: number,
): number | null {
  const shown = icons.filter(({ ids }) => ids.length > 0);
  const last = Math.max(-1, ...stored.keys());
  const ranked: { first: number; agree: number }[] = [];
  for (let first = 0; first <= last; first += columns) {
    const agree = shown.filter(({ position, ids }) =>
      overlap(ids, idsIn(stored.get(first + position) ?? null)),
    ).length;
    ranked.push({ first, agree });
  }
  ranked.sort((a, b) => b.agree - a.agree);
  const [best, next] = ranked;
  if (!best || best.agree < Math.max(MIN_AGREE, shown.length * MIN_AGREE_SHARE)) return null;
  return best.agree - (next?.agree ?? 0) >= AGREE_LEAD ? best.first : null;
}

// The item under the cursor when the slots alone settle it, so the title needn't be read: the
// slots the cursor could be on that hold something all hold the same settled item. An empty slot
// shows no tooltip, so it can't be the hovered one. Null: the title has to decide. A slot whose
// icon is shared, or unknown (the hovered one might be selected), always leaves it to the title.
export function hoverBySlots(
  slots: { slot: number; stored: StoredSlot | undefined }[],
): { slot: number; itemId: number } | null {
  const filled = slots.filter(({ stored }) => stored !== undefined);
  const [first] = filled;
  if (!first || first.stored!.state !== 'item') return null;
  const itemId = first.stored!.itemId;
  const same = filled.every(({ stored }) => stored!.state === 'item' && stored!.itemId === itemId);
  return same && itemId !== null ? { slot: first.slot, itemId } : null;
}

// A slot a tooltip might belong to, and the names it could be: one for a settled item, those
// sharing its icon for a shared one, none for an unknown one.
export type HoverCandidate = { slot: number; names: Map<string, number> };

// Which slot the title settles, and to which item. The name is picked among all the candidates'
// names at once: slot by slot, "Hat HP Scroll: Greater" also came close enough to a Lesser one next
// to it. Then exactly one slot must be able to hold it, like a hovered shop row: two slots of the
// same kind side by side is no answer.
export function settleHover(
  title: string,
  candidates: HoverCandidate[],
): { slot: number; itemId: number } | null {
  const name = nameInTitle(
    title,
    candidates.flatMap(({ names }) => [...names.keys()]),
  );
  if (name === null) return null;
  const fits = candidates.flatMap(({ slot, names }) => {
    const itemId = names.get(name);
    return itemId === undefined ? [] : [{ slot, itemId }];
  });
  return fits.length === 1 ? fits[0] : null;
}

// Which item the title names among every slot of the tab, for when the slots under the cursor
// don't fit it: near the window's edge the game pushes a tooltip in, so where it is points at
// other slots. Only the item, never the slot: one further down a scrolled tab may hold the same
// item and not be read yet. A name two items share is no answer.
export function hoverInTab(title: string, slots: HoverCandidate[]): number | null {
  const ids = new Map<string, Set<number>>();
  for (const { names } of slots) {
    for (const [name, id] of names) {
      const same = ids.get(name) ?? new Set<number>();
      ids.set(name, same.add(id));
    }
  }
  const name = nameInTitle(title, [...ids.keys()]);
  const found = name === null ? [] : [...ids.get(name)!];
  return found.length === 1 ? found[0] : null;
}
