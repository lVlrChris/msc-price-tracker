import { describe, expect, it } from 'vitest';
import { targetPresets } from './target-presets';

describe('targetPresets', () => {
  it('offers every price that is known, in order', () => {
    expect(targetPresets({ lowest: 13_499, typical: 15_000, sold: 14_200 })).toEqual([
      { label: 'Cheapest now', price: 13_499 },
      { label: 'Typical asking', price: 15_000 },
      { label: 'Sold for', price: 14_200 },
      { label: '10% under cheapest', price: 12_149 },
    ]);
  });

  it('leaves out the prices it does not have', () => {
    expect(targetPresets({ lowest: 1_000, sold: null })).toEqual([
      { label: 'Cheapest now', price: 1_000 },
      { label: '10% under cheapest', price: 900 },
    ]);
  });

  it('offers only the medians when nothing is for sale', () => {
    expect(targetPresets({ lowest: null, typical: null, sold: 5_000 })).toEqual([
      { label: 'Sold for', price: 5_000 },
    ]);
  });

  it('offers what an NPC pays last, even with nothing for sale', () => {
    expect(targetPresets({ lowest: 1_000, npc: 400 }).at(-1)).toEqual({
      label: 'What an NPC pays',
      price: 400,
    });
    expect(targetPresets({ lowest: null, npc: 400 })).toEqual([
      { label: 'What an NPC pays', price: 400 },
    ]);
  });

  it('has no NPC button when an NPC pays nothing or the price is unknown', () => {
    expect(targetPresets({ lowest: null, npc: 0 })).toEqual([]);
    expect(targetPresets({ lowest: null, npc: null })).toEqual([]);
  });

  it('offers nothing for an item never seen', () => {
    expect(targetPresets({ lowest: null })).toEqual([]);
  });

  it('rounds a stack price each up for the cheapest and down for the deal', () => {
    // 100 for 500,001 is 5,000.01 each: a target of 5,000 would miss that listing.
    expect(targetPresets({ lowest: 5_000.01 })).toEqual([
      { label: 'Cheapest now', price: 5_001 },
      { label: '10% under cheapest', price: 4_500 },
    ]);
  });

  it('keeps targets at one meso or more', () => {
    // 1,000 arrows for 888 mesos: 0.89 each.
    expect(targetPresets({ lowest: 0.89, typical: 0.4 })).toEqual([
      { label: 'Cheapest now', price: 1 },
      { label: 'Typical asking', price: 1 },
    ]);
  });
});
