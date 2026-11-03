import { describe, expect, it } from 'vitest';
import { handleFromSourceId, parsePlace } from './window-locator.js';

describe('handleFromSourceId', () => {
  it('takes the window handle from a capture source id', () => {
    expect(handleFromSourceId('window:4721136:1')).toBe('4721136');
    expect(handleFromSourceId('window:723434:0')).toBe('723434');
  });

  it('refuses screens and anything else', () => {
    expect(handleFromSourceId('screen:0:0')).toBeNull();
    expect(handleFromSourceId('window:12; rm:1')).toBeNull();
    expect(handleFromSourceId('')).toBeNull();
  });
});

describe('parsePlace', () => {
  // A real answer for a stand-in window at (200, 150): client origin and size, frame edges.
  it('reads the client area, the frame, the window in front and minimised', () => {
    expect(parsePlace('208 181 544 481 207 150 753 663 4721136 0')).toEqual({
      client: { x: 208, y: 181, width: 544, height: 481 },
      frame: { x: 207, y: 150, width: 546, height: 513 },
      foreground: '4721136',
      minimized: false,
    });
  });

  it('reads negative positions, for a window on a monitor left of the main one', () => {
    expect(parsePlace('-1700 100 800 600 -1708 70 -892 708 0 1')).toMatchObject({
      client: { x: -1700, y: 100, width: 800, height: 600 },
      foreground: '0',
      minimized: true,
    });
  });

  it('refuses anything else', () => {
    expect(parsePlace('gone')).toBeNull();
    expect(parsePlace('208 181 544')).toBeNull();
    expect(parsePlace('208 181 544 481 207 150 753 663 1 x')).toBeNull();
  });
});
