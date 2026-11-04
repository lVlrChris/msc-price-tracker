import type { Point, Region } from '../shared/types';
import type { OpenWindows } from './grid-watcher';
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
const SLOT_SIZE = { pitchX: 36, pitchY: 34, width: 33, height: 31, columns: 5, count: 30 };

// A grid to read, in frame pixels. `slots` are the ones clear of the other window.
export type Grid = {
  id: string;
  kind: WindowKind;
  owner: 'character' | 'storage';
  tab: string;
  at: Point;
  storageNumbers: boolean;
  slots: number[];
  tooltipArea: Region;
  // Storage's own grid, when its scrollbar's handle isn't at the top in this frame.
  handleAway: boolean;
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

// Storage's scrollbar: the blue handle, in the column beside its own grid, while it's at the top.
const HANDLE = { x: 194, top: 138, bottom: 156, halfWidth: 2 };

// Only the first screen of storage is read: a slot's number means nothing once it has scrolled.
export function storageAtTop({ width, height, data }: Pixels, at: Point): boolean {
  let blue = 0;
  let count = 0;
  for (let y = at.y + HANDLE.top; y < at.y + HANDLE.bottom; y++) {
    for (let x = at.x + HANDLE.x - HANDLE.halfWidth; x <= at.x + HANDLE.x + HANDLE.halfWidth; x++) {
      if (x < 0 || y < 0 || x >= width || y >= height) continue;
      const i = (y * width + x) * 4;
      count++;
      if (data[i + 2] > data[i] + 25 && data[i + 2] > 120) blue++;
    }
  }
  return count > 0 && blue / count >= 0.5;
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

// Every grid that can be read in this frame: open, with a tab we scan.
export function gridsToRead(frame: Pixels, windows: OpenWindows): Grid[] {
  const grids: Grid[] = [];
  const { inventory, storage } = windows;
  if (inventory?.tab) {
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
      handleAway: false,
    });
  }
  if (storage) {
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
      handleAway: !storageAtTop(frame, storage.at),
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
        handleAway: false,
      });
    }
  }
  return grids;
}
