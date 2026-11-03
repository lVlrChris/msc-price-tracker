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
  const scene = {
    sourceId: 'window:4721136:1',
    captureWidth: 544,
    captureHeight: 480,
    marks: [{ kind: 'cheap' as const, rect: { x: 100, y: 200, width: 30, height: 40 } }],
  };

  it('keeps capture pixels at 100% scaling', () => {
    expect(placeMarks(scene, place, 1)).toEqual([
      { kind: 'cheap', rect: { x: 100, y: 200, width: 30, height: 40 } },
    ]);
  });

  it('scales to DIPs at 125% scaling', () => {
    expect(placeMarks(scene, place, 0.8)[0].rect).toEqual({ x: 80, y: 160, width: 24, height: 32 });
  });
});

describe('isOverlayScene', () => {
  const good = {
    sourceId: 'window:4721136:1',
    captureWidth: 544,
    captureHeight: 480,
    marks: [{ kind: 'unsure', rect: { x: 1, y: 2, width: 3, height: 4 } }],
  };

  it('accepts a scene from the scan panel', () => {
    expect(isOverlayScene(good)).toBe(true);
  });

  it('refuses a screen capture, an unknown mark or a broken box', () => {
    expect(isOverlayScene({ ...good, sourceId: 'screen:0:0' })).toBe(false);
    expect(
      isOverlayScene({ ...good, marks: [{ kind: 'covered', rect: good.marks[0].rect }] }),
    ).toBe(false);
    expect(isOverlayScene({ ...good, marks: [{ kind: 'cheap', rect: { x: 1, y: 2 } }] })).toBe(
      false,
    );
  });
});
