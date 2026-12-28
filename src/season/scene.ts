import { drawSprite, frameAt, type Monster, type SceneArt } from './art';
import { createWeather } from './weather';
import type { Draw } from './run-canvas';

// The strip at the window's foot: a slice of Happyville at the game's own size, with monsters
// wandering through the snow.

const FLOOR = 20; // how much ground shows under their feet
const TOWN_FLOOR = 513; // where the snow's surface is in the town's picture
const TOWN_EDGE = 40; // its ground starts and ends this far in from the picture's sides
const SPEED = 45; // pixels a second

type Walker = {
  monster: Monster;
  x: number; // share of the width
  home: number;
  moving: boolean;
  right: boolean;
  time: number; // milliseconds into what it's doing
  until: number;
};

function createWalkers(monsters: Monster[]): Walker[] {
  return monsters.map((monster, i) => {
    const home = (i + 0.5) / monsters.length;
    const until = 500 + Math.random() * 3000;
    return { monster, x: home, home, moving: false, right: i % 2 === 0, time: i * 90, until };
  });
}

// Stand a while, walk a while. Each stays near its own spot, so they never bunch up.
function step(walker: Walker, width: number, dt: number) {
  walker.time += dt * 1000;
  if (walker.moving) walker.x += ((walker.right ? 1 : -1) * SPEED * dt) / width;
  if (walker.time < walker.until) return;
  walker.moving = !walker.moving;
  walker.time = 0;
  if (walker.moving) {
    walker.right = walker.x < walker.home;
    // Whole rounds of the walk, so a hop always lands.
    walker.until = walker.monster.move.ms * (2 + Math.floor(Math.random() * 4));
  } else {
    walker.until = 1500 + Math.random() * 4000;
  }
}

export function createScene(art: SceneArt): Draw {
  const walkers = createWalkers(art.monsters);
  const weather = createWeather(art.weather, 0.006);

  return (ctx, width, height, dt) => {
    const floor = height - FLOOR;
    const span = art.town.width - TOWN_EDGE * 2;
    for (let x = 0; x < width; x += span) {
      ctx.drawImage(art.town, TOWN_EDGE, TOWN_FLOOR - floor, span, height, x, 0, span, height);
    }
    for (const walker of walkers) {
      step(walker, width, dt);
      const { monster, moving, right, time, x } = walker;
      const sprite = frameAt(moving ? monster.move : monster.stand, time, true);
      // The game draws every monster facing left.
      if (sprite) drawSprite(ctx, sprite, x * width, floor, { flip: right });
    }
    weather(ctx, width, floor - 24, dt); // gone by the time it would touch the snow
  };
}
