import { describe, expect, it } from 'vitest';
import { parsePriceLine, cleanSellerName } from './parsing.js';

describe('parsePriceLine', () => {
  it('reads bundle size and price', () => {
    expect(parsePriceLine('1 for 12,999 mesos')).toEqual({ bundle: 1, price: 12999 });
  });

  it('handles prices without thousands separators', () => {
    expect(parsePriceLine('1 for 69 mesos')).toEqual({ bundle: 1, price: 69 });
  });

  it('handles bundles and millions', () => {
    expect(parsePriceLine('100 for 10,000,000 mesos')).toEqual({ bundle: 100, price: 10_000_000 });
  });

  // Real OCR mistake from a test frame: "for" read as "tor" and "4" as "a".
  it('rejects text that only looks like a price line', () => {
    expect(parsePriceLine('1 tor 9a,999')).toBeNull();
  });

  it('rejects an empty line (an empty shop slot)', () => {
    expect(parsePriceLine('')).toBeNull();
  });
});

describe('cleanSellerName', () => {
  it('removes extra whitespace', () => {
    expect(cleanSellerName('  Alice  ')).toBe('Alice');
  });

  it('handles empty strings', () => {
    expect(cleanSellerName('')).toBe('');
  });

  it('cleans special characters', () => {
    expect(cleanSellerName(' pixie © ')).toBe('pixie');
  });

  it('does not remove valid characters', () => {
    expect(cleanSellerName('Alice123')).toBe('Alice123');
  });
});
