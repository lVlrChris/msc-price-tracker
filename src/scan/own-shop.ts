import type { Point } from '../../shared/types';
import type { Pixels } from '../vision/place-reading';

// Whether the shop on screen is yours (docs/selling-plan.md). Your own shop is the same window as
// anyone's, and the shop finder takes its buttons for the visitor's: same shapes and colours. Only
// the labels differ: SELLER INFO and LEAVE STORE for a visitor, SOLD ITEMS and CLOSE STORE for the
// owner. The middle button is left out: BUY ITEM for a visitor, OPEN STORE for the owner, greyed
// once the shop is open.
//
// Each label as light pixels (#) on its button, 7 rows from the top-left of the button image
// (shop-buttons.png), from x = 10. Visitor from a stream frame (clean-calbin), owner from an exact
// one (own-shop-open). Light: every channel over 140, which the peach labels of stream frames
// (about 255,225,186) pass and the buttons' fills (orange 235,137,60, the dark outlines) don't.

const LIGHT = 140;
const LEFT = 10;
const TOP = { y: 7 }; // SELLER INFO or SOLD ITEMS
const BOTTOM = { y: 58 }; // LEAVE STORE or CLOSE STORE

const VISITOR = {
  top: [
    '......###..#####...........#####.####.....#.#...#.#####..###......',
    '.....#...#.#.....#....#....#.....#...#....#.#...#.#.....#...#.....',
    '.....#.....#.....#....#....#.....#...#....#.##..#.#.....#...#.....',
    '......###..####..#....#....####..####.....#.#.#.#.####..#...#.....',
    '.........#.#.....#....#....#.....#.#......#.#..##.#.....#...#.....',
    '.....#...#.#.....#....#....#.....#..#.....#.#...#.#.....#...#.....',
    '......###..#####.####.####.#####.#...#....#.#...#.#......###......',
  ],
  bottom: [
    '..#....#####..###..#...#.#####.....###..#####..###..####..#####...',
    '..#....#.....#...#.#...#.#........#...#...#...#...#.#...#.#.......',
    '..#....#.....#...#.#...#.#........#.......#...#...#.#...#.#.......',
    '..#....####..#####.#...#.####......###....#...#...#.####..####....',
    '..#....#.....#...#.#...#.#............#...#...#...#.#.#...#.......',
    '..#....#.....#...#..#.#..#........#...#...#...#...#.#..#..#.......',
    '..####.#####.#...#...#...#####.....###....#....###..#...#.#####...',
  ],
};

const OWNER = {
  top: [
    '.......###...###..#....####.....#.#####.#####.#.....#..###........',
    '......#...#.#...#.#....#...#....#...#...#.....##...##.#...#.......',
    '......#.....#...#.#....#...#....#...#...#.....#.#.#.#.#...........',
    '.......###..#...#.#....#...#....#...#...####..#..#..#..###........',
    '..........#.#...#.#....#...#....#...#...#.....#.....#.....#.......',
    '......#...#.#...#.#....#...#....#...#...#.....#.....#.#...#.......',
    '.......###...###..####.####.....#...#...#####.#.....#..###........',
  ],
  bottom: [
    '..###..#.....###...###..#####.....###..#####..###..####..#####....',
    '.#...#.#....#...#.#...#.#........#...#...#...#...#.#...#.#........',
    '.#.....#....#...#.#.....#........#.......#...#...#.#...#.#........',
    '.#.....#....#...#..###..####......###....#...#...#.####..####.....',
    '.#.....#....#...#.....#.#............#...#...#...#.#.#...#........',
    '.#...#.#....#...#.#...#.#........#...#...#...#...#.#..#..#........',
    '..###..####..###...###..#####.....###....#....###..#...#.#####....',
  ],
};

// How many pixels of the label at `top` differ from `art`.
function differences(frame: Pixels, origin: Point, top: number, art: string[]): number {
  let count = 0;
  art.forEach((line, row) => {
    const y = origin.y + top + row;
    for (let column = 0; column < line.length; column++) {
      const i = (y * frame.width + origin.x + LEFT + column) * 4;
      const light = Math.min(frame.data[i], frame.data[i + 1], frame.data[i + 2]) > LIGHT;
      if (light !== (line[column] === '#')) count++;
    }
  });
  return count;
}

// How many of the two labels' 924 pixels may differ from the owner's and still be yours. Your shop
// differs by 0, open or not; a visitor's by about 363 and a dark spot by 279 (the owner's light
// pixels). 100 leaves room for the cursor over one label.
const NEAR = 100;

// True when both labels together are the owner's, and closer to them than to the visitor's. Both
// count, so the cursor over one button doesn't decide it. The scan asks this wherever the shop
// finder's best spot is, however low it scored, so it must hold on its own (shop-watcher.ts).
export function isOwnShop(frame: Pixels, origin: Point): boolean {
  const owner =
    differences(frame, origin, TOP.y, OWNER.top) +
    differences(frame, origin, BOTTOM.y, OWNER.bottom);
  const visitor =
    differences(frame, origin, TOP.y, VISITOR.top) +
    differences(frame, origin, BOTTOM.y, VISITOR.bottom);
  return owner <= NEAR && owner < visitor;
}
