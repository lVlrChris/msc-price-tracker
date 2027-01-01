import type { Point, Region } from '../../shared/types';
import closedUrl from '../assets/cursor-closed.png';
import closingUrl from '../assets/cursor-closing.png';
import openUrl from '../assets/cursor-open.png';
import pointingUrl from '../assets/cursor-pointing.png';
import { loadImageData } from './image';
import type { Pixels } from './place-reading';

// The game's cursor over a slot, found in the pixels: a white hand with a dark outline.
//
// A slot's tooltip opens beside the cursor, but near the game window's edge the game pushes it in,
// and then its position points at other slots. The hand is always on the hovered one.
//
// The game draws each hand pixel for pixel the same, so there's a picture of each, cut from real
// frames. Transparent pixels can be anything: what's behind the hand, and the glove's shading.
// `tip` is the point that hovers, from the picture's top-left corner: in the inventory it's worked
// out from where the tooltips open, so it can be a few px off.
const HANDS: { url: string; tip: Point }[] = [
  { url: openUrl, tip: { x: 7, y: 8 } }, // over something you can pick up
  { url: closingUrl, tip: { x: 8, y: 6 } }, // the same hand closing: it moves
  { url: closedUrl, tip: { x: 7, y: 5 } },
  { url: pointingUrl, tip: { x: 1, y: 1 } }, // in storage
];

// The glove is pale blue, and pure white in the middle. Slots are bright too, but yellowish.
const GLOVE_MIN = 140;
const GLOVE_WHITE = 250;
const GLOVE_BLUER = 3;
const OUTLINE_MAX = 75;
// The share of a hand's pixels that must fit. Video blurs some.
const MIN_FIT = 0.85;

type Dot = { x: number; y: number; glove: boolean };

// Nearly every place is wrong, and shows it in the first few pixels: dark ones, which are rarer than
// bright ones, taken from all around the hand. A real one misses at most a few of them.
const STRIDE = 7;
const SAMPLE = 24;
const SAMPLE_MISSES = 5;
const spread = (dots: Dot[]) =>
  Array.from({ length: STRIDE }, (_, from) => dots.filter((_, i) => i % STRIDE === from))
    .flat()
    .sort((a, b) => Number(a.glove) - Number(b.glove));

type Shape = { tip: Point; dots: Dot[] };

function shapeOf({ width, height, data }: Pixels, tip: Point): Shape {
  const dots: Dot[] = [];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      if (data[i + 3] === 0) continue;
      dots.push({ x, y, glove: Math.max(data[i], data[i + 1], data[i + 2]) >= OUTLINE_MAX });
    }
  }
  return { tip, dots: spread(dots) };
}

// Empty until loaded, and then no hand is seen: the tooltip's position says the slot.
let shapes: Shape[] = [];

// Decodes the pictures. Done ahead, because a look can't wait for it.
export async function loadCursors(): Promise<void> {
  shapes = await Promise.all(
    HANDS.map(async ({ url, tip }) => shapeOf(await loadImageData(url), tip)),
  );
}

function fits({ width, height, data }: Pixels, x: number, y: number, glove: boolean): boolean {
  if (x < 0 || y < 0 || x >= width || y >= height) return false;
  const i = (y * width + x) * 4;
  const [red, green, blue] = [data[i], data[i + 1], data[i + 2]];
  if (!glove) return Math.max(red, green, blue) < OUTLINE_MAX;
  const least = Math.min(red, green, blue);
  return least >= GLOVE_WHITE || (least >= GLOVE_MIN && blue >= red + GLOVE_BLUER);
}

// Where in `area` the cursor points, or null when no hand is seen there.
export function findCursor(frame: Pixels, area: Region): Point | null {
  let best: Point | null = null;
  let bestFit = MIN_FIT;
  for (const { tip, dots } of shapes) {
    for (let y = area.y; y < area.y + area.height; y++) {
      for (let x = area.x; x < area.x + area.width; x++) {
        const allowed = Math.floor(dots.length * (1 - bestFit));
        let misses = 0;
        for (let index = 0; index < dots.length; index++) {
          const dot = dots[index];
          if (fits(frame, x - tip.x + dot.x, y - tip.y + dot.y, dot.glove)) continue;
          misses++;
          if (misses > (index < SAMPLE ? SAMPLE_MISSES : allowed)) {
            misses = Infinity;
            break;
          }
        }
        const fit = 1 - misses / dots.length;
        if (fit < bestFit) continue;
        best = { x, y };
        bestFit = fit;
      }
    }
  }
  return best;
}
