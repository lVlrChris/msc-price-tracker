import { describe, expect, it } from 'vitest';
import { isNewYear } from './new-year';

describe('isNewYear', () => {
  it.each([
    ['the day before', new Date(2026, 11, 26, 23, 59), false],
    ['the first day', new Date(2026, 11, 27), true],
    ['New Year itself', new Date(2027, 0, 1), true],
    ['the last day', new Date(2027, 0, 3, 23, 59), true],
    ['the day after', new Date(2027, 0, 4), false],
    ['summer', new Date(2027, 6, 1), false],
  ])('%s', (_, now, expected) => {
    expect(isNewYear(now)).toBe(expected);
  });
});
