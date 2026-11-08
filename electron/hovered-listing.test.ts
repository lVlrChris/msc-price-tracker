import { describe, expect, it } from 'vitest';
import type { ShopRow } from '../shared/types.js';
import { hoveredListing, isShopTooltip, nameFitsTitle, rememberRows } from './hovered-listing.js';

function row(slot: number, name: string, price = 50000): ShopRow {
  return {
    slot,
    name,
    truncated: name.endsWith('...'),
    soldOut: false,
    bundle: 1,
    price,
    rawPrice: `1 for ${price} mesos`,
    confidence: 90,
    priceConfidence: 90,
    iconIds: [],
    byIcon: null,
  };
}

const bySlot = (...rows: ShopRow[]) => new Map(rows.map((r) => [r.slot, r]));

describe('nameFitsTitle', () => {
  it('fits a truncated name to the full name it starts', () => {
    const title = 'Overall Armor DEX Scroll: Greater';
    expect(nameFitsTitle(row(0, 'Overall Armor DEX Scroll...'), title)).toBe(true);
    expect(nameFitsTitle(row(0, 'Overall Armor DEF Scroll...'), title)).toBe(true); // one letter off
    expect(nameFitsTitle(row(0, 'Gloves Accuracy Scroll: G...'), title)).toBe(false);
  });

  it('fits a full name only to the same name', () => {
    expect(nameFitsTitle(row(0, 'Jr. Necki Skin'), 'Jr. Hecki Skin')).toBe(true); // misread title
    expect(nameFitsTitle(row(0, 'Jr. Necki Skin'), 'Jr. Necki Skin Piece')).toBe(false);
    expect(nameFitsTitle(row(0, 'Metal Wand'), 'Return Scroll to Sleepywood')).toBe(false);
  });

  it("ignores an enhanced item's level, which only the title shows", () => {
    expect(nameFitsTitle(row(0, "Cat's Eye"), "Cat's Eye (+5)")).toBe(true);
  });
});

describe('hoveredListing', () => {
  const rows = bySlot(
    row(1, 'Overall Armor DEX Scroll...'),
    row(2, 'Gloves Accuracy Scroll: G...', 30000),
    row(5, 'Jr. Necki Skin', 10000000),
  );

  it('picks the candidate slot whose name fits', () => {
    const tooltip = { title: 'Gloves Accuracy Scroll: Greater', slots: [1, 2] };
    expect(hoveredListing(tooltip, rows)?.slot).toBe(2);
  });

  it('gives no answer when no remembered name fits', () => {
    expect(hoveredListing({ title: 'Metal Wand', slots: [1, 2] }, rows)).toBeNull();
    expect(hoveredListing({ title: 'Jr. Necki Skin', slots: [3, 4] }, rows)).toBeNull(); // not remembered
  });

  it('gives no answer when two candidates fit', () => {
    const twins = bySlot(
      row(1, 'Overall Armor DEX Scroll...', 50000),
      row(2, 'Overall Armor DEX Scroll...', 80000),
    );
    expect(
      hoveredListing({ title: 'Overall Armor DEX Scroll: Greater', slots: [1, 2] }, twins),
    ).toBeNull();
  });
});

describe('rememberRows', () => {
  it('keeps slots hidden in this frame from earlier frames', () => {
    let memory = rememberRows(null, 7, [row(0, 'A Scroll'), row(1, 'B Scroll')]);
    memory = rememberRows(memory, 7, [row(0, 'A Scroll')]); // slot 1 covered by a tooltip
    expect(memory.rows.get(1)?.name).toBe('B Scroll');
  });

  it('forgets everything after a scroll', () => {
    let memory = rememberRows(null, 7, [row(0, 'A Scroll'), row(1, 'B Scroll')]);
    memory = rememberRows(memory, 7, [row(0, 'B Scroll')]); // B moved up to slot 0
    expect([...memory.rows.keys()]).toEqual([0]);
  });

  it('starts empty in a new visit', () => {
    let memory = rememberRows(null, 7, [row(0, 'A Scroll'), row(1, 'B Scroll')]);
    memory = rememberRows(memory, 8, [row(0, 'A Scroll')]);
    expect([...memory.rows.keys()]).toEqual([0]);
  });
});

describe('isShopTooltip', () => {
  it('accepts a title with slots and nothing else', () => {
    expect(isShopTooltip({ title: 'Metal Wand', slots: [1, 2] })).toBe(true);
    expect(isShopTooltip({ title: 'Metal Wand', slots: [1.5] })).toBe(false);
    expect(isShopTooltip({ title: 3, slots: [] })).toBe(false);
    expect(isShopTooltip(null)).toBe(false);
  });
});
