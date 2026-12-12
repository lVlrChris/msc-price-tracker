import type { RgbaImage } from '../../shared/types.js';

// Reads the small number the game draws on an icon: a stack's size in the inventory, a row's
// stock in a shop. Pure, so it's unit-tested.
//
// The game uses one fixed font, white with a black outline, drawn pixel for pixel the same. So
// each digit is matched exactly instead of with OCR. # must be bright, . must be dark, and a
// space can be anything: the holes in 0, 6, 8 and 9 show the icon's art, which can be any colour.
const FONT: Record<string, string[]> = {
  '0': [
    '  ....  ',
    ' .####. ',
    '.#....#.',
    '.#.  .#.',
    '.#.  .#.',
    '.#.  .#.',
    '.#.  .#.',
    '.#.  .#.',
    '.#....#.',
    ' .####. ',
    '  ....  ',
  ],
  '1': [
    '   ..',
    ' ..#.',
    '.###.',
    '...#.',
    '  .#.',
    '  .#.',
    '  .#.',
    '  .#.',
    '  .#.',
    '  .#.',
    '  ...',
  ],
  '2': [
    '  ....  ',
    ' .####. ',
    '.#....#.',
    '..   .#.',
    '     .#.',
    '   ..#. ',
    '  .##.  ',
    ' .#..   ',
    '.#......',
    '.######.',
    '........',
  ],
  '3': [
    '  ....  ',
    ' .####. ',
    '.#....#.',
    '...  .#.',
    '  ....#.',
    '  .###. ',
    '  ....#.',
    '..   .#.',
    '.#....#.',
    ' .####. ',
    '  ....  ',
  ],
  '4': [
    '     .. ',
    '    .#. ',
    '   .##. ',
    '  .#.#. ',
    ' .#..#. ',
    '.#...#. ',
    '.######.',
    '.....#. ',
    '    .#. ',
    '    .#. ',
    '    ... ',
  ],
  '5': [
    '........',
    '.######.',
    '.#......',
    '.#....  ',
    '.#####. ',
    ' .....#.',
    '     .#.',
    '..   .#.',
    '.#....#.',
    ' .####. ',
    '  ....  ',
  ],
  '6': [
    '   .... ',
    '  .###. ',
    ' .#.... ',
    '.#....  ',
    '.#####. ',
    '.#....#.',
    '.#.  .#.',
    '.#.  .#.',
    '.#....#.',
    ' .####. ',
    '  ....  ',
  ],
  '7': [
    '........',
    '.######.',
    '......#.',
    '    .#. ',
    '    .#. ',
    '   .#.  ',
    '   .#.  ',
    '  .#.   ',
    '  .#.   ',
    ' .#.    ',
    ' ...    ',
  ],
  '8': [
    '  ....  ',
    ' .####. ',
    '.#....#.',
    '.#.  .#.',
    '.#....#.',
    ' .####. ',
    '.#....#.',
    '.#.  .#.',
    '.#....#.',
    ' .####. ',
    '  ....  ',
  ],
  '9': [
    '  ....  ',
    ' .####. ',
    '.#....#.',
    '.#.  .#.',
    '.#.  .#.',
    '.#....#.',
    ' .#####.',
    '     .#.',
    '     .#.',
    ' .####. ',
    '  ....  ',
  ],
};

// How far the next digit starts: everything is 8 px apart, except after a 1.
const ADVANCE = 8;
const ADVANCE_AFTER_ONE = 5;
const MAX_DIGITS = 5;

// Where a slot's number starts, from the slot's top-left inside corner. Storage's own grid, on
// the left of its window, draws its numbers 1 px higher than every other grid.
export const SLOT_NUMBER = { x: -1, y: 19 };
export const STORAGE_NUMBER = { x: -1, y: 18 };

// The fill fades from white to a pale blue at the bottom. Brightness, not each channel: next
// to strong colours the video stream bleeds colour into the outline (74,0,0). An average, so
// it works the same on R, G, B images and on NativeImage's B, G, R ones.
const FILL_MIN = 150;
const OUTLINE_MAX = 70;

// Something this much like a digit is one, partly covered by the cursor or a tooltip. Right
// after a number, plain art reached 0.65 at most on the fixtures. This only catches a digit
// with a small part covered: one that's mostly hidden looks like art, so 1000 can read as 100.
// Callers need their own check where that matters, as the shop has rowIsCovered.
const COVERED_DIGIT_SHARE = 0.7;

// The share of the glyph's pixels that are as they should be. `fromColumn` skips columns on
// the left: the first digit's outline touches the slot's border, which can be blue or orange.
function fit(
  image: RgbaImage,
  glyph: string[],
  left: number,
  top: number,
  fromColumn: number,
): number {
  let checked = 0;
  let right = 0;
  for (let y = 0; y < glyph.length; y++) {
    for (let x = fromColumn; x < glyph[y].length; x++) {
      const want = glyph[y][x];
      if (want === ' ') continue;
      checked++;
      const px = left + x;
      const py = top + y;
      if (px < 0 || py < 0 || px >= image.width || py >= image.height) continue;
      const i = (py * image.width + px) * 4;
      const brightness = (image.data[i] + image.data[i + 1] + image.data[i + 2]) / 3;
      if (want === '#' ? brightness >= FILL_MIN : brightness <= OUTLINE_MAX) right++;
    }
  }
  return right / checked;
}

// The number whose first digit starts at (left, top), or null if it can't be read. Never a
// guess: a misread would invent a sale. So exactly one digit must fit at each step, and what
// follows the last digit must not look like a digit.
export function readNumber(image: RgbaImage, left: number, top: number): number | null {
  let text = '';
  let x = left;
  while (text.length < MAX_DIGITS) {
    const fromColumn = text === '' ? 1 : 0;
    const fits = Object.keys(FONT).map((digit) => ({
      digit,
      share: fit(image, FONT[digit], x, top, fromColumn),
    }));
    const exact = fits.filter(({ share }) => share === 1);
    if (exact.length > 1) return null;
    if (exact.length === 0) {
      const covered = fits.some(({ share }) => share >= COVERED_DIGIT_SHARE);
      return text === '' || covered ? null : Number(text);
    }
    text += exact[0].digit;
    x += exact[0].digit === '1' ? ADVANCE_AFTER_ONE : ADVANCE;
  }
  return null;
}
