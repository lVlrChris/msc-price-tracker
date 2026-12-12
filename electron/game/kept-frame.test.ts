import { describe, expect, it } from 'vitest';
import type { KeptFrame } from '../../shared/types.js';
import { isKeptFrame } from './kept-frame.js';

describe('isKeptFrame', () => {
  const frame: KeptFrame = {
    sessionId: 12,
    capturedAt: new Date('2026-11-10T15:00:00Z'),
    moments: ['channel-list', 'map'],
    readings: {
      shop: null,
      place: { map: null, channel: 18 },
      minimap: null,
      channelList: { yours: 18, selected: 19, at: { x: 300, y: 72 } },
      windows: { inventory: null, storage: null },
      grids: [],
      slotTooltip: null,
    },
  };

  it('accepts a frame as the scan panel sends it', () => {
    expect(isKeptFrame(frame)).toBe(true);
  });

  it('rejects a moment it doesn’t know, which could reach a file name', () => {
    expect(isKeptFrame({ ...frame, moments: ['../../evil'] })).toBe(false);
    expect(isKeptFrame({ ...frame, moments: [] })).toBe(false);
  });

  it('rejects a field missing or of the wrong kind', () => {
    expect(isKeptFrame({ ...frame, sessionId: 0 })).toBe(false);
    expect(isKeptFrame({ ...frame, capturedAt: '2026-11-10' })).toBe(false);
    expect(isKeptFrame({ ...frame, readings: null })).toBe(false);
    expect(isKeptFrame(null)).toBe(false);
  });

  it('rejects readings too large to be what the scan read', () => {
    expect(isKeptFrame({ ...frame, readings: { slotTooltip: 'x'.repeat(300_000) } })).toBe(false);
  });
});
