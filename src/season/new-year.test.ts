import { describe, expect, it } from 'vitest';
import { newYearSeason, nextTick, signText } from './new-year';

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

describe('signText', () => {
  it.each([
    [new Date(2026, 11, 28, 12), '2027 in 4 days'],
    [new Date(2026, 11, 30, 23, 59), '2027 in 2 days'],
    [new Date(2026, 11, 31), '2027 in 24:00:00'],
    [new Date(2026, 11, 31, 20, 47, 15), '2027 in 03:12:45'],
    [new Date(2026, 11, 31, 23, 59, 59, 500), '2027 in 00:00:01'],
    [new Date(2027, 0, 1), 'Happy 2027!'],
  ])('at %s says %s', (now, text) => {
    expect(signText(newYearSeason(now)!, now)).toBe(text);
  });
});

describe('nextTick', () => {
  it('waits for the next second on the last day', () => {
    expect(nextTick(new Date(2026, 11, 31, 12, 0, 5, 250))).toBe(750);
  });

  it('waits for the next minute on other days', () => {
    expect(nextTick(new Date(2026, 11, 28, 12, 0, 45))).toBe(15_000);
  });
});
