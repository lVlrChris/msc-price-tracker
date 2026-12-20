import type { Point, Region, RgbaImage } from '../../shared/types';

// Where the game's quick slots are: the block of keys above the status bar's right end. The game
// shows 2 or 3 rows of it, whatever you set, and more rows go on top, so rows count from the
// bottom. It keeps its place next to the "EXP." label, which the screen watcher finds anyway.

const COLUMNS = 4;
const MAX_ROWS = 4; // 3 seen; a row that isn't there is never taken for one
const PITCH = { x: 35, y: 34 };
// The bottom left slot's corner, from the label's.
const FROM_LABEL = { x: 217, y: -73 };

// The black line and the grey frame at a slot's left side, at two heights.
const BORDER = 23;
const FRAME = [121, 131, 150];
const BORDER_CHECKS = [18, 20];
const TOLERANCE = 12;
// Of a row's four slots: the cursor can be over one.
const SLOTS_SEEN = 3;

// The part of the window the quick slots can be in; null when it runs off the window.
export function quickSlotArea(
  label: Point,
  window: { width: number; height: number },
): Region | null {
  const area = {
    x: label.x + FROM_LABEL.x,
    y: label.y + FROM_LABEL.y - (MAX_ROWS - 1) * PITCH.y,
    width: COLUMNS * PITCH.x,
    height: MAX_ROWS * PITCH.y,
  };
  const inside =
    area.x >= 0 &&
    area.y >= 0 &&
    area.x + area.width <= window.width &&
    area.y + area.height <= window.height;
  return inside ? area : null;
}

function hasBorder({ width, data }: ImageData, left: number, top: number): boolean {
  return BORDER_CHECKS.every((down) => {
    const i = ((top + down) * width + left) * 4;
    return FRAME.every(
      (frame, c) =>
        Math.abs(data[i + c] - BORDER) <= TOLERANCE &&
        Math.abs(data[i + 4 + c] - frame) <= TOLERANCE,
    );
  });
}

function cut({ width, data }: ImageData, left: number, top: number): RgbaImage {
  const out = new Uint8Array(PITCH.x * PITCH.y * 4);
  for (let y = 0; y < PITCH.y; y++) {
    const start = ((top + y) * width + left) * 4;
    out.set(data.subarray(start, start + PITCH.x * 4), y * PITCH.x * 4);
  }
  return { width: PITCH.x, height: PITCH.y, data: out };
}

// Each slot's picture, from the bottom row up, left to right: a slot keeps its place in the list
// when the game shows more rows. None when the quick slots are hidden or something covers them.
// `area` is the window's quickSlotArea.
export function cutQuickSlots(area: ImageData): RgbaImage[] {
  const slots: RgbaImage[] = [];
  for (let row = 0; row < MAX_ROWS; row++) {
    const top = (MAX_ROWS - 1 - row) * PITCH.y;
    const lefts = Array.from({ length: COLUMNS }, (_, column) => column * PITCH.x);
    if (lefts.filter((left) => hasBorder(area, left, top)).length < SLOTS_SEEN) break;
    slots.push(...lefts.map((left) => cut(area, left, top)));
  }
  return slots;
}
