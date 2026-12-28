import fs from 'node:fs/promises';
import path from 'node:path';
import { mapleFetch } from './maplestory-api.js';

// The New Year's scene (src/season/) is drawn with the game's own art. Like the item icons, it is
// downloaded from maplestory.io the first time and kept in the app's data folder, so none of it
// is in this repo. The renderer asks for item-icon://season/<name>; only the names below exist.

const API = 'https://maplestory.io/api';

// What a name stands for: a picture maplestory.io draws, or one frame out of the game's files,
// which comes as JSON with the PNG inside.
type Source = { picture: string } | { frame: string };

const WEATHER = 'Map/MapHelper.img/weather';
const EFFECTS = 'MCW/1/Effect/BasicEff.img';

// Each pattern takes only the numbers that exist, so nothing else can be asked for.
const SOURCES: [RegExp, (...parts: string[]) => Source][] = [
  // Happyville, the snowy town. Classic World doesn't have it, so it comes from the older game.
  [/^town$/, () => ({ picture: 'GMS/83/map/209000000/render' })],
  [
    /^mob-(4|7|9|10|16)-(stand|move)-([0-6])$/,
    (mob, action, frame) => ({
      frame: `MCW/1/Mob/${mob.padStart(7, '0')}.img/${action}/${frame}`,
    }),
  ],
  // The falling lanterns and coins of the game's "Happy New Year" weather.
  [/^weather-([0-5])$/, (kind) => ({ frame: `GMS/83/${WEATHER}/happyNewyear/${kind}` })],
  [
    /^firework-([0-4])-(\d|10)$/,
    (colour, frame) => ({ frame: `MCW/1/${WEATHER}/squib/squib${colour}/${frame}` }),
  ],
  [/^level-up-(1?\d|20)$/, (frame) => ({ frame: `${EFFECTS}/LevelUp/${frame}` })],
  // The digits of a critical hit.
  [/^digit-(\d)$/, (digit) => ({ frame: `${EFFECTS}/NoCri1/${digit}` })],
];

function sourceOf(name: string): Source | null {
  for (const [pattern, source] of SOURCES) {
    const match = pattern.exec(name);
    if (match) return source(...match.slice(1));
  }
  return null;
}

// "item-icon://season/town" → "town". Null for anything that isn't in the list above.
export function seasonArtFromUrl(url: string): string | null {
  const name = /^item-icon:\/\/season\/([a-z0-9-]+)$/.exec(url)?.[1];
  return name !== undefined && sourceOf(name) ? name : null;
}

const PNG_START = Buffer.from([0x89, 0x50, 0x4e, 0x47]);

export function createSeasonArt(cacheDir: string, fetchArt: typeof fetch = mapleFetch) {
  // One promise per picture on its way, so two requests for it share one download.
  const pending = new Map<string, Promise<Buffer | null>>();

  async function download(source: Source): Promise<Buffer | null> {
    const url = 'picture' in source ? `${API}/${source.picture}` : `${API}/wz/${source.frame}`;
    // A whole town takes maplestory.io a while to draw.
    const response = await fetchArt(url, { signal: AbortSignal.timeout(60_000) });
    if (!response.ok) return null;
    let png: Buffer;
    if ('picture' in source) {
      png = Buffer.from(await response.arrayBuffer());
    } else {
      const { value } = (await response.json()) as { value?: unknown };
      if (typeof value !== 'string') return null;
      png = Buffer.from(value, 'base64');
    }
    return png.subarray(0, 4).equals(PNG_START) ? png : null;
  }

  async function load(name: string): Promise<Buffer | null> {
    const file = path.join(cacheDir, `${name}.png`);
    try {
      return await fs.readFile(file);
    } catch {
      // Not cached yet.
    }
    const source = sourceOf(name);
    const png = source && (await download(source));
    if (png) {
      await fs.mkdir(cacheDir, { recursive: true });
      // A temporary name first, so a crash mid-write never leaves half a PNG behind.
      const temporary = `${file}.${process.pid}.tmp`;
      await fs.writeFile(temporary, png);
      await fs.rename(temporary, file);
    }
    return png;
  }

  return {
    get(name: string): Promise<Buffer | null> {
      let promise = pending.get(name);
      if (!promise) {
        promise = load(name).finally(() => pending.delete(name));
        pending.set(name, promise);
      }
      return promise;
    },
  };
}
