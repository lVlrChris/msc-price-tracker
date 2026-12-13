import { describe, expect, it } from 'vitest';
import { formatPercent, priceTrend } from './trend';

describe('priceTrend', () => {
  it('needs three days with listings', () => {
    expect(priceTrend([])).toBeNull();
    expect(priceTrend([100, null, null, 120])).toBeNull();
    expect(priceTrend([100, null, 110, 120])).not.toBeNull();
  });

  it('compares the first and last days with listings, skipping empty ones', () => {
    const trend = priceTrend([null, 100, null, 90, 125, null]);
    expect(trend?.percent).toBe(25);
    expect(trend?.direction).toBe('up');
  });

  it('calls a fall down', () => {
    expect(priceTrend([200, 190, 150])?.direction).toBe('down');
  });

  it('calls a tiny change flat', () => {
    expect(priceTrend([1000, 1500, 1004])?.direction).toBe('flat');
  });

  it('keeps the points for drawing', () => {
    const points = [100, null, 110, 120];
    expect(priceTrend(points)?.points).toEqual(points);
  });
});

describe('formatPercent', () => {
  it.each([
    [1.14, '+1.1%'],
    [-4.21, '-4.2%'],
    [25, '+25%'],
    [0.04, '0%'],
    [-0.04, '0%'],
  ])('%d reads %s', (percent, text) => {
    expect(formatPercent(percent)).toBe(text);
  });
});
