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

const FRAME_TIME = 0.09; // seconds
const LAUNCHING = 6; // seconds new ones keep coming; the last has faded about a second later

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

type Burst = { firework: Firework; x: number; y: number; scale: number; start: number };

// Plays the show once over the canvas. Returns the function that ends it early.
export function playFireworks(canvas: HTMLCanvasElement, fireworks: Firework[], done: () => void) {
  const ctx = canvas.getContext('2d')!;
  let bursts: Burst[] = [];
  let nextBurst = 0;
  let begin: number | null = null;

  const draw = (now: number) => {
    begin ??= now;
    const time = (now - begin) / 1000;

    if (time >= nextBurst && time < LAUNCHING) {
      bursts.push({
        firework: fireworks[Math.floor(Math.random() * fireworks.length)],
        x: 0.06 + Math.random() * 0.88,
        y: 0.12 + Math.random() * 0.6,
        scale: Math.random() < 0.6 ? 2 : 1, // whole steps keep the game's pixels sharp
        start: time,
      });
      nextBurst = time + 0.06 + Math.random() * 0.14;
    }
    const frameOf = (burst: Burst) => Math.floor((time - burst.start) / FRAME_TIME);
    bursts = bursts.filter((burst) => frameOf(burst) < burst.firework.length);

    // Setting the size also wipes the canvas, and follows the window when it's resized.
    canvas.width = canvas.clientWidth;
    canvas.height = canvas.clientHeight;
    ctx.imageSmoothingEnabled = false;
    for (const burst of bursts) {
      const { image, x, y } = burst.firework[frameOf(burst)];
      const { scale } = burst;
      ctx.drawImage(
        image,
        Math.round(burst.x * canvas.width) - x * scale,
        Math.round(burst.y * canvas.height) - y * scale,
        image.width * scale,
        image.height * scale,
      );
    }

    if (time >= LAUNCHING && bursts.length === 0) done();
    else request = requestAnimationFrame(draw);
  };
  let request = requestAnimationFrame(draw);
  return () => cancelAnimationFrame(request);
}
