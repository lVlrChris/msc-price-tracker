import { describe, expect, it } from 'vitest';
import { newYearSeason, nextTick } from './new-year';

describe('newYearSeason', () => {
  it.each([
    ['before it starts', new Date(2026, 11, 26, 23, 59), null],
    ['its first day', new Date(2026, 11, 27), { year: 2027, arrived: false }],
    ['the last second', new Date(2026, 11, 31, 23, 59, 59), { year: 2027, arrived: false }],
    ['midnight', new Date(2027, 0, 1), { year: 2027, arrived: true }],
    ['its last day', new Date(2027, 0, 3, 23, 59), { year: 2027, arrived: true }],
    ['after it ends', new Date(2027, 0, 4), null],
    ['summer', new Date(2027, 6, 1), null],
  ])('%s', (_, now, season) => {
    expect(newYearSeason(now)).toEqual(season);
  });
});

describe('nextTick', () => {
  it('waits for the next minute, so midnight is noticed on time', () => {
    expect(nextTick(new Date(2026, 11, 31, 23, 59, 45))).toBe(15_000);
    expect(nextTick(new Date(2027, 0, 1))).toBe(60_000);
  });
});
