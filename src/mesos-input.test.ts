import { describe, expect, it } from 'vitest';
import { MAX_TARGET, parseMesos } from './mesos-input';

describe('parseMesos', () => {
  it.each([
    ['800', 800],
    ['1,500', 1500],
    ['1 500', 1500],
    ['10k', 10_000],
    ['10K', 10_000],
    ['1.5m', 1_500_000],
    ['1.1m', 1_100_000],
    ['2b', 2_000_000_000],
    ['  45k  ', 45_000],
    ['1.25 m', 1_250_000],
  ])('reads %j as %d', (text, mesos) => {
    expect(parseMesos(text)).toBe(mesos);
  });

  it.each([
    [''],
    ['abc'],
    ['k'],
    ['1.5'], // not a whole meso
    ['1.2345k'], // 1,234.5
    ['0'],
    ['-5'],
    ['1e6'],
    ['1.5mm'],
    ['5 mesos'],
  ])('rejects %j', (text) => {
    expect(parseMesos(text)).toBeNull();
  });

  it('accepts the largest storable price, and nothing above it', () => {
    expect(parseMesos(MAX_TARGET.toLocaleString('en-US'))).toBe(MAX_TARGET);
    expect(parseMesos(String(MAX_TARGET + 1))).toBeNull();
    expect(parseMesos('3b')).toBeNull();
  });
});
