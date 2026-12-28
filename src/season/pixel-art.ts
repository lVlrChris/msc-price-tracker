// The New Year's pixel art, drawn for this app (none of it is the game's own art). A sprite is
// rows of letters, and a palette says which colour each letter is; a dot is see-through.

export type Palette = Record<string, string>;

export const MUSHROOM = [
  '......oooooo......',
  '....ooccccccoo....',
  '...ohhcccccccco...',
  '..ohhcccssccccco..',
  '.occccccsscccccco.',
  '.ocssccccccccssco.',
  'occssccccccccsscco',
  'occcccccccccccccco',
  'ooddddddddddddddoo',
  '..oooooooooooooo..',
  '...offffffffffo...',
  '...offeffffeffo...',
  '...offeffffeffo...',
  '...ofbffooffbfo...',
  '...offffffffffo...',
  '....oooooooooo....',
];

export const HAT = ['...y...', '..opo..', '..ppp..', '.oyyyo.', '.ppppp.', 'ooooooo'];

export const PINE = [
  '......y......',
  '.....yyy.....',
  '......g......',
  '.....wwg.....',
  '....wwggg....',
  '....ggggd....',
  '...wwwgggg...',
  '..wwggggrgd..',
  '....ggggd....',
  '...wwwgggg...',
  '..wwgyggggd..',
  '.wwgggggggdd.',
  '...wwggggd...',
  '..wwggggggg..',
  '.wwgggrgggyd.',
  'wwgggggggggdd',
  '.....ttt.....',
  '.....ttt.....',
];

export const LEAF = [
  '......l......',
  '.....lll.....',
  '..l..lll..l..',
  '..ll.lll.ll..',
  'l.lllllllll.l',
  'lllllllllllll',
  '.lllllllllll.',
  '..lllllllll..',
  '...lllllll...',
  '..lllllllll..',
  '......l......',
  '......l......',
];

const FACE = { o: '#3b2016', f: '#ffe9c4', e: '#2a1510', b: '#ff9d8a', s: '#fff4dc' };

export const MUSHROOM_COLOURS: Palette[] = [
  { ...FACE, c: '#f0702d', h: '#ffab5e', d: '#c04d1b' },
  { ...FACE, c: '#4fae5a', h: '#93dc7e', d: '#33803f' },
  { ...FACE, c: '#4a86d8', h: '#8fc0f5', d: '#2f5fa8' },
];

export const HAT_COLOURS: Palette[] = [
  { o: '#3b2016', p: '#d8437a', y: '#ffd84a' },
  { o: '#3b2016', p: '#7b55d0', y: '#ffd84a' },
  { o: '#3b2016', p: '#e2493b', y: '#fff4dc' },
];

export const PINE_COLOURS: Palette = {
  g: '#2f7a4c',
  d: '#1f5638',
  w: '#eaf4fb',
  t: '#6b4226',
  y: '#ffd84a',
  r: '#ff5a4a',
};

export function drawSprite(
  ctx: CanvasRenderingContext2D,
  rows: string[],
  palette: Palette,
  x: number,
  y: number,
) {
  rows.forEach((row, dy) => {
    for (let dx = 0; dx < row.length; dx++) {
      const colour = palette[row[dx]];
      if (!colour) continue;
      ctx.fillStyle = colour;
      ctx.fillRect(x + dx, y + dy, 1, 1);
    }
  });
}

// Only the letters the banner needs, 5 by 7.
const FONT: Record<string, string> = {
  L: 'x.... x.... x.... x.... x.... x.... xxxxx',
  E: 'xxxxx x.... x.... xxxx. x.... x.... xxxxx',
  V: 'x...x x...x x...x x...x x...x .x.x. ..x..',
  U: 'x...x x...x x...x x...x x...x x...x .xxx.',
  P: 'xxxx. x...x x...x xxxx. x.... x.... x....',
  H: 'x...x x...x x...x xxxxx x...x x...x x...x',
  A: '.xxx. x...x x...x xxxxx x...x x...x x...x',
  Y: 'x...x x...x .x.x. ..x.. ..x.. ..x.. ..x..',
  '!': '..x.. ..x.. ..x.. ..x.. ..x.. ..... ..x..',
  0: '.xxx. x...x x..xx x.x.x xx..x x...x .xxx.',
  1: '..x.. .xx.. ..x.. ..x.. ..x.. ..x.. .xxx.',
  2: '.xxx. x...x ....x ...x. ..x.. .x... xxxxx',
  3: 'xxxx. ....x ....x .xxx. ....x ....x xxxx.',
  4: '...x. ..xx. .x.x. x..x. xxxxx ...x. ...x.',
  5: 'xxxxx x.... xxxx. ....x ....x x...x .xxx.',
  6: '.xxx. x.... x.... xxxx. x...x x...x .xxx.',
  7: 'xxxxx ....x ...x. ..x.. .x... .x... .x...',
  8: '.xxx. x...x x...x .xxx. x...x x...x .xxx.',
  9: '.xxx. x...x x...x .xxxx ....x ....x .xxx.',
};

// How far each letter moves the next one along: a space is narrower than a letter.
const advance = (letter: string) => (letter === ' ' ? 4 : 6);
const GOLD = ['#fffbe0', '#fff0a0', '#ffe15a', '#ffcf3a', '#ffb52a', '#ff9a24', '#f07a1c'];

// Gold letters in a dark outline, centred on x. `size` is how many canvas pixels one of the
// font's pixels takes.
export function drawBanner(
  ctx: CanvasRenderingContext2D,
  text: string,
  centre: number,
  y: number,
  size: number,
) {
  const letters = [...text];
  const width = letters.reduce((sum, letter) => sum + advance(letter), -1);
  let left = Math.round(centre - (width * size) / 2);
  const dots: { x: number; y: number; dy: number }[] = [];
  for (const letter of letters) {
    (FONT[letter]?.split(' ') ?? []).forEach((row, dy) =>
      [...row].forEach((dot, dx) => {
        if (dot === 'x') dots.push({ x: left + dx * size, y: y + dy * size, dy });
      }),
    );
    left += advance(letter) * size;
  }
  ctx.fillStyle = '#4a1c0c';
  for (const dot of dots) ctx.fillRect(dot.x - 2, dot.y - 2, size + 4, size + 5);
  for (const dot of dots) {
    ctx.fillStyle = GOLD[dot.dy];
    ctx.fillRect(dot.x, dot.y, size, size);
  }
}
