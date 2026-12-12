import { describe, expect, it, vi } from 'vitest';

// overlay.ts imports Electron for its window; the pure functions tested here don't use it.
vi.mock('electron', () => ({ BrowserWindow: class {}, screen: {} }));

const { captureOffset, isOverlayScene, placeMarks } = await import('./overlay.js');

// A stand-in game window as the locator saw it: client 544×481 at (208, 181), frame
// 546×513 from (207, 150).
const place = {
  client: { x: 208, y: 181, width: 544, height: 481 },
  frame: { x: 207, y: 150, width: 546, height: 513 },
  foreground: '4721136',
  minimized: false,
};

describe('captureOffset', () => {
  it('is zero when the capture is the client area, even rounded to even sizes', () => {
    expect(captureOffset(place, 544, 480)).toEqual({ x: 0, y: 0 });
  });

  it("starts at the frame's corner when the capture includes the frame", () => {
    expect(captureOffset(place, 546, 513)).toEqual({ x: -1, y: -31 });
  });
});

describe('placeMarks', () => {
  // The layout origin of a shop at (150, 90) in the capture; slot 0's price line is at
  // origin + (-96, 116), 158 by 15 (electron/reading/shop-layout.ts).
  const scene = {
    sourceId: 'window:4721136:1',
    captureWidth: 544,
    captureHeight: 480,
    layoutOrigin: { x: 150, y: 90 },
    rows: [
      { slot: 0, marks: ['cheap' as const] },
      { slot: 2, marks: ['unsure' as const, 'watched' as const] },
      { slot: 3, marks: [] },
    ],
  };

  it("places each marked row's price line, at 100% scaling", () => {
    expect(placeMarks(scene, place, 1)).toEqual([
      { kinds: ['cheap'], rect: { x: 54, y: 206, width: 158, height: 15 } },
      { kinds: ['unsure', 'watched'], rect: { x: 54, y: 286, width: 158, height: 15 } },
    ]);
  });

  it('scales to DIPs at 125% scaling', () => {
    expect(placeMarks(scene, place, 0.8)[0].rect).toEqual({
      x: 43,
      y: 165,
      width: 126,
      height: 12,
    });
  });
});

describe('isOverlayScene', () => {
  const good = {
    sourceId: 'window:4721136:1',
    captureWidth: 544,
    captureHeight: 480,
    layoutOrigin: { x: 150, y: 90 },
    rows: [{ slot: 1, marks: ['unsure'] }],
  };

  it('accepts a scene from the scan panel', () => {
    expect(isOverlayScene(good)).toBe(true);
  });

  it('refuses a screen capture, an unknown mark, a slot off the shop or no origin', () => {
    expect(isOverlayScene({ ...good, sourceId: 'screen:0:0' })).toBe(false);
    expect(isOverlayScene({ ...good, rows: [{ slot: 1, marks: ['covered'] }] })).toBe(false);
    expect(isOverlayScene({ ...good, rows: [{ slot: 6, marks: ['cheap'] }] })).toBe(false);
    expect(isOverlayScene({ ...good, layoutOrigin: null })).toBe(false);
  });
});
