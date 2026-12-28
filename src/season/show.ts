import { drawCoin, drawFireworks, launch, stepFireworks, type Fireworks } from './fireworks';
import type { Draw } from './pixel-canvas';
import { drawBanner } from './pixel-art';

const LAUNCHING = 6; // seconds rockets keep going up
const LENGTH = 9; // until the last sparks are gone
const COIN_COUNT = 26;

// The fireworks over the whole window. Once the year has begun it's a level up, as in the game:
// "LEVEL UP!" in gold, with mesos raining down.
export function createShow(year: number, levelUp: boolean, onDone: () => void): Draw {
  const works: Fireworks = { rockets: [], sparks: [] };
  const coins = Array.from({ length: levelUp ? COIN_COUNT : 0 }, () => ({
    at: Math.random(),
    delay: Math.random() * 4,
    speed: 60 + Math.random() * 40,
    turn: Math.random() * 4,
  }));
  let time = 0;
  let nextLaunch = 0;
  let done = false;

  return (ctx, width, height, dt) => {
    time += dt;
    if (time >= LENGTH) {
      if (!done) onDone();
      done = true;
      return;
    }

    nextLaunch -= dt;
    if (nextLaunch <= 0 && time < LAUNCHING) {
      const x = width * (0.08 + Math.random() * 0.84);
      launch(works, x, height, height * (0.15 + Math.random() * 0.4), 22 + Math.random() * 10);
      nextLaunch = 0.25 + Math.random() * 0.4;
    }
    stepFireworks(works, dt);
    drawFireworks(ctx, works, 2);

    for (const coin of coins) {
      const y = (time - coin.delay) * coin.speed - 6;
      if (y > -6 && y < height) drawCoin(ctx, coin.at * width, y, coin.turn + time * 8);
    }

    // The banner rises into place, stays, and blinks out like the game's effects do.
    const leaving = time > LAUNCHING + 0.5;
    if (levelUp && time < LAUNCHING + 1.2 && !(leaving && Math.floor(time * 12) % 2)) {
      const rise = Math.round((1 - Math.min(time / 0.5, 1)) ** 3 * 24);
      const top = Math.round(height * 0.3) + rise;
      drawBanner(ctx, 'LEVEL UP!', width / 2, top, 3);
      drawBanner(ctx, `HAPPY ${year}`, width / 2, top + 30, 2);
    }
  };
}
