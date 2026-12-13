import type { Point, Region } from '../../shared/types';
import type { OpenWindows } from './grid-watcher';
import type { Pixels } from './place-reading';
import type { Bar } from './scrollbar';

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
// tab, not a line: right after you click a tab, the cursor is on top of it. Storage's were
// measured on the look a game update gave it around 2026-11-20: wider tabs than before.
const TAB_AREAS: Record<WindowKind, { x: number; y: number; pitch: number }> = {
  inventory: { x: 20, y: 26, pitch: 32 },
  storage: { x: 234, y: 97, pitch: 45 },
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

// Each window's size, for telling when one lies over the other.
const SIZE: Record<WindowKind, { width: number; height: number }> = {
  inventory: { width: 207, height: 290 },
  storage: { width: 415, height: 360 },
};

// Slots, from the window's corner.
const GRIDS = {
  inventory: { x: 7, y: 50 },
  storageOwn: { x: 6, y: 126 },
  storageInventory: { x: 214, y: 125 },
};
const TOOLTIP_AREAS: Record<WindowKind, { y: number; height: number }> = {
  inventory: { y: 45, height: 212 },
  storage: { y: 120, height: 212 },
};
// Each grid's scrollbar, from the window's corner (src/vision/scrollbar.ts). Measured 2026-11-18.
export const BARS = {
  inventory: { x: 194, arrowTop: 49, handleTop: 62, travel: 151 },
  storageOwn: { x: 194, arrowTop: 127, handleTop: 138, travel: 152 },
  storageInventory: { x: 401, arrowTop: 126, handleTop: 137, travel: 152 },
} satisfies Record<keyof typeof GRIDS, Bar>;
const SLOT_SIZE = { pitchX: 36, pitchY: 34, width: 33, height: 31, columns: 5, count: 30 };

// A grid to read, in frame pixels. `slots` are the ones clear of the other window, by their
// position on screen; scrolled, the first one isn't slot 0 (src/vision/grid-reader.ts).
export type Grid = {
  id: string;
  kind: WindowKind;
  owner: 'character' | 'storage';
  tab: string;
  at: Point;
  storageNumbers: boolean;
  slots: number[];
  tooltipArea: Region;
  windowAt: Point; // the window's corner, which `bar` is measured from
  bar: Bar;
};

const overlaps = (a: Region, b: Region) =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

// Slots touching the other window can show that window's items, whichever is on top. Working out
// which one is on top isn't worth it: moving a window away makes every slot readable again.
function slotsClearOf(at: Point, other: Region | null): number[] {
  const slots: number[] = [];
  for (let slot = 0; slot < SLOT_SIZE.count; slot++) {
    const area = {
      x: at.x + (slot % SLOT_SIZE.columns) * SLOT_SIZE.pitchX - 1,
      y: at.y + Math.floor(slot / SLOT_SIZE.columns) * SLOT_SIZE.pitchY,
      width: SLOT_SIZE.width,
      height: SLOT_SIZE.height,
    };
    if (!other || !overlaps(area, other)) slots.push(slot);
  }
  return slots;
}

// With storage open, your half tints the slots of items you can't store (quest items, ones that
// run out) pink, icon and all, so they match no icon. Those are left to the inventory window,
// which shows them plain. Told by the slot's top row and right column, which an icon seldom
// covers; the top-left corner is where a time-limited item's clock sits.
const CANT_STORE_TINT = [240, 152, 145];
const TINT_TOLERANCE = 12;
const TINTED_SHARE = 0.6;
const SLOT_INSIDE = 30; // the last pixel inside a slot, from its corner, either way
const CLOCK_CORNER = 13;

function tinted({ width, height, data }: Pixels, corner: Point): boolean {
  const edge: Point[] = [];
  for (let x = CLOCK_CORNER; x <= SLOT_INSIDE; x++) edge.push({ x, y: 0 });
  for (let y = 1; y <= SLOT_INSIDE; y++) edge.push({ x: SLOT_INSIDE, y });
  let pink = 0;
  for (const { x, y } of edge) {
    const px = corner.x + x;
    const py = corner.y + y;
    if (px < 0 || py < 0 || px >= width || py >= height) continue;
    const i = (py * width + px) * 4;
    if (CANT_STORE_TINT.every((value, c) => Math.abs(data[i + c] - value) <= TINT_TOLERANCE)) {
      pink++;
    }
  }
  return pink >= edge.length * TINTED_SHARE;
}

// The grid's slots worth reading in this frame: all of them, less your tinted ones in storage.
export function slotsToRead(frame: Pixels, grid: Grid): number[] {
  if (grid.kind !== 'storage' || grid.owner !== 'character') return grid.slots;
  return grid.slots.filter(
    (slot) =>
      !tinted(frame, {
        x: grid.at.x + (slot % SLOT_SIZE.columns) * SLOT_SIZE.pitchX,
        y: grid.at.y + Math.floor(slot / SLOT_SIZE.columns) * SLOT_SIZE.pitchY,
      }),
  );
}

function windowRegion(kind: WindowKind, windows: OpenWindows): Region | null {
  const open = windows[kind];
  return open && { ...open.at, ...SIZE[kind] };
}

const tooltipArea = (kind: WindowKind, at: Point): Region => ({
  x: at.x,
  y: at.y + TOOLTIP_AREAS[kind].y,
  width: SIZE[kind].width,
  height: TOOLTIP_AREAS[kind].height,
});

// Every grid that can be read in this frame: open, found in it, with a tab we scan. A window
// missed in it still keeps the other's slots it lay over from being read.
export function gridsToRead(windows: OpenWindows): Grid[] {
  const grids: Grid[] = [];
  const { inventory, storage } = windows;
  if (inventory?.tab && !inventory.missed) {
    const at = { x: inventory.at.x + GRIDS.inventory.x, y: inventory.at.y + GRIDS.inventory.y };
    grids.push({
      id: `inventory ${inventory.tab}`,
      kind: 'inventory',
      owner: 'character',
      tab: inventory.tab,
      at,
      storageNumbers: false,
      slots: slotsClearOf(at, windowRegion('storage', windows)),
      tooltipArea: tooltipArea('inventory', inventory.at),
      windowAt: inventory.at,
      bar: BARS.inventory,
    });
  }
  if (storage && !storage.missed) {
    const covering = windowRegion('inventory', windows);
    const area = tooltipArea('storage', storage.at);
    const own = { x: storage.at.x + GRIDS.storageOwn.x, y: storage.at.y + GRIDS.storageOwn.y };
    grids.push({
      id: 'storage',
      kind: 'storage',
      owner: 'storage',
      tab: 'All',
      at: own,
      storageNumbers: true,
      slots: slotsClearOf(own, covering),
      tooltipArea: area,
      windowAt: storage.at,
      bar: BARS.storageOwn,
    });
    if (storage.tab) {
      const at = {
        x: storage.at.x + GRIDS.storageInventory.x,
        y: storage.at.y + GRIDS.storageInventory.y,
      };
      grids.push({
        id: `storage ${storage.tab}`,
        kind: 'storage',
        owner: 'character',
        tab: storage.tab,
        at,
        storageNumbers: false,
        slots: slotsClearOf(at, covering),
        tooltipArea: area,
        windowAt: storage.at,
        bar: BARS.storageInventory,
      });
    }
  }
  return grids;
}
