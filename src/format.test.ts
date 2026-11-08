import { describe, expect, it } from 'vitest';
import {
  formatAgo,
  formatAgoShort,
  formatDay,
  formatMesos,
  formatMesosShort,
  formatPlace,
  MAX_MESOS,
  parseMesos,
  roundMesos,
} from './format';

describe('formatMesosShort', () => {
  it.each([
    [69, '69'],
    [4999, '4,999'],
    [12999, '13k'],
    [45555, '45.6k'],
    [199999, '200k'],
    [999999, '1m'], // rounds up to the next unit, not "1000k"
    [1450000, '1.45m'],
    [10000000, '10m'],
  ])('shows %i as %s', (mesos, expected) => {
    expect(formatMesosShort(mesos)).toBe(expected);
  });
});

describe('formatMesos', () => {
  it('shows exact prices with thousands separators', () => {
    expect(formatMesos(1450000)).toBe('1,450,000');
  });
});

describe('formatAgo', () => {
  const now = new Date('2026-10-31T12:00:00Z');
  const before = (minutes: number) => new Date(now.getTime() - minutes * 60_000);

  it.each([
    [0, 'just now'],
    [5, '5 min ago'],
    [59, '59 min ago'],
    [60, '1h ago'],
    [23 * 60 + 59, '23h ago'],
    [24 * 60, '1d ago'],
    [6 * 24 * 60, '6d ago'],
  ])('shows %i minutes ago as %s', (minutes, expected) => {
    expect(formatAgo(before(minutes), now)).toBe(expected);
  });

  it.each([
    [0, 'now'],
    [5, '5m'],
    [180, '3h'],
    [2 * 24 * 60, '2d'],
  ])('shortly, shows %i minutes ago as %s', (minutes, expected) => {
    expect(formatAgoShort(before(minutes), now)).toBe(expected);
  });
});

describe('formatDay', () => {
  it('shows the day and short month', () => {
    expect(formatDay(new Date(2026, 9, 22, 15, 30))).toBe('22 Oct');
  });
});

describe('parseMesos', () => {
  it.each([
    ['1300000', 1_300_000],
    ['1,300,000', 1_300_000],
    ['1.3m', 1_300_000],
    ['1.3M', 1_300_000],
    ['300k', 300_000],
    [' 2 b ', 2_000_000_000],
    ['45', 45],
    ['.5m', 500_000],
    ['1 500', 1500],
    ['10K', 10_000],
    ['1.1m', 1_100_000], // 1.1 × 1,000,000 is 1100000.0000000002 in floating point
    ['1.25 m', 1_250_000],
  ])('reads %s as %i', (text, expected) => {
    expect(parseMesos(text)).toBe(expected);
  });

  it.each(['', 'abc', '1.3x', '0', '-5', '1.2.3', 'k', '1e6', '1.5mm', '5 mesos'])(
    'rejects %j',
    (text) => {
      expect(parseMesos(text)).toBeNull();
    },
  );

  // Prices are stored whole: a fraction is refused rather than rounded to a price nobody typed.
  it.each(['1.5', '1.2345k'])('rejects %j, which is not a whole number of mesos', (text) => {
    expect(parseMesos(text)).toBeNull();
  });

  it('accepts the largest price a shop can ask, and nothing above it', () => {
    expect(parseMesos(MAX_MESOS.toLocaleString('en-US'))).toBe(MAX_MESOS);
    expect(parseMesos(String(MAX_MESOS + 1))).toBeNull();
    expect(parseMesos('8888888888')).toBe(8_888_888_888);
    expect(parseMesos('10b')).toBeNull();
  });
});

describe('roundMesos', () => {
  it.each([
    [1_450_000.4, 1_450_000],
    [10.5, 11],
    [0.888, 0.89], // 1,000 arrows for 888 mesos
    [0.45, 0.45],
    [5000.01, 5000],
  ])('rounds %f to %f', (mesos, expected) => {
    expect(roundMesos(mesos)).toBe(expected);
  });
});

describe('formatPlace', () => {
  it('gives the map and channel', () => {
    expect(formatPlace('Free Market <7>', 18)).toBe('Free Market <7> · Ch.\u00a018');
  });

  it('gives whichever half is known', () => {
    expect(formatPlace('Free Market <7>', null)).toBe('Free Market <7>');
    expect(formatPlace(null, 18)).toBe('Ch.\u00a018');
  });

  it('gives nothing when neither is known', () => {
    expect(formatPlace(null, null)).toBeNull();
  });
});
