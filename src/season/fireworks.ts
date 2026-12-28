// The game's own fireworks. The main process downloads and keeps the pictures
// (electron/catalog/season-art.ts).

type Frame = { image: HTMLImageElement; x: number; y: number };
export type Firework = Frame[];

// The middle of the burst in each frame, as the game has it, for each of the five colours.
const MIDDLES = [
  '5,5 6,6 12,12 41,38 46,48 58,42 66,42 66,46 63,48 64,48 68,40',
  '5,5 6,6 11,11 43,38 48,47 52,42 59,43 65,47 69,47 69,44 69,35',
  '5,5 8,8 30,30 34,37 44,35 48,35 51,37 48,39 49,40 52,35',
  '5,5 5,5 9,9 33,31 38,37 41,29 45,31 51,31 54,34 53,32 53,26',
  '5,5 9,8 30,29 34,37 45,29 51,27 51,27 50,27 49,19',
];

export function loadFireworks(): Promise<Firework[]> {
  return Promise.all(
    MIDDLES.map((middles, colour) =>
      Promise.all(
        middles.split(' ').map(async (middle, i) => {
          const [x, y] = middle.split(',').map(Number);
          const image = new Image();
          image.src = `item-icon://season/firework-${colour}-${i}`;
          await image.decode();
          return { image, x, y };
        }),
      ),
    ),
  );
}

// Something on the canvas, drawn at its age in milliseconds until it returns false.
type Thing = (ctx: CanvasRenderingContext2D, age: number) => boolean;

// Draws things on a canvas for as long as there are any, so an empty one costs nothing.
function createStage(canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext('2d')!;
  let things: { draw: Thing; start: number }[] = [];
  let request = 0;

  const frame = (now: number) => {
    // The size in real pixels, so it's sharp on a scaled display. Setting it wipes the canvas.
    canvas.width = canvas.clientWidth * devicePixelRatio;
    canvas.height = canvas.clientHeight * devicePixelRatio;
    ctx.scale(devicePixelRatio, devicePixelRatio);

    const current = things;
    things = []; // what a thing adds while it draws lands here too
    for (const thing of current) {
      const age = now - thing.start;
      if (age < 0 || thing.draw(ctx, age)) things.push(thing);
    }
    request = things.length > 0 ? requestAnimationFrame(frame) : 0;
  };

  return {
    add(draw: Thing, delay = 0) {
      things.push({ draw, start: performance.now() + delay });
      if (!request) request = requestAnimationFrame(frame);
    },
    stop() {
      cancelAnimationFrame(request);
      canvas.width = 0; // wipes what it stopped halfway
    },
  };
}

const FRAME_MS = 90;

const burst =
  (firework: Firework, x: number, y: number, scale: number): Thing =>
  (ctx, age) => {
    const frame = firework[Math.floor(age / FRAME_MS)];
    if (!frame) return false;
    const { image } = frame;
    const left = x - frame.x * scale;
    const top = y - frame.y * scale;
    ctx.drawImage(image, left, top, image.width * scale, image.height * scale);
    return true;
  };

const PIXEL = 2; // the size of a sparkle's pixels, and the grid they move on
// Like a real spark: white hot at first, then cooling through yellow and orange to red.
const SPARKLE_COLOURS = ['#ffffff', '#fff3b0', '#ffd83d', '#ff9f1c', '#ff5a1f', '#e0261b'];

// A tiny star of five pixels that flies off, shrinks to one and fades.
function sparkle(x: number, y: number): Thing {
  const angle = Math.random() * Math.PI * 2;
  const speed = 25 + Math.random() * 55; // pixels a second
  const life = 350 + Math.random() * 350;
  return (ctx, age) => {
    const left = 1 - age / life;
    if (left <= 0) return false;
    const seconds = age / 1000;
    const snap = (value: number) => Math.round(value / PIXEL) * PIXEL;
    const atX = snap(x + Math.cos(angle) * speed * seconds);
    const atY = snap(y + Math.sin(angle) * speed * seconds + 60 * seconds * seconds); // it falls a bit
    ctx.globalAlpha = Math.min(left * 5, 1);
    ctx.fillStyle = SPARKLE_COLOURS[Math.floor((1 - left) * SPARKLE_COLOURS.length)];
    ctx.fillRect(atX, atY, PIXEL, PIXEL);
    if (left > 0.6) {
      ctx.fillRect(atX - PIXEL, atY, PIXEL * 3, PIXEL);
      ctx.fillRect(atX, atY - PIXEL, PIXEL, PIXEL * 3);
    }
    ctx.globalAlpha = 1;
    return true;
  };
}

const pick = <T>(list: T[]): T => list[Math.floor(Math.random() * list.length)];

// The title bar: one to three small bursts, a few quiet seconds, and again. Returns the function
// that ends it.
export function playSky(canvas: HTMLCanvasElement, fireworks: Firework[]) {
  const stage = createStage(canvas);
  let timer = 0;
  const launch = () => {
    const count = 1 + Math.floor(Math.random() * 3);
    for (let i = 0; i < count; i++) {
      const x = canvas.clientWidth * (0.04 + Math.random() * 0.92);
      const y = canvas.clientHeight * (0.35 + Math.random() * 0.3);
      stage.add(burst(pick(fireworks), x, y, 0.5), i * (250 + Math.random() * 350));
    }
    timer = window.setTimeout(launch, 4500 + Math.random() * 3500);
  };
  timer = window.setTimeout(launch, 1000);
  return () => {
    clearTimeout(timer);
    stage.stop();
  };
}

const TRAIL_MS = 1000; // how long sparkles fly from the mouse after a click
const SPARKLE_EVERY = 28; // ms
const HOVER_REST = 200; // ms on a price before it sparks, so passing over a list does nothing
const HOVER_QUIET = 10_000; // ms until a price may spark again

// What a click is meant for; anywhere else is an empty spot.
const CONTROLS =
  'button, a, input, select, textarea, label, summary, [tabindex], [role="button"], dialog, svg';
const PRICES = '.price, .lowest strong';

// Little surprises at the mouse: a mini firework on an empty spot with a short trail after it, and
// now and then a tiny burst beside a price. The canvas lets every click through. Returns the
// function that ends it.
export function playMouse(canvas: HTMLCanvasElement, fireworks: Firework[]) {
  const stage = createStage(canvas);
  const events = new AbortController();
  const { signal } = events;
  const mouse = { x: 0, y: 0 };
  let trailUntil = 0;
  let trailing = false;
  let resting = 0;
  let quietUntil = 0;

  // Follows the mouse, and keeps sparkling where it rests.
  const trail = (): Thing => {
    let sparkles = 0;
    return (_, age) => {
      for (; sparkles * SPARKLE_EVERY < age; sparkles++) stage.add(sparkle(mouse.x, mouse.y));
      trailing = performance.now() < trailUntil;
      return trailing;
    };
  };

  const onMove = (event: MouseEvent) => {
    mouse.x = event.clientX;
    mouse.y = event.clientY;
  };

  const onClick = (event: MouseEvent) => {
    const target = event.target as Element;
    if (target.closest(CONTROLS) || getComputedStyle(target).cursor === 'pointer') return;
    if (!window.getSelection()?.isCollapsed) return; // selecting text
    onMove(event);
    stage.add(burst(pick(fireworks), mouse.x, mouse.y, 0.75));
    trailUntil = performance.now() + TRAIL_MS;
    if (!trailing) stage.add(trail()); // a second click only makes it last longer
    trailing = true;
  };

  const onOver = (event: PointerEvent) => {
    clearTimeout(resting);
    const price = (event.target as Element).closest(PRICES);
    if (!price || performance.now() < quietUntil) return;
    resting = window.setTimeout(() => {
      quietUntil = performance.now() + HOVER_QUIET;
      // At the corner, so the figures stay readable.
      const { right, top } = price.getBoundingClientRect();
      stage.add(burst(pick(fireworks), right + 18, top, 0.4));
    }, HOVER_REST);
  };

  document.addEventListener('click', onClick, { signal });
  document.addEventListener('pointermove', onMove, { signal });
  document.addEventListener('pointerover', onOver, { signal });
  return () => {
    events.abort();
    clearTimeout(resting);
    stage.stop();
  };
}
