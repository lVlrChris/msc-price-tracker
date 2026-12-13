import type { Point } from '../../shared/types';
import type { Pixels } from '../vision/place-reading';

// The EXP line on the game's status bar, "EXP. 1,638 [2.24%]": how far into the current level
// you are, in EXP and as a percentage. Read straight from the pixels: the game draws it in one
// small fixed font, 7 px tall with 1 px strokes and no outline, so each glyph is matched exactly
// instead of with OCR. # is lit, . is not.
const FONT: Record<string, string[]> = {
  '0': ['.###.', '#...#', '#...#', '#...#', '#...#', '#...#', '.###.'],
  '1': ['.#', '##', '.#', '.#', '.#', '.#', '.#'],
  '2': ['.###.', '#...#', '....#', '...#.', '..#..', '.#...', '#####'],
  '3': ['.###.', '#...#', '....#', '..##.', '....#', '#...#', '.###.'],
  '4': ['...#.', '..##.', '.#.#.', '#..#.', '#####', '...#.', '...#.'],
  '5': ['#####', '#....', '#....', '.###.', '....#', '#...#', '.###.'],
  '6': ['.###.', '#...#', '#....', '####.', '#...#', '#...#', '.###.'],
  '7': ['#####', '....#', '....#', '....#', '...#.', '..#..', '..#..'],
  '8': ['.###.', '#...#', '#...#', '.###.', '#...#', '#...#', '.###.'],
  '9': ['.###.', '#...#', '#...#', '.####', '....#', '#...#', '.###.'],
  ',': ['..', '..', '..', '..', '..', '.#', '#.'],
  '.': ['.', '.', '.', '.', '.', '.', '#'],
  '[': ['##', '#.', '#.', '#.', '#.', '#.', '##'],
  ']': ['##', '.#', '.#', '.#', '.#', '.#', '##'],
  '%': ['.#....#', '#.#..#.', '.#..#..', '...#...', '..#..#.', '.#..#.#', '#....#.'],
};
const GLYPHS = new Map(Object.entries(FONT).map(([char, rows]) => [rows.join('|'), char]));

// Relative to src/assets/exp-label.png as found in the frame.
const LINE = { x: 25, y: 5, height: 7, maxWidth: 120 };
// The brightest the bar behind the text gets is 89, and the dimmest glyph (the green brackets,
// on a stream frame) 110: measured on every kept frame, 2026-11-28. Most glyphs are over 160.
const LIT = 105;

export type ExpReading = { exp: number; percent: number };

function isLit({ width, data }: Pixels, x: number, y: number): boolean {
  const i = (y * width + x) * 4;
  return Math.max(data[i], data[i + 1], data[i + 2]) >= LIT;
}

// The text on the line, glyph by glyph up to the closing bracket. Null when a glyph isn't one
// of the font's: the cursor over the line, or something that isn't the status bar.
function readLine(frame: Pixels, label: Point): string | null {
  const top = label.y + LINE.y;
  const left = label.x + LINE.x;
  if (top < 0 || left < 0 || top + LINE.height > frame.height) return null;
  const right = Math.min(frame.width, left + LINE.maxWidth);

  let text = '';
  let columns: string[] = [];
  for (let x = left; x <= right; x++) {
    let column = '';
    for (let y = top; y < top + LINE.height; y++) {
      column += x < right && isLit(frame, x, y) ? '#' : '.';
    }
    if (column.includes('#')) {
      columns.push(column);
      continue;
    }
    if (columns.length === 0) continue;
    const rows = Array.from({ length: LINE.height }, (_, y) => columns.map((c) => c[y]).join(''));
    const char = GLYPHS.get(rows.join('|'));
    if (char === undefined) return null;
    text += char;
    if (char === ']') return text;
    columns = [];
  }
  return null;
}

const LINE_TEXT = /^(\d{1,3}(?:,\d{3})*)\[(\d{1,3})\.(\d{2})%\]$/;

// Null when the line isn't there or doesn't read as "number[percent%]".
export function readExpLine(frame: Pixels, label: Point): ExpReading | null {
  const text = readLine(frame, label);
  const parts = text && LINE_TEXT.exec(text);
  if (!parts) return null;
  const percent = Number(parts[2]) + Number(parts[3]) / 100;
  if (percent >= 100) return null;
  return { exp: Number(parts[1].replaceAll(',', '')), percent };
}
