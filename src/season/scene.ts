import { drawFireworks, launch, stepFireworks, type Fireworks } from './fireworks';
import type { Draw } from './pixel-canvas';
import {
  drawSprite,
  HAT,
  HAT_COLOURS,
  MUSHROOM,
  MUSHROOM_COLOURS,
  PINE,
  PINE_COLOURS,
} from './pixel-art';

// The strip at the window's foot: a snowy side-scroller map at night, with mushrooms in party
// hats and small fireworks behind them.

const GROUND = 7;
const HOP = 0.45; // seconds in the air

// Where things stand, as a share of the width. The sign has the left end to itself.
const PINES = [0.27, 0.62, 0.93];
const MUSHROOMS = [0.36, 0.5, 0.75, 0.84];

// The same number for the same place every time, so the ground doesn't shimmer.
const noise = (n: number) => {
  const s = Math.sin(n * 127.1) * 43758.5453;
  return s - Math.floor(s);
};

function drawBackdrop(ctx: CanvasRenderingContext2D, width: number, floor: number, time: number) {
  for (let i = 0; i < width / 14; i++) {
    const twinkle = Math.floor(time * 1.5 + noise(i) * 6) % 6 === 0;
    ctx.fillStyle = twinkle ? '#c9d6ff' : '#5d6a9e';
    ctx.fillRect(Math.floor(noise(i + 50) * width), Math.floor(noise(i + 90) * (floor - 8)), 1, 1);
  }
  ctx.fillStyle = '#232c52';
  for (let x = 0; x < width; x++) {
    const hill = Math.round(7 + Math.sin(x / 31) * 3 + Math.sin(x / 12.7) * 1.5);
    ctx.fillRect(x, floor - hill, 1, hill);
  }
}

function drawGround(ctx: CanvasRenderingContext2D, width: number, floor: number) {
  ctx.fillStyle = '#7a4a2a';
  ctx.fillRect(0, floor, width, GROUND);
  for (let x = 0; x < width; x++) {
    // Snow lying over the grass, hanging lower in places.
    const tuft = Math.floor(noise(Math.floor(x / 3)) * 3);
    ctx.fillStyle = '#4f9a48';
    ctx.fillRect(x, floor, 1, 3 + tuft);
    ctx.fillStyle = '#c5dbee';
    ctx.fillRect(x, floor, 1, 2 + tuft);
    ctx.fillStyle = '#f7fbff';
    ctx.fillRect(x, floor, 1, 1 + tuft);
    if (noise(x + 300) > 0.86) {
      ctx.fillStyle = '#5c3520';
      ctx.fillRect(x, floor + 5, 2, 1);
    }
  }
}

export function createScene(): Draw {
  const works: Fireworks = { rockets: [], sparks: [] };
  const mushrooms = MUSHROOMS.map((at, i) => ({ at, i, hop: -1 - i * 0.9 })); // below 0: waiting
  let time = 0;
  let nextLaunch = 0.4;

  return (ctx, width, height, dt) => {
    const floor = height - GROUND;
    time += dt;

    nextLaunch -= dt;
    if (nextLaunch <= 0) {
      const x = width * (0.25 + Math.random() * 0.7);
      launch(works, x, floor, 8 + Math.random() * 4, 7);
      nextLaunch = 1.6 + Math.random() * 2.4;
    }
    stepFireworks(works, dt);

    drawBackdrop(ctx, width, floor, time);
    drawFireworks(ctx, works, 1);
    for (const at of PINES) {
      drawSprite(ctx, PINE, PINE_COLOURS, Math.round(at * width), floor - PINE.length + 1);
    }
    drawGround(ctx, width, floor);

    for (const m of mushrooms) {
      m.hop += dt;
      if (m.hop > HOP) m.hop = -1.5 - Math.random() * 3;
      const up = m.hop > 0 ? Math.round(Math.sin((m.hop / HOP) * Math.PI) * 4) : 0;
      const x = Math.round(m.at * width);
      const y = floor + 1 - MUSHROOM.length - up;
      drawSprite(ctx, MUSHROOM, MUSHROOM_COLOURS[m.i % 3], x, y);
      drawSprite(ctx, HAT, HAT_COLOURS[m.i % 3], x + 5, y - 5);
    }
  };
}
