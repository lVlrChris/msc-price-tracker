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

// Something playing its frames once, where x and y are pixels in the canvas.
type Sprite = { frames: Firework; x: number; y: number; scale: number; start: number };

const FRAME_MS = 90;

// Draws sprites on a canvas for as long as there are any, so an empty one costs nothing.
function createStage(canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext('2d')!;
  let sprites: Sprite[] = [];
  let request = 0;

  const draw = (now: number) => {
    // The size in real pixels, so it's sharp on a scaled display. Setting it wipes the canvas.
    canvas.width = canvas.clientWidth * devicePixelRatio;
    canvas.height = canvas.clientHeight * devicePixelRatio;
    ctx.scale(devicePixelRatio, devicePixelRatio);

    const frameOf = (sprite: Sprite) => Math.floor((now - sprite.start) / FRAME_MS);
    sprites = sprites.filter((sprite) => frameOf(sprite) < sprite.frames.length);
    for (const sprite of sprites) {
      const frame = sprite.frames[Math.max(frameOf(sprite), 0)];
      if (sprite.start > now) continue; // its turn is still to come
      const { image, x, y } = frame;
      const { scale } = sprite;
      const left = sprite.x - x * scale;
      const top = sprite.y - y * scale;
      ctx.drawImage(image, left, top, image.width * scale, image.height * scale);
    }
    request = sprites.length > 0 ? requestAnimationFrame(draw) : 0;
  };

  return {
    add(frames: Firework, x: number, y: number, scale: number, delay = 0) {
      sprites.push({ frames, x, y, scale, start: performance.now() + delay });
      if (!request) request = requestAnimationFrame(draw);
    },
    stop() {
      cancelAnimationFrame(request);
      canvas.width = 0; // wipes what it stopped halfway
    },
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
      stage.add(pick(fireworks), x, y, 0.5, i * (250 + Math.random() * 350));
    }
    timer = window.setTimeout(launch, 4500 + Math.random() * 3500);
  };
  timer = window.setTimeout(launch, 1000);
  return () => {
    clearTimeout(timer);
    stage.stop();
  };
}

const TRAIL_MS = 1000; // how long the mouse leaves sparkles after a click
const TRAIL_STEP = 12; // pixels between them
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
  // A firework's first frames backwards: a star that shrinks to a dot. Each shows twice as long,
  // or the trail would be gone before you see it.
  const sparkles = fireworks.map((frames) =>
    frames
      .filter(({ image }) => image.width < 30)
      .reverse()
      .flatMap((frame) => [frame, frame]),
  );
  const events = new AbortController();
  const { signal } = events;
  let trailUntil = 0;
  let last = { x: 0, y: 0 };
  let resting = 0;
  let quietUntil = 0;

  const onClick = (event: MouseEvent) => {
    const target = event.target as Element;
    if (target.closest(CONTROLS) || getComputedStyle(target).cursor === 'pointer') return;
    if (!window.getSelection()?.isCollapsed) return; // selecting text
    stage.add(pick(fireworks), event.clientX, event.clientY, 0.75);
    trailUntil = performance.now() + TRAIL_MS;
    last = { x: event.clientX, y: event.clientY };
  };

  const onMove = (event: PointerEvent) => {
    if (performance.now() > trailUntil) return;
    const { clientX: x, clientY: y } = event;
    if (Math.hypot(x - last.x, y - last.y) < TRAIL_STEP) return;
    last = { x, y };
    const loose = () => (Math.random() - 0.5) * 12;
    stage.add(pick(sparkles), x + loose(), y + loose(), 1);
  };

  const onOver = (event: PointerEvent) => {
    clearTimeout(resting);
    const price = (event.target as Element).closest(PRICES);
    if (!price || performance.now() < quietUntil) return;
    resting = window.setTimeout(() => {
      quietUntil = performance.now() + HOVER_QUIET;
      // At the corner, so the figures stay readable.
      const { right, top } = price.getBoundingClientRect();
      stage.add(pick(fireworks), right + 18, top, 0.4);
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
