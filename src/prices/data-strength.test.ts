import { describe, expect, it } from 'vitest';
import { dataStrength } from './data-strength';

const seen = new Date('2026-11-01T12:00:00Z');

describe('dataStrength', () => {
  it('is none for something never seen', () => {
    expect(dataStrength({ count: 0, sellers: 0, lastSeen: null })).toBe('none');
  });

  it('is stale when nothing is in the window but older data exists', () => {
    expect(dataStrength({ count: 0, sellers: 0, lastSeen: seen })).toBe('stale');
  });

  it('is low for a single listing', () => {
    expect(dataStrength({ count: 1, sellers: 1, lastSeen: seen })).toBe('low');
  });

  it('is low for many listings from one seller: one opinion, not ten', () => {
    expect(dataStrength({ count: 10, sellers: 1, lastSeen: seen })).toBe('low');
  });

  it('is low with enough sellers but too few listings', () => {
    expect(dataStrength({ count: 4, sellers: 3, lastSeen: seen })).toBe('low');
  });

  it('is enough from 3 sellers and 5 listings', () => {
    expect(dataStrength({ count: 5, sellers: 3, lastSeen: seen })).toBe('enough');
    expect(dataStrength({ count: 40, sellers: 12, lastSeen: seen })).toBe('enough');
  });
});
