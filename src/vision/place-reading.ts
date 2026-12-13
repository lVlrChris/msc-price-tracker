import type { Point, Region } from '../../shared/types';

// What the game's own windows say about where you are, read straight from the pixels.
// A plain walk over the pixels, not template matching: this runs every look, and searching
// a whole frame for an image takes hundreds of milliseconds where this takes one or two.
export type Pixels = { width: number; height: number; data: ArrayLike<number> };

type Rgb = [number, number, number];

function isColor({ width, data }: Pixels, x: number, y: number, [r, g, b]: Rgb, tolerance: number) {
  const i = (y * width + x) * 4;
  return (
    Math.abs(data[i] - r) <= tolerance &&
    Math.abs(data[i + 1] - g) <= tolerance &&
    Math.abs(data[i + 2] - b) <= tolerance
  );
}

// The channel list: 8 × 5 flat cells, CH.1 top left. The game draws them the same in every
// world, so a cell's place gives its channel and nothing has to be read as text.
const GRID = { columns: 8, rows: 5, pitchX: 70, pitchY: 22 };
const CELL_WIDTH = { min: 60, max: 68 }; // rounded corners make the top and bottom lines shorter
// Inside a cell, right of its "CH.18" and left of your channel's arrow.
const PATCH = { x: 44, y: 4, width: 12, height: 10 };
const PLAIN: Rgb = [177, 177, 177];
const YOURS: Rgb = [106, 106, 106]; // dark, with an arrow, once another channel is selected
// The scan sees a video stream of the window, which shifts flat colours a little: the
// minimap's 153, 187, 204 in a screenshot arrives as 152, 188, 204. So no colour is exact.
const COLOR_TOLERANCE = 6;
// Lines far enough apart to land on the clean band above or below every row of text.
const SCAN_STEP = 4;
const RUNS_IN_A_ROW = 4;
// The cursor can cover a cell or two, and a hovered cell may change colour.
const MAX_UNCLEAR_CELLS = 2;

type Cell = 'plain' | 'yours' | 'selected' | 'unclear';

// A cell is what most of its patch is, so the cursor over part of it doesn't change that.
function cellAt(frame: Pixels, x: number, y: number): Cell {
  const left = x + PATCH.x;
  const top = y + PATCH.y;
  if (left < 0 || top < 0 || left + PATCH.width > frame.width) return 'unclear';
  if (top + PATCH.height > frame.height) return 'unclear';

  const counts = { plain: 0, yours: 0, selected: 0 };
  for (let py = top; py < top + PATCH.height; py++) {
    for (let px = left; px < left + PATCH.width; px++) {
      const i = (py * frame.width + px) * 4;
      if (isColor(frame, px, py, PLAIN, COLOR_TOLERANCE)) counts.plain++;
      else if (isColor(frame, px, py, YOURS, COLOR_TOLERANCE)) counts.yours++;
      // A blue that fades from top to bottom, so it's told by how blue it is. Green keeps
      // the list's header out, a darker blue right above the first row.
      else if (frame.data[i + 2] - frame.data[i] >= 80 && frame.data[i + 1] >= 160) {
        counts.selected++;
      }
    }
  }
  const enough = PATCH.width * PATCH.height * 0.6;
  if (counts.plain >= enough) return 'plain';
  if (counts.yours >= enough) return 'yours';
  return counts.selected >= enough ? 'selected' : 'unclear';
}

// A line with several cell-wide grey runs one pitch apart: that's a row of cells. Only the
// list has that, so this is what finds it, wherever you dragged it.
function findCellRow(frame: Pixels): Point | null {
  for (let y = 0; y < frame.height; y += SCAN_STEP) {
    const runs: number[] = [];
    let start = -1;
    for (let x = 0; x <= frame.width; x++) {
      if (x < frame.width && isColor(frame, x, y, PLAIN, COLOR_TOLERANCE)) {
        if (start < 0) start = x;
        continue;
      }
      if (start >= 0 && x - start >= CELL_WIDTH.min && x - start <= CELL_WIDTH.max) {
        runs.push(start);
      }
      start = -1;
    }
    const first = runs.find(
      (run) => runs.filter((other) => (other - run) % GRID.pitchX === 0).length >= RUNS_IN_A_ROW,
    );
    if (first !== undefined) return { x: first, y };
  }
  return null;
}

// What the list shows: the channel you're in, and the one selected to change to. Either
// can be null when this frame doesn't settle it. `at`: the top-left cell, in the frame.
export type ChannelList = { yours: number | null; selected: number | null; at: Point };

// Null when the list isn't open or can't be trusted this frame. Your channel is the dark
// cell. There's none right after opening the list: then your channel is the selected one,
// the only blue cell, until you select another. Without a dark cell every other cell has to
// be clear for that, because the cursor might be hiding the dark one.
export function readChannelList(frame: Pixels): ChannelList | null {
  const row = findCellRow(frame);
  if (!row) return null;

  // Up the cell's clean column to its top, then to the list's top-left cell.
  const column = row.x + PATCH.x;
  let top = row.y;
  while (top > 0 && isColor(frame, column, top - 1, PLAIN, COLOR_TOLERANCE)) top--;
  let left = row.x;
  while (cellAt(frame, left - GRID.pitchX, top) !== 'unclear') left -= GRID.pitchX;
  while (cellAt(frame, left, top - GRID.pitchY) !== 'unclear') top -= GRID.pitchY;

  const yours: number[] = [];
  const selected: number[] = [];
  let unclear = 0;
  for (let r = 0; r < GRID.rows; r++) {
    for (let c = 0; c < GRID.columns; c++) {
      const cell = cellAt(frame, left + c * GRID.pitchX, top + r * GRID.pitchY);
      const channel = r * GRID.columns + c + 1;
      if (cell === 'yours') yours.push(channel);
      else if (cell === 'selected') selected.push(channel);
      else if (cell === 'unclear') unclear++;
    }
  }
  if (unclear > MAX_UNCLEAR_CELLS || yours.length > 1) return null;
  const picked = selected.length === 1 ? selected[0] : null;
  const at = { x: left, y: top };
  if (yours.length === 1) return { yours: yours[0], selected: picked, at };
  return { yours: unclear === 0 ? picked : null, selected: picked, at };
}

// Changing map or channel fades the whole window to black. Spread-out samples are enough:
// a frame this dark is that fade. A very dark map could pass for one, which only costs
// you opening the channel list once more.
const FADE_SAMPLES = { columns: 32, rows: 18 };
const FADE_MAX_BRIGHTNESS = 32;
const FADE_DARK_SHARE = 0.85;

export function isFade({ width, height, data }: Pixels): boolean {
  let dark = 0;
  for (let r = 0; r < FADE_SAMPLES.rows; r++) {
    for (let c = 0; c < FADE_SAMPLES.columns; c++) {
      const x = Math.floor(((c + 0.5) * width) / FADE_SAMPLES.columns);
      const y = Math.floor(((r + 0.5) * height) / FADE_SAMPLES.rows);
      const i = (y * width + x) * 4;
      if (Math.max(data[i], data[i + 1], data[i + 2]) <= FADE_MAX_BRIGHTNESS) dark++;
    }
  }
  return dark >= FADE_SAMPLES.columns * FADE_SAMPLES.rows * FADE_DARK_SHARE;
}

// The minimap, relative to src/assets/minimap-title.png as found in the frame. The panel
// is one flat colour and grows to fit the map's name, so its right edge has to be found.
const MINIMAP = {
  panelLine: 20, // clear of the icon and the text, between the title bar and the name
  panelStart: 44,
  textX: 43,
  textY: 21,
  textHeight: 29, // two lines
  minTextWidth: 40,
};
const PANEL: Rgb = [153, 187, 204];

// Where the map's name is, or null when the panel isn't there as measured (a minimap size
// that hides the name, or one partly off-screen).
export function minimapNameRegion(frame: Pixels, title: Point): Region | null {
  const y = title.y + MINIMAP.panelLine;
  const bottom = title.y + MINIMAP.textY + MINIMAP.textHeight;
  if (bottom > frame.height) return null;
  let edge = title.x + MINIMAP.panelStart;
  while (edge < frame.width && isColor(frame, edge, y, PANEL, COLOR_TOLERANCE)) edge++;

  const left = title.x + MINIMAP.textX;
  const width = edge - 1 - left;
  if (width < MINIMAP.minTextWidth) return null;
  return { x: left, y: title.y + MINIMAP.textY, width, height: MINIMAP.textHeight };
}

// The minimap at its smallest is only a bar, "Hidden Street : Free Market <18>" in black on grey,
// with the − + WORLD buttons at its right end. Relative to src/assets/minimap-bar.png (those
// buttons) as found in the frame. The bar grows to fit the name, so its left end is found by
// walking along its flat grey on a line above the text.
const BAR = { fillLine: 3, textRight: 4, textY: 3, textHeight: 14, minTextWidth: 40 };
const BAR_FILL: Rgb = [221, 221, 221];

export function minimapBarNameRegion(frame: Pixels, buttons: Point): Region | null {
  const y = buttons.y + BAR.fillLine;
  if (buttons.y + BAR.textY + BAR.textHeight > frame.height) return null;
  let left = buttons.x;
  while (left > 0 && isColor(frame, left - 1, y, BAR_FILL, COLOR_TOLERANCE)) left--;
  const width = buttons.x + BAR.textRight - left;
  if (width < BAR.minTextWidth) return null;
  return { x: left, y: buttons.y + BAR.textY, width, height: BAR.textHeight };
}
