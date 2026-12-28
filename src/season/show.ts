import { drawSprite, frameAt, type Animation, type ShowArt } from './art';
import type { Draw } from './run-canvas';
import { createWeather } from './weather';

const LAUNCHING = 6; // seconds new fireworks keep coming
const LENGTH = 7.5; // until the last one is gone
const LEVEL_UP_AT = 0.3;
const YEAR_AT = 1.6; // the year's digits pop up as LEVEL UP shows
const DIGIT_GAP = 0.12;

type Burst = { animation: Animation; x: number; y: number; ms: number; scale: number };

// The fireworks over the whole window, the game's own. Once the year has begun it's a level up:
// the game's effect, the year in critical hit digits, and the New Year weather.
export function createShow(art: ShowArt, year: number, levelUp: boolean, onDone: () => void): Draw {
  const weather = createWeather(art.weather, 0.012);
  let bursts: Burst[] = [];
  let time = 0;
  let nextBurst = 0;
  let done = false;

  return (ctx, width, height, dt) => {
    time += dt;
    if (time >= LENGTH) {
      if (!done) onDone();
      done = true;
      return;
    }

    nextBurst -= dt;
    if (nextBurst <= 0 && time < LAUNCHING) {
      bursts.push({
        animation: art.fireworks[Math.floor(Math.random() * art.fireworks.length)],
        x: width * (0.06 + Math.random() * 0.88),
        y: height * (0.1 + Math.random() * 0.55),
        ms: 0,
        scale: Math.random() < 0.6 ? 2 : 1,
      });
      nextBurst = 0.12 + Math.random() * 0.22;
    }
    for (const burst of bursts) {
      const sprite = frameAt(burst.animation, burst.ms, false);
      if (sprite) drawSprite(ctx, sprite, burst.x, burst.y, { scale: burst.scale });
      burst.ms += dt * 1000;
    }
    bursts = bursts.filter((burst) => burst.ms < burst.animation.ms);

    if (!levelUp) return;
    weather(ctx, width, height, dt);

    const feet = height * 0.72;
    const effect = frameAt(art.levelUp, (time - LEVEL_UP_AT) * 1000, false);
    if (effect && time > LEVEL_UP_AT) drawSprite(ctx, effect, width / 2, feet, { scale: 2 });

    ctx.globalAlpha = Math.min((LENGTH - time) / 0.4, 1); // the year fades as the show ends
    // Each digit drops in after the one before, overlapping a little as the game's do.
    [...String(year)].forEach((digit, i, all) => {
      const age = time - YEAR_AT - i * DIGIT_GAP;
      if (age < 0) return;
      const drop = (1 - Math.min(age / 0.18, 1)) ** 2 * 40;
      const x = width / 2 + (i - (all.length - 1) / 2) * 74;
      const y = feet - 60 - (i % 2) * 8 - drop;
      drawSprite(ctx, art.digits[Number(digit)], x, y, { scale: 2 });
    });
    ctx.globalAlpha = 1;
  };
}
