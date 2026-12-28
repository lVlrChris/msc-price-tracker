import fs from 'node:fs/promises';
import path from 'node:path';
import { mapleFetch } from './maplestory-api.js';

// The New Year's fireworks (src/season/) are the game's own. Like the item icons, they are
// downloaded from maplestory.io the first time and kept in the app's data folder, so none of them
// are in this repo. The renderer asks for item-icon://season/firework-<colour>-<frame>.

// The game's files as JSON, with each frame's PNG inside.
const SQUIBS = 'https://maplestory.io/api/wz/MCW/1/Map/MapHelper.img/weather/squib';

// How many frames each of the five colours has. The game ends each with an empty one, left out here.
const FRAMES = [11, 11, 10, 11, 9];

// "item-icon://season/firework-0-4" → "firework-0-4". Null for a frame that doesn't exist.
export function seasonArtFromUrl(url: string): string | null {
  const match = /^item-icon:\/\/season\/(firework-(\d)-(\d{1,2}))$/.exec(url);
  if (!match) return null;
  const [, name, colour, frame] = match;
  // Written back, "05" isn't "5": one name for each frame.
  const known = Number(frame) < (FRAMES[Number(colour)] ?? 0) && String(Number(frame)) === frame;
  return known ? name : null;
}

const PNG_START = Buffer.from([0x89, 0x50, 0x4e, 0x47]);

export function createSeasonArt(cacheDir: string, fetchArt: typeof fetch = mapleFetch) {
  // One promise per picture on its way, so two requests for it share one download.
  const pending = new Map<string, Promise<Buffer | null>>();

  async function download(name: string): Promise<Buffer | null> {
    const [, colour, frame] = name.split('-');
    const response = await fetchArt(`${SQUIBS}/squib${colour}/${frame}`, {
      // All of them are asked for at once, and maplestory.io gets at most five a second.
      signal: AbortSignal.timeout(60_000),
    });
    if (!response.ok) return null;
    const { value } = (await response.json()) as { value?: unknown };
    if (typeof value !== 'string') return null;
    const png = Buffer.from(value, 'base64');
    return png.subarray(0, 4).equals(PNG_START) ? png : null;
  }

  async function load(name: string): Promise<Buffer | null> {
    const file = path.join(cacheDir, `${name}.png`);
    try {
      return await fs.readFile(file);
    } catch {
      // Not cached yet.
    }
    const png = await download(name);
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
