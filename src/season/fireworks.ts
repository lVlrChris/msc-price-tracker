import { drawSprite, LEAF } from './pixel-art';

// Pixel fireworks: a rocket climbs, then bursts into sparks. About half the bursts open into a
// maple leaf. Everything is in canvas pixels and seconds.

type Colours = [bright: string, middle: string, dim: string];
type Rocket = { x: number; y: number; top: number; speed: number; size: number; colours: Colours };
type Spark = {
  x: number;
  y: number;
  dx: number; // how far it flies from where it burst
  dy: number;
  age: number;
  life: number;
  colours: Colours;
};

export type Fireworks = { rockets: Rocket[]; sparks: Spark[] };

const COLOURS: Colours[] = [
  ['#ffe9b0', '#ff8a3c', '#a8441c'], // maple orange
  ['#fff6c8', '#ffd84a', '#a87a1c'], // meso gold
  ['#ffd9e4', '#ff6b93', '#9c2f55'],
  ['#d8f4ff', '#5cc4f2', '#2a6a96'],
  ['#e2ffd4', '#7ede6a', '#357a3a'],
];

const OPENING = 0.55; // seconds a burst takes to open
const pick = <T>(list: T[]): T => list[Math.floor(Math.random() * list.length)];

// The leaf as points around its middle, -1 to 1.
const LEAF_POINTS = LEAF.flatMap((row, y) =>
  [...row].flatMap((dot, x) => (dot === 'l' ? [{ x: (x - 6) / 6, y: (y - 5.5) / 6 }] : [])),
);

const ring = (radius: number, count: number) =>
  Array.from({ length: count }, (_, i) => ({
    x: Math.cos((i / count) * Math.PI * 2) * radius,
    y: Math.sin((i / count) * Math.PI * 2) * radius,
  }));

export function launch(works: Fireworks, x: number, floor: number, top: number, size: number) {
  const speed = (floor - top) / 0.8;
  works.rockets.push({ x, y: floor, top, speed, size, colours: pick(COLOURS) });
}

function burst({ x, top, size, colours }: Rocket): Spark[] {
  const leaf = Math.random() < 0.55;
  const points = leaf
    ? LEAF_POINTS
    : [...ring(1, 20), ...ring(0.7, 14), ...ring(0.4, 8)].map((p) => ({
        x: p.x * (0.92 + Math.random() * 0.16),
        y: p.y * (0.92 + Math.random() * 0.16),
      }));
  return points.map((point) => ({
    x,
    y: top,
    dx: point.x * size,
    dy: point.y * size,
    age: 0,
    life: 1.3 + Math.random() * 0.6,
    colours: leaf ? COLOURS[0] : colours,
  }));
}

export function stepFireworks(works: Fireworks, dt: number) {
  for (const rocket of works.rockets) rocket.y -= rocket.speed * dt;
  works.sparks.push(...works.rockets.filter((r) => r.y <= r.top).flatMap(burst));
  works.rockets = works.rockets.filter((r) => r.y > r.top);
  for (const spark of works.sparks) spark.age += dt;
  works.sparks = works.sparks.filter((s) => s.age < s.life);
}

export function drawFireworks(ctx: CanvasRenderingContext2D, works: Fireworks, dot: number) {
  for (const { x, y, colours } of works.rockets) {
    ctx.fillStyle = colours[0];
    ctx.fillRect(Math.round(x), Math.round(y), dot, dot * 2);
    ctx.fillStyle = colours[2];
    ctx.fillRect(Math.round(x), Math.round(y) + dot * 2, dot, dot * 2);
  }
  for (const spark of works.sparks) {
    // Fast at first, then it hangs and starts to fall. It dims in steps, as a sprite would.
    const open = 1 - (1 - Math.min(spark.age / OPENING, 1)) ** 3;
    const fall = Math.max(0, spark.age - OPENING) ** 2 * 5 * dot;
    const old = spark.age / spark.life;
    ctx.fillStyle = spark.colours[old < 0.2 ? 0 : old < 0.75 ? 1 : 2];
    ctx.fillRect(
      Math.round(spark.x + spark.dx * open),
      Math.round(spark.y + spark.dy * open + fall),
      dot,
      dot,
    );
  }
}

// A meso coin, turning as it falls: whole, narrower, edge-on, narrower.
const COINS = [
  ['.oooo.', 'ohyyyo', 'oyddyo', 'oyddyo', 'oyyyyo', '.oooo.'],
  ['..oo..', '.ohyo.', '.oydo.', '.oydo.', '.oyyo.', '..oo..'],
  ['..oo..', '..oo..', '..oo..', '..oo..', '..oo..', '..oo..'],
];
const COIN_COLOURS = { o: '#8a5410', h: '#fff6c8', y: '#ffd84a', d: '#d9982a' };

export function drawCoin(ctx: CanvasRenderingContext2D, x: number, y: number, turn: number) {
  const frame = COINS[[0, 1, 2, 1][Math.floor(turn) % 4]];
  drawSprite(ctx, frame, COIN_COLOURS, Math.round(x), Math.round(y));
}
