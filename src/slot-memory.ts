// What the scan remembers about each slot of the open shop, so a row hidden by a tooltip can
// stay on the panel. Pure: unit-tested. The main process keeps the same kind of memory for
// its own job (rememberRows in electron/hovered-listing.ts); keep their scroll rule the same.
import type { ShopReading, ShopRow } from '../shared/types';

export type SlotMemory = { seller: string; rows: Map<number, ShopRow> };

function sameListing(a: ShopRow, b: ShopRow): boolean {
  return (
    a.name === b.name &&
    a.bundle === b.bundle &&
    (a.price ?? a.rawPrice) === (b.price ?? b.rawPrice) &&
    a.soldOut === b.soldOut
  );
}

// Adds a reading's rows to the memory. Another seller is another shop. A slot that now shows
// a different listing means you scrolled (or something sold), and then the other remembered
// slots can't be trusted either: start over from this reading.
export function rememberRows(memory: SlotMemory | null, reading: ShopReading): SlotMemory {
  const remembered = memory?.seller === reading.seller ? memory.rows : new Map<number, ShopRow>();
  const moved = reading.rows.some((row) => {
    const before = remembered.get(row.slot);
    return before !== undefined && !sameListing(before, row);
  });
  const rows = new Map(moved ? [] : remembered);
  for (const row of reading.rows) rows.set(row.slot, row);
  return { seller: reading.seller, rows };
}

// The remembered rows in this reading's covered slots. A covered slot with no row here has
// nothing known about it, so the panel can only say it's covered.
export function coveredRows(reading: ShopReading, memory: SlotMemory): ShopRow[] {
  return reading.coveredSlots.flatMap((slot) => memory.rows.get(slot) ?? []);
}
