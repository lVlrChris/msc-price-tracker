import { describe, expect, it } from 'vitest';
import type { ShopFact } from '../game/screen-watcher';
import { createSellingJob } from './selling-job';

const MISS = { kind: 'no-match', title: 'Hat HP Scroll' } as const;

function job() {
  const log: string[] = [];
  const selling = createSellingJob({
    setSelling: () => {},
    setHover: () => {},
    addLog: (text) => log.push(text),
  });
  return { selling, log };
}

describe('hover', () => {
  it('is a miss worth a test frame outside your own shop too, without a log line', () => {
    const { selling, log } = job();
    expect(selling.hover(MISS)).toBe(true);
    expect(log).toEqual([]);
  });

  it('logs a miss once while your own shop is open', () => {
    const { selling, log } = job();
    selling.onShop({ sighting: { whose: 'mine' } } as ShopFact);
    expect(selling.hover(MISS)).toBe(true);
    expect(selling.hover(MISS)).toBe(true);
    expect(log).toHaveLength(2); // "Your shop: selling", then the miss
  });

  it('is no miss without a tooltip, or with one that was told', () => {
    const { selling } = job();
    expect(selling.hover({ kind: 'none' })).toBe(false);
    expect(selling.hover({ kind: 'item', itemId: 1, name: 'Lemon' })).toBe(false);
  });
});
