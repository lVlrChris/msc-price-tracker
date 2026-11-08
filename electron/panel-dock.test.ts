import { describe, expect, it, vi } from 'vitest';

// panel-dock.ts imports Electron to move the panel; the pure functions tested here don't use it.
vi.mock('electron', () => ({ BrowserWindow: class {}, screen: {} }));

const { dockedFrame, edgesOf, sideOf, withEdges } = await import('./panel-dock.js');

// A 1920×1040 work area (taskbar below) and a 1366×768 game window near its left.
const area = { x: 0, y: 0, width: 1920, height: 1040 };
const game = { x: 20, y: 100, width: 1366, height: 768 };

describe('sideOf', () => {
  it('picks the side of the game the panel is on', () => {
    expect(sideOf({ x: 1500, y: 0, width: 500, height: 800 }, game)).toBe('right');
    expect(sideOf({ x: -400, y: 0, width: 500, height: 800 }, game)).toBe('left');
  });
});

describe('dockedFrame', () => {
  it('sits against the right edge, as tall as the game', () => {
    expect(dockedFrame(game, 500, 'right', area, 420)).toEqual({
      x: 1386,
      y: 100,
      width: 500,
      height: 768,
    });
  });

  it('goes to the other side when the chosen one has no room', () => {
    // 20px left of the game: no room for the panel there, plenty on the right.
    expect(dockedFrame(game, 500, 'left', area, 420).x).toBe(1386);
    const atRight = { ...game, x: 540 };
    expect(dockedFrame(atRight, 500, 'right', area, 420).x).toBe(40);
  });

  it('overlaps the edge of a game that fills the screen', () => {
    const maximised = { x: 0, y: 0, width: 1920, height: 1040 };
    expect(dockedFrame(maximised, 500, 'right', area, 420)).toEqual({
      x: 1420,
      y: 0,
      width: 500,
      height: 1040,
    });
  });

  it('keeps a minimum height, and stays on screen', () => {
    const small = { x: 20, y: 900, width: 800, height: 300 };
    expect(dockedFrame(small, 500, 'right', area, 420)).toEqual({
      x: 820,
      y: 620,
      width: 500,
      height: 420,
    });
  });
});

describe('edgesOf and withEdges', () => {
  // Windows 10: the bounds include an invisible 7px border left, right and below.
  const bounds = { x: 993, y: 100, width: 514, height: 807 };
  const frame = { x: 1000, y: 100, width: 500, height: 800 };

  it('measures the invisible border and puts it back', () => {
    const edges = edgesOf(bounds, frame);
    expect(edges).toEqual({ left: 7, top: 0, right: 7, bottom: 7 });
    expect(withEdges(frame, edges)).toEqual(bounds);
  });

  it('ignores a measurement taken mid-move', () => {
    const moved = { ...frame, x: 1300 };
    expect(edgesOf(bounds, moved)).toEqual({ left: 0, top: 0, right: 0, bottom: 0 });
  });
});
