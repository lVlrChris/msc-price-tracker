import type { Point } from '../shared/types';
import type { Pixels } from './place-reading';

// Where things are inside the game's item inventory and storage windows. You can drag both, so
// positions are relative to the window's top-left corner. Measured on stream frames.

// The images that find each window, from its top-left corner.
const INVENTORY_TITLE: Point = { x: 6, y: 4 };
const STORAGE_BUTTON: Point = { x: 130, y: 50 };

export type WindowKind = 'inventory' | 'storage';

export function anchorOffset(kind: WindowKind): Point {
  return kind === 'inventory' ? INVENTORY_TITLE : STORAGE_BUTTON;
}

// Cash and Deco aren't scanned, so with one of those open no tab is reported.
export type Tab = 'Equip' | 'Use' | 'Set Up' | 'Etc';

const TABS: Tab[] = ['Equip', 'Use', 'Set Up', 'Etc'];

// Storage's own tabs are on its right half: that grid is your inventory. An area inside each
// tab, not a line: right after you click a tab, the cursor is on top of it.
const TAB_AREAS: Record<WindowKind, { x: number; y: number; pitch: number }> = {
  inventory: { x: 20, y: 26, pitch: 32 },
  storage: { x: 226, y: 100, pitch: 33 },
};
const TAB_HALF_WIDTH = 8;
const TAB_HEIGHT = 13;

// How much redder than green a tab is, on average over its area. An open tab is 60 to 90, or
// about 40 with the cursor on it. It stays pale, about 22, while you work in another of the
// game's windows. Closed tabs are at most 4.
const OPEN_TAB_PINK = 12;

function pinkness({ width, height, data }: Pixels, centre: number, top: number): number {
  let total = 0;
  let count = 0;
  for (let y = top; y < top + TAB_HEIGHT; y++) {
    for (let x = centre - TAB_HALF_WIDTH; x <= centre + TAB_HALF_WIDTH; x++) {
      if (x < 0 || y < 0 || x >= width || y >= height) continue;
      const i = (y * width + x) * 4;
      total += data[i] - data[i + 1];
      count++;
    }
  }
  return count === 0 ? 0 : total / count;
}

// The open tab of the window at `at`, or null: a tab that isn't scanned, or something covering
// them. Exactly one tab must be pink.
export function openTab(frame: Pixels, kind: WindowKind, at: Point): Tab | null {
  const area = TAB_AREAS[kind];
  const open = TABS.filter(
    (_, index) =>
      pinkness(frame, at.x + area.x + index * area.pitch, at.y + area.y) >= OPEN_TAB_PINK,
  );
  return open.length === 1 ? open[0] : null;
}
