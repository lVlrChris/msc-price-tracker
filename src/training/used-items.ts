import type { ItemCount, QuickSlot } from '../../shared/types';

// What you use up, from the number left in the quick slots: each time one goes down, that many were
// used, by you or by your pet. Pure, so it's unit-tested.

// How many can be used at once and a second, at most: potions, pets being fed, arrows. A bigger
// drop is something else: sold, put in storage, or the cursor hiding a digit (148 reads as 14).
const MOST_AT_ONCE = 3;
const MOST_PER_S = 2;
// An item not seen for this long starts afresh: meanwhile it can have been sold, as in a shop.
const FORGET_MS = 5000;
// Icons shared by more items than this (the scrolls) say nothing about which one it is.
const MOST_NAMES = 3;

export type UsedItem = ItemCount;

// The item in a slot. Several with the same name are one, under its lowest id, as in the loot.
// With different names it's "Apple or Roger's Apple", and no item.
export function itemInSlot({ items }: QuickSlot): Omit<ItemCount, 'count'> | null {
  const names = [...new Set(items.map(({ name }) => name))].sort();
  if (names.length === 0 || names.length > MOST_NAMES) return null;
  const itemId = names.length === 1 ? Math.min(...items.map(({ id }) => id)) : null;
  return { itemId, name: names.join(' or ') };
}

export type UsedLog = {
  // What was used since the last look.
  look: (slots: QuickSlot[], at: number) => UsedItem[];
};

export function createUsedLog(): UsedLog {
  const known = new Map<string, { count: number; at: number }>();

  return {
    look(slots, at) {
      const used: UsedItem[] = [];
      const seen = new Set<string>(); // the same item can be in two slots
      for (const slot of slots) {
        const item = itemInSlot(slot);
        if (!item || slot.count === null || seen.has(item.name)) continue;
        seen.add(item.name);
        const before = known.get(item.name);
        known.set(item.name, { count: slot.count, at });
        if (!before || at - before.at > FORGET_MS) continue;
        const gone = before.count - slot.count;
        const most = MOST_AT_ONCE + (MOST_PER_S * (at - before.at)) / 1000;
        if (gone > 0 && gone <= most) used.push({ ...item, count: gone });
      }
      return used;
    },
  };
}

// Adds what was just used to a session's list.
export function addUsed(used: UsedItem[], more: UsedItem[]): UsedItem[] {
  return more.reduce(
    (all, { itemId, name, count }) =>
      all.some((item) => item.name === name)
        ? all.map((item) => (item.name === name ? { ...item, count: item.count + count } : item))
        : [...all, { itemId, name, count }],
    used,
  );
}
