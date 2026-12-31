import type { Point, Region } from '../../shared/types';
import type { WindowKind } from './inventory-window';
import type { Pixels } from './place-reading';

// The tooltip you get by hovering a slot in the inventory or storage, found in the pixels. It
// names what's in the slot, which is the only way to tell scrolls apart: they share their icon.
//
// The box is see-through, so what's under it shows: the bright strip between storage's two grids
// breaks up its fill, and over the game world it isn't even blue. So only its top and left are
// looked for, and the title's end comes from the white letters instead of from the box's edge.

// A run of fill this long on one line is a tooltip. Gaps are what shows through.
const MIN_RUN = 80;
const MAX_GAP = 16;
// Below the cursor, which covers the box's top-left corner.
const EDGE_LINE = 26;
// Slots outside the box are bright, the box darkens everything under it.
const BRIGHT = 150;
const OUTSIDE_RUN = 8;
const MAX_WALK = 240;

// The title, from the box's top-left corner. White letters on the dark fill.
const TITLE_TOP = 7;
const TITLE_HEIGHT = 16;
const TITLE_LEFT = 4;
const TITLE_MIN = 150;
// Letters and the spaces between words are closer together than this.
const TITLE_END_GAP = 20;

// A grid has 5 columns and 6 rows, 36 and 34 px apart.
const COLUMNS = 5;
const ROWS = 6;
const PITCH_X = 36;
const PITCH_Y = 34;

// How far the box's corner can be from the top-left of the hovered slot, depending on where in
// the slot the cursor is, with a few px to spare. Measured on stream frames. The box opens further
// below the cursor in the inventory than in storage.
const REACH_X = { min: -10, max: 36 };
const REACH_Y: Record<WindowKind, { min: number; max: number }> = {
  inventory: { min: 20, max: 48 },
  storage: { min: 12, max: 32 },
};

export type SlotTooltip = { x: number; y: number; title: Region };

function isFill({ width, data }: Pixels, x: number, y: number): boolean {
  const i = (y * width + x) * 4;
  const [red, green, blue] = [data[i], data[i + 1], data[i + 2]];
  return blue - red >= 35 && blue - green >= 35 && red <= 120;
}

function isBright({ width, data }: Pixels, x: number, y: number): boolean {
  const i = (y * width + x) * 4;
  return Math.min(data[i], data[i + 1], data[i + 2]) > BRIGHT;
}

// Where a long run of fill starts on this line, or null.
function runStart(frame: Pixels, y: number, from: number, to: number): number | null {
  let start = -1;
  let last = -Infinity;
  for (let x = from; x < to; x++) {
    if (!isFill(frame, x, y)) continue;
    if (start < 0 || x - last > MAX_GAP) start = x;
    last = x;
    if (last - start >= MIN_RUN) return start;
  }
  return null;
}

function leftEdge(frame: Pixels, start: number, y: number): number {
  let bright = 0;
  for (let x = start; x >= Math.max(0, start - MAX_WALK); x--) {
    bright = isBright(frame, x, y) ? bright + 1 : 0;
    if (bright >= OUTSIDE_RUN) return x + OUTSIDE_RUN;
  }
  return start;
}

function titleRegion(frame: Pixels, left: number, top: number): Region {
  const x = left + TITLE_LEFT;
  const y = top + TITLE_TOP;
  let end = x;
  for (let column = x; column < frame.width && column - end < TITLE_END_GAP; column++) {
    for (let row = y; row < Math.min(y + TITLE_HEIGHT, frame.height); row++) {
      const i = (row * frame.width + column) * 4;
      if (Math.min(frame.data[i], frame.data[i + 1]) > TITLE_MIN) {
        end = column;
        break;
      }
    }
  }
  return { x, y, width: end - x + 1, height: TITLE_HEIGHT };
}

// The tooltip over the window in `area`, or null. It can run past the window on the right.
export function findSlotTooltip(frame: Pixels, area: Region): SlotTooltip | null {
  const from = Math.max(0, area.x);
  const bottom = Math.min(area.y + area.height, frame.height - EDGE_LINE - 1);
  for (let y = Math.max(0, area.y); y < bottom; y++) {
    const start = runStart(frame, y, from, frame.width);
    if (start === null || start >= area.x + area.width) continue;
    const x = leftEdge(frame, start, y + EDGE_LINE);
    return { x, y, title: titleRegion(frame, x, y) };
  }
  return null;
}

// The slots of the grid starting at `grid` that the cursor could be on: usually one or two. The
// position can't settle it, so the title has to.
export function hoveredSlots(
  tooltip: SlotTooltip,
  kind: WindowKind,
  grid: Point,
): { row: number; col: number }[] {
  const slots: { row: number; col: number }[] = [];
  for (let row = 0; row < ROWS; row++) {
    for (let col = 0; col < COLUMNS; col++) {
      const right = tooltip.x - (grid.x + col * PITCH_X);
      const below = tooltip.y - (grid.y + row * PITCH_Y);
      const across = right >= REACH_X.min && right <= REACH_X.max;
      if (across && below >= REACH_Y[kind].min && below <= REACH_Y[kind].max) {
        slots.push({ row, col });
      }
    }
  }
  return slots;
}

// The cursor's point can be a few px off (src/vision/game-cursor.ts), so near a slot's edge the
// one beside it counts too, and the title picks.
const SLOT = { width: 33, height: 31 };
const TIP_MARGIN = 3;

// The slots of the grid starting at `grid` that the cursor's point is on: nearly always one. Surer
// than the tooltip's position, which the game changes near the window's edge.
export function slotsAt(tip: Point, grid: Point): { row: number; col: number }[] {
  const near = (count: number, pitch: number, size: number, at: number) =>
    Array.from({ length: count }, (_, index) => index).filter((index) => {
      const into = at - index * pitch;
      return into >= -TIP_MARGIN && into < size + TIP_MARGIN;
    });
  const cols = near(COLUMNS, PITCH_X, SLOT.width, tip.x - grid.x);
  return near(ROWS, PITCH_Y, SLOT.height, tip.y - grid.y).flatMap((row) =>
    cols.map((col) => ({ row, col })),
  );
}
