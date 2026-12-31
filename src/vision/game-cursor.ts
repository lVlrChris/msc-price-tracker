import type { Point, Region } from '../../shared/types';
import type { Pixels } from './place-reading';

// The game's cursor over a slot, found in the pixels: a white hand with a dark outline.
//
// A slot's tooltip opens beside the cursor, but near the game window's edge the game pushes it in,
// and then its position points at other slots. The hand is always on the hovered one.
//
// The game draws each hand pixel for pixel the same, so like the digits (electron/reading/digits.ts)
// they're kept here as pixel art, from real frames. o is the glove, # its outline, and a space
// can be anything. `tip` is the point that hovers, from the art's top-left corner: in the inventory
// it's worked out from where the tooltips open, so it can be a few px off.
type Hand = { tip: Point; art: string[] };

const HANDS: Hand[] = [
  // The open hand, over something you can pick up.
  {
    tip: { x: 7, y: 8 },
    art: [
      '      #   #  #  #          ',
      '      #ooo# # ooo#         ',
      '     #ooooo##oooo#   ###   ',
      '     #ooooo##oooo#  #ooo#  ',
      '     #ooooo #oooo    ooo#  ',
      '     #ooooo #oooo ## ooo#  ',
      '     #oooooo ooooo##oooo#  ',
      '      #ooooo  oooo #oooo#  ',
      '      #oooooo ooooo oooo#  ',
      '       #oooooooooooooooo#  ',
      '        #ooooooooooooooo#  ',
      '        #ooooooooooooooo#  ',
      '         #ooooooooooooooo# ',
      '         #ooooooooooooooo# ',
      '    ##### oo oooooooooooo# ',
      '  ##oooooooo oooooooooooo# ',
      ' #ooooo   o   ooooooooooo# ',
      '#oooo         ooooooooooo# ',
      '#ooooo        ooooooooooo# ',
      '#oooooooooooooooooooooooo# ',
      ' ####ooooooooooooooooooooo#',
      '     ###oooooooooooooooooo#',
      '        ###oooooooooooo  o#',
      '           ##oooooooo    o#',
      '             ## oooo     # ',
      '               #ooo        ',
      '                #ooooo#    ',
      '                 #####     ',
    ],
  },
  // The same hand closing: it moves.
  {
    tip: { x: 8, y: 6 },
    art: [
      '         ####            ',
      '   #######ooo###         ',
      ' ##ooooo# ooooo#####     ',
      ' #oooooooo  oooooooo#    ',
      ' #ooooooooooooooooooo#   ',
      ' #oooooooooooooooooooo#  ',
      '  #ooooooooooooooooooo#  ',
      '   ####oooooooooooooooo# ',
      '       #ooooooooooooooo# ',
      ' ###### oo oooooooooooo# ',
      ' #oooooooo oooooooooooo# ',
      '# ooooooo   ooooooooooo# ',
      '#oooo       ooooooooooo# ',
      '#oooooo     ooooooooooo# ',
      '###oooooooooooooooooooo# ',
      '  ###ooooooooooooooooooo#',
      '    ###ooooooooooooooooo#',
      '       ##oooooooooooo  o#',
      '         ##oooooooo    o#',
      '          ### oooo     # ',
      '             #ooo        ',
      '             ##ooooo#    ',
      '               #####     ',
    ],
  },
  // The same hand closed.
  {
    tip: { x: 7, y: 5 },
    art: [
      '   ##### #####        ',
      '  #ooooo#ooooo####    ',
      ' #oooooooooooooooo#   ',
      ' #ooooooooooooooooo#  ',
      ' #ooooooooooooooooo#  ',
      ' #  oooooooooooooooo# ',
      '#ooo  oooooooooooooo# ',
      '#ooooooooooooooooooo# ',
      '#ooooooooooooooooooo# ',
      '#ooooooooooooooooooo# ',
      ' #oooooooooooooooooo# ',
      ' #oooooooooooooooooo# ',
      '  #ooooooooooooooooo# ',
      '  #oooooooooooooooooo#',
      '   #ooooooooooooooooo#',
      '    ##oooooooooooo  o#',
      '      ##oooooooo    o#',
      '        ## oooo     # ',
      '          #ooo        ',
      '           #ooooo#    ',
      '            #####     ',
    ],
  },
  // The pointing finger, in storage.
  {
    tip: { x: 1, y: 1 },
    art: [
      '  ###                  ',
      ' #oo #                 ',
      '#oooo                  ',
      '# ooo #                ',
      '#ooooo #               ',
      '# ooooo#               ',
      ' #oooooo#              ',
      ' #ooooooo# #####       ',
      '  #ooooooo#ooooo####   ',
      '   #oooooooooooooooo#  ',
      '    #oooooooooooooooo# ',
      '     #ooooooooooooooo# ',
      '    ###ooooooooooooooo#',
      '   ##ooooooooooooooooo#',
      '   #ooooo oooooooooooo#',
      '   # oooo  ooooooooooo#',
      '     ooo   ooooooooooo#',
      '     oo    ooooooooooo#',
      '     ooo   ooooooooooo#',
      '    #oooo oooooooooooo#',
      '    #oooooooooooooooooo',
      '     #ooooooooooooooooo',
      '      ##oooooooooooo  o',
      '        ##oooooooo    o',
      '          ## oooo     #',
      '            #ooo       ',
      '             #ooooo#   ',
      '              #####    ',
    ],
  },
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

const SHAPES = HANDS.map(({ tip, art }) => ({
  tip,
  dots: spread(
    art.flatMap((line, y) =>
      [...line].flatMap((mark, x) => (mark === ' ' ? [] : [{ x, y, glove: mark === 'o' }])),
    ),
  ),
}));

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
  for (const { tip, dots } of SHAPES) {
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
