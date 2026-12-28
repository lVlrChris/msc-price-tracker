import { drawSprite, type Sprite } from './art';
import type { Draw } from './run-canvas';

// The game's "Happy New Year" weather: lanterns and coins drifting down. `density` is how many
// there are for each pixel of width.
export function createWeather(sprites: Sprite[], density: number, scale = 1): Draw {
  const drops = Array.from({ length: 60 }, (_, i) => ({
    sprite: sprites[i % sprites.length],
    x: Math.random(),
    y: Math.random(), // from just above the top (0) to just below the bottom (1)
    speed: 22 + Math.random() * 16, // pixels a second
    sway: Math.random() * 6,
  }));
  let time = 0;

  return (ctx, width, height, dt) => {
    time += dt;
    const room = 40 * scale;
    for (const drop of drops.slice(0, Math.ceil(width * density))) {
      drop.y += (drop.speed * scale * dt) / (height + room);
      if (drop.y > 1) {
        drop.y = 0;
        drop.x = Math.random();
      }
      const x = drop.x * width + Math.sin(time + drop.sway) * 8 * scale;
      drawSprite(ctx, drop.sprite, x, drop.y * (height + room) - room / 2, { scale });
    }
  };
}
