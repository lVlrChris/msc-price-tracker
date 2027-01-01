import type { Point, Region } from '../../shared/types';
import type { WindowKind } from './inventory-window';
import type { Pixels } from './place-reading';

// The tooltip you get by hovering a slot in the inventory or storage, found in the pixels. It
// names what's in the slot, which is the only way to tell scrolls apart: they share their icon.
//
// The box is see-through, so what's under it shows: the bright strip between storage's two grids
// breaks up its fill, and over the game world it isn't even blue, while a blue sky is. So it's
// found by the item's picture in it, a pale square that hardly lets anything through, right under
// the title, or under the lines some items have between them ("Account-bound"). Only when it's out
// of sight are the box's top and left looked for in its fill. The title's end comes from the white
// letters, not from the box's edge.

// The picture's square: its size, and where the box and its title start from its top-left corner.
const PICTURE = 68;
const BOX_FROM_PICTURE = { x: -9, y: -28 };
const TITLE_FROM_PICTURE = { x: 6, y: -21 };
// The light blue dot before the title, from the picture's corner when nothing is between them: its
// middle, and how high up it can be with four lines in between.
const DOT_FROM_PICTURE = { x: 2, y: -15 };
const MAX_EXTRA = 80;
// A line of text is this high. The orange line comes right after the title, its letters' tops 2 px
// into the line, as the title's are.
const LINE = 19;
const LETTER_TOP = 2;
const ORANGE_WIDTH = 260;
const MIN_ORANGE = 8;
const GAP = { from: 30, to: 150 }; // clear of the cursor
const MIN_DARK_GAP = 0.9;
// How far outside the window's grid area the square can be. The game pushes a wide box far left.
const PICTURE_REACH = { left: 180, right: 45, below: 60 };
// Its colour on every edge, over anything: from 183,183,197 to 205,205,219, and a stream frame's
// blur. A slot is lighter and a cloud less even.
const PALE = { min: 178, max: 212, blueMin: 190, blueMax: 236 };
// The cursor can cover a corner.
const MIN_PALE_EDGE = 0.8;
// The box around it is dark, 3 px out. That's what sets it apart from anything pale.
const RING = 3;
const RING_DARK = 125;
const MIN_DARK_RING = 0.7;

// A box found by its fill has to start this far inside the window: a blue sky starts at its edge.
const MIN_INSIDE = 40;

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

function titleRegion(frame: Pixels, x: number, y: number): Region {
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

function isPale({ width, data }: Pixels, x: number, y: number): boolean {
  const i = (y * width + x) * 4;
  const red = data[i];
  if (red < PALE.min || red > PALE.max) return false;
  const green = data[i + 1];
  const blue = data[i + 2];
  if (green < PALE.min || green > PALE.max) return false;
  return blue >= PALE.blueMin && blue <= PALE.blueMax;
}

function isDark({ width, height, data }: Pixels, x: number, y: number): boolean {
  if (x < 0 || y < 0 || x >= width || y >= height) return true; // off the frame says nothing
  const i = (y * width + x) * 4;
  return Math.max(data[i], data[i + 1]) < RING_DARK;
}

// Whether the square at (x, y) lies in a dark box: most of the points around it are dark.
function inDarkBox(frame: Pixels, x: number, y: number): boolean {
  const last = PICTURE - 1 + RING;
  let dark = 0;
  for (let along = 0; along < PICTURE; along++) {
    if (isDark(frame, x + along, y - RING)) dark++;
    if (isDark(frame, x + along, y + last)) dark++;
    if (isDark(frame, x - RING, y + along)) dark++;
    if (isDark(frame, x + last, y + along)) dark++;
  }
  return dark >= 4 * PICTURE * MIN_DARK_RING;
}

// The top-left corner of the item's picture in a tooltip over the window in `area`, or null. This
// runs on every look, so it first counts the pale pixels left of and above each place: how many an
// edge has is then one subtraction, whatever its length.
function findPicture(frame: Pixels, area: Region): Point | null {
  const left = Math.max(0, area.x - PICTURE_REACH.left);
  const top = Math.max(0, area.y);
  const right = Math.min(area.x + area.width + PICTURE_REACH.right + PICTURE, frame.width);
  const bottom = Math.min(area.y + area.height + PICTURE_REACH.below + PICTURE, frame.height);
  const [width, height] = [right - left, bottom - top];
  if (width < PICTURE || height < PICTURE) return null;

  // One more column and row than there are pixels: the counts before the first are 0.
  const stride = width + 1;
  const across = new Uint16Array(stride * (height + 1));
  const down = new Uint16Array(stride * (height + 1));
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * stride + x;
      const pale = isPale(frame, left + x, top + y) ? 1 : 0;
      across[i + 1] = across[i] + pale;
      down[i + stride] = down[i] + pale;
    }
  }

  const span = PICTURE - 1;
  let best: Point | null = null;
  let most = Math.ceil(4 * PICTURE * MIN_PALE_EDGE) - 1;
  for (let y = 0; y + PICTURE <= height; y++) {
    for (let x = 0; x + PICTURE <= width; x++) {
      const i = y * stride + x;
      const low = i + span * stride;
      const pale =
        across[i + PICTURE] -
        across[i] +
        (across[low + PICTURE] - across[low]) +
        (down[i + PICTURE * stride] - down[i]) +
        (down[i + span + PICTURE * stride] - down[i + span]);
      if (pale <= most || !inDarkBox(frame, left + x, top + y)) continue;
      best = { x: left + x, y: top + y };
      most = pale;
    }
  }
  return best;
}

// The dot is a 5 px diamond: its middle line is whole, its corners aren't.
function isDot({ width, data }: Pixels, x: number, y: number): boolean {
  const blue = (dx: number, dy: number) => {
    const i = ((y + dy) * width + x + dx) * 4;
    return data[i] < 140 && data[i + 1] > 165 && data[i + 2] > 215;
  };
  return (
    blue(0, 0) &&
    blue(-1, 0) &&
    blue(1, 0) &&
    blue(-2, 0) &&
    blue(2, 0) &&
    blue(0, -1) &&
    blue(0, 1)
  );
}

function orangeOn({ width, data }: Pixels, x: number, y: number): number {
  let orange = 0;
  for (let column = x; column < Math.min(x + ORANGE_WIDTH, width); column++) {
    const i = (y * width + column) * 4;
    if (data[i] > 200 && data[i + 1] > 90 && data[i + 1] < 190 && data[i + 2] < 110) orange++;
  }
  return orange;
}

// Whether a line is in the box: dark, as the gap between two lines of text is. An orange item in a
// slot above the box isn't.
function isGap(frame: Pixels, x: number, y: number): boolean {
  let dark = 0;
  for (let dx = GAP.from; dx < GAP.to; dx++) if (isDark(frame, x + dx, y)) dark++;
  return dark >= (GAP.to - GAP.from) * MIN_DARK_GAP;
}

// How much higher than usual the title is: some items have lines between it and the picture. The
// dot before the title tells. In storage the cursor covers it, and then the orange line under the
// title does.
function extraAbove(frame: Pixels, picture: Point): number {
  const dotX = picture.x + DOT_FROM_PICTURE.x;
  const dotY = picture.y + DOT_FROM_PICTURE.y;
  for (let up = 0; up <= MAX_EXTRA && dotY - up > 0; up++) {
    if (dotX >= 2 && isDot(frame, dotX, dotY - up)) return up;
  }
  for (let up = MAX_EXTRA; up >= 0; up--) {
    const y = picture.y - up;
    if (y < 0 || y >= picture.y - LETTER_TOP) continue;
    if (orangeOn(frame, picture.x, y) < MIN_ORANGE || !isGap(frame, picture.x, y - 3)) continue;
    const title = y - LETTER_TOP - LINE;
    return Math.max(0, picture.y + TITLE_FROM_PICTURE.y - title);
  }
  return 0;
}

// The tooltip over the window in `area`, or null. It can run past the window.
export function findSlotTooltip(frame: Pixels, area: Region): SlotTooltip | null {
  const picture = findPicture(frame, area);
  if (picture) {
    const top = picture.y - extraAbove(frame, picture);
    const at = (offset: Point) => ({ x: picture.x + offset.x, y: top + offset.y });
    const title = at(TITLE_FROM_PICTURE);
    if (title.y >= 0) {
      return { ...at(BOX_FROM_PICTURE), title: titleRegion(frame, title.x, title.y) };
    }
  }
  const from = Math.max(0, area.x);
  const bottom = Math.min(area.y + area.height, frame.height - EDGE_LINE - 1);
  for (let y = Math.max(0, area.y); y < bottom; y++) {
    const start = runStart(frame, y, from, frame.width);
    if (start === null || start >= area.x + area.width - MIN_INSIDE) continue;
    const x = leftEdge(frame, start, y + EDGE_LINE);
    return { x, y, title: titleRegion(frame, x + TITLE_LEFT, y + TITLE_TOP) };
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
