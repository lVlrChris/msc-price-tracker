// The game's own pictures for the New Year's scene. The main process downloads and keeps them
// (electron/catalog/season-art.ts); here they are put together into animations.

// A picture and its anchor: the point of it that goes where it's drawn (a monster's feet, a
// firework's middle).
export type Sprite = { image: HTMLImageElement; x: number; y: number };
export type Animation = { frames: { sprite: Sprite; ms: number }[]; ms: number };
export type Monster = { stand: Animation; move: Animation };

export type SceneArt = { town: HTMLImageElement; monsters: Monster[]; weather: Sprite[] };
export type ShowArt = {
  fireworks: Animation[];
  levelUp: Animation;
  digits: Sprite[];
  weather: Sprite[];
};

// The anchors and times are the game's: "x,y,milliseconds" for each frame. Without a time it's
// the game's default.
const DEFAULT_MS = 100;

const MONSTERS = [
  // Orange Mushroom
  { id: 9, stand: '27,58,180 27,55,180', move: '32,55,180 31,67,120 31,55,180' },
  // Ribbon Pig
  { id: 10, stand: '34,49,180 34,47,150 34,45,180', move: '33,49,100 33,50,100 33,56,300' },
  // Slime
  {
    id: 7,
    stand: '27,49,200 28,49,300 26,50,250',
    move: '29,51,200 31,53,50 27,71,150 27,71,150 27,94,100 28,71,100 27,46,300',
  },
  // Shroom
  {
    id: 4,
    stand: '18,36,180 18,36,100 18,36,180',
    move: '18,36,180 20,37,180 21,36,180 23,36,180',
  },
  // Blue Mushroom
  { id: 16, stand: '27,58,180 27,55,180', move: '32,55,180 31,67,120 31,55,180' },
];

const FIREWORKS = [
  '5,5 6,6 12,12 41,38 46,48 58,42 66,42 66,46 63,48 64,48 68,40',
  '5,5 6,6 11,11 43,38 48,47 52,42 59,43 65,47 69,47 69,44 69,35',
  '5,5 8,8 30,30 34,37 44,35 48,35 51,37 48,39 49,40 52,35',
  '5,5 5,5 9,9 33,31 38,37 41,29 45,31 51,31 54,34 53,32 53,26',
  '5,5 9,8 30,29 34,37 45,29 51,27 51,27 50,27 49,19',
];

// All but one are the default time: the first frame with bright letters is held for the show.
const LEVEL_UP =
  '43,70 45,76 67,77 100,235 109,289 124,315 143,329 123,345 148,301 109,312 121,317 146,330 ' +
  '121,161 146,161 83,161,3000 83,198 83,201 83,198 83,189 83,134 83,136';

const DIGITS = '21,45 14,43 20,44 20,45 21,44 19,45 21,44 20,44 20,45 21,45';
const WEATHER = '12,12 12,12 18,17 18,17 18,16 18,17';

async function loadImage(name: string): Promise<HTMLImageElement> {
  const image = new Image();
  image.src = `item-icon://season/${name}`;
  await image.decode();
  return image;
}

async function loadAnimation(name: string, frames: string): Promise<Animation> {
  const loaded = await Promise.all(
    frames.split(' ').map(async (frame, i) => {
      const [x, y, ms = DEFAULT_MS] = frame.split(',').map(Number);
      return { sprite: { image: await loadImage(`${name}-${i}`), x, y }, ms };
    }),
  );
  return { frames: loaded, ms: loaded.reduce((sum, frame) => sum + frame.ms, 0) };
}

const loadSprites = async (name: string, frames: string): Promise<Sprite[]> =>
  (await loadAnimation(name, frames)).frames.map((frame) => frame.sprite);

export async function loadSceneArt(): Promise<SceneArt> {
  const [town, weather, ...monsters] = await Promise.all([
    loadImage('town'),
    loadSprites('weather', WEATHER),
    ...MONSTERS.map(async ({ id, stand, move }) => ({
      stand: await loadAnimation(`mob-${id}-stand`, stand),
      move: await loadAnimation(`mob-${id}-move`, move),
    })),
  ]);
  return { town, weather, monsters };
}

export async function loadShowArt(): Promise<ShowArt> {
  const [levelUp, digits, weather, ...fireworks] = await Promise.all([
    loadAnimation('level-up', LEVEL_UP),
    loadSprites('digit', DIGITS),
    loadSprites('weather', WEATHER),
    ...FIREWORKS.map((frames, i) => loadAnimation(`firework-${i}`, frames)),
  ]);
  return { levelUp, digits, weather, fireworks };
}

// The frame showing `ms` into it. Past the end it's null, or starts over with `loop`.
export function frameAt(animation: Animation, ms: number, loop: boolean): Sprite | null {
  let left = loop ? ms % animation.ms : ms;
  for (const frame of animation.frames) {
    if (left < frame.ms) return frame.sprite;
    left -= frame.ms;
  }
  return null;
}

export function drawSprite(
  ctx: CanvasRenderingContext2D,
  { image, x, y }: Sprite,
  atX: number,
  atY: number,
  { scale = 1, flip = false } = {},
) {
  ctx.save();
  ctx.translate(Math.round(atX), Math.round(atY));
  ctx.scale(flip ? -scale : scale, scale);
  ctx.drawImage(image, -x, -y);
  ctx.restore();
}
