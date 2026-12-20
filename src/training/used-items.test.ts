import { describe, expect, it } from 'vitest';
import type { QuickSlot } from '../../shared/types';
import { addUsed, createUsedLog, itemInSlot } from './used-items';

const meat = (count: number | null): QuickSlot => ({
  count,
  items: [{ id: 2010003, name: 'Meat' }],
});
const lemon = (count: number): QuickSlot => ({
  count,
  items: [
    { id: 2010008, name: 'Lemon' },
    { id: 2010005, name: 'Lemon' },
  ],
});

// Each look's numbers of Meat, `every` ms apart: how many were used in all.
function usedOver(counts: (number | null)[], every = 200): number {
  const log = createUsedLog();
  return counts
    .flatMap((count, i) => log.look([meat(count)], i * every))
    .reduce((sum, { count }) => sum + count, 0);
}

describe('createUsedLog', () => {
  it('counts what a number goes down by, not what was there at the start', () => {
    expect(usedOver([136, 136, 135, 135, 133])).toBe(3);
    expect(usedOver([1, 0])).toBe(1);
  });

  it("doesn't take off what you pick up or buy", () => {
    expect(usedOver([20, 19, 21, 121, 120])).toBe(2);
  });

  it('leaves out a drop too big to be used: sold, or a digit hidden', () => {
    expect(usedOver([148, 48])).toBe(0);
    expect(usedOver([148, 14, 148, 147])).toBe(1);
  });

  it('allows for more when more time passed', () => {
    expect(usedOver([148, 144])).toBe(0);
    expect(usedOver([148, 144], 1000)).toBe(4);
  });

  it('goes on after a number was hidden for a moment, and starts afresh after longer', () => {
    expect(usedOver([148, null, null, 147])).toBe(1);
    expect(usedOver([148, 147], 6000)).toBe(0);
  });

  it('counts an item in two slots once', () => {
    const log = createUsedLog();
    log.look([meat(10), meat(10), lemon(5)], 0);
    expect(log.look([meat(9), meat(9), lemon(5)], 200)).toEqual([
      { itemId: 2010003, name: 'Meat', count: 1 },
    ]);
  });

  it('follows an item you move to another slot', () => {
    const log = createUsedLog();
    log.look([meat(10), lemon(5)], 0);
    expect(log.look([lemon(5), meat(10)], 200)).toEqual([]);
    expect(log.look([lemon(4), meat(10)], 400)).toEqual([
      { itemId: 2010005, name: 'Lemon', count: 1 },
    ]);
  });
});

describe('itemInSlot', () => {
  const slotWith = (...names: string[]): QuickSlot => ({
    count: 1,
    items: names.map((name, id) => ({ id, name })),
  });

  it('names every item an icon could be, up to three', () => {
    expect(itemInSlot(slotWith("Roger's Apple", 'Apple'))).toEqual({
      itemId: null,
      name: "Apple or Roger's Apple",
    });
    expect(itemInSlot(slotWith('a', 'b', 'c', 'd'))).toBeNull();
    expect(itemInSlot(slotWith())).toBeNull();
  });
});

describe('addUsed', () => {
  it('keeps one line an item', () => {
    const one = { itemId: 1, name: 'Meat', count: 1 };
    const two = { itemId: 2, name: 'Lemon', count: 2 };
    expect(addUsed([one], [one, two])).toEqual([{ ...one, count: 2 }, two]);
  });
});
