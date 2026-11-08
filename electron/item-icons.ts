import fs from 'node:fs/promises';
import path from 'node:path';
import { mapleFetch } from './maplestory-api.js';

// The renderer shows an icon with <img src="item-icon://item/2000000">. The main process
// answers that request from a disk cache, downloading the icon from maplestory.io the
// first time. Nothing here imports Electron, so it can be unit-tested.
export const ICON_SCHEME = 'item-icon';

const iconUrl = (id: number) => `https://maplestory.io/api/MCW/1/item/${id}/icon`;

// Opening the lookup can ask for 20 icons at once; don't hit maplestory.io with all of them.
const MAX_DOWNLOADS = 4;

// "item-icon://item/2000000" → 2000000. Anything else → null. The id is in the path, not
// the host: Chromium reads an all-digit host as an IPv4 address (2000000 → 0.30.132.128).
export function iconIdFromUrl(url: string): number | null {
  const match = /^item-icon:\/\/item\/(\d{1,9})$/.exec(url);
  return match ? Number(match[1]) : null;
}

export type IconStore = { getIcon: (id: number) => Promise<Buffer | null> };

// Downloads every icon that isn't cached yet: recognising a slot needs all of them up front, and a
// fresh install has none. Two at a time, so icons you open meanwhile still get a download slot.
const BACKGROUND_DOWNLOADS = 2;

export async function fetchMissingIcons(
  store: IconStore,
  cacheDir: string,
  ids: number[],
): Promise<number> {
  const queue: number[] = [];
  for (const id of ids) {
    if (!(await isKnown(cacheDir, id))) queue.push(id);
  }
  let fetched = 0;
  await Promise.all(
    Array.from({ length: BACKGROUND_DOWNLOADS }, async () => {
      for (let id = queue.shift(); id !== undefined; id = queue.shift()) {
        if (await store.getIcon(id)) fetched++;
      }
    }),
  );
  return fetched;
}

// An icon maplestory.io doesn't have leaves a note in the cache, so the next start doesn't ask
// for it again: 170 of 7,361 items have none.
const missingNote = (cacheDir: string, id: number) => path.join(cacheDir, `${id}.missing`);

async function exists(file: string): Promise<boolean> {
  try {
    await fs.access(file);
    return true;
  } catch {
    return false;
  }
}

// Cached, or known not to exist.
async function isKnown(cacheDir: string, id: number): Promise<boolean> {
  return (
    (await exists(path.join(cacheDir, `${id}.png`))) || (await exists(missingNote(cacheDir, id)))
  );
}

export function createIconStore(cacheDir: string, fetchIcon: typeof fetch = mapleFetch): IconStore {
  // One promise per icon being fetched, so two requests for it share one download.
  const pending = new Map<number, Promise<Buffer | null>>();
  // Icons maplestory.io doesn't have (404): not asked for again, this run or the next.
  const missing = new Set<number>();
  let downloads = 0;
  const waiting: (() => void)[] = [];

  async function download(id: number): Promise<Buffer | null> {
    // Wait for a free slot. `while`, not `if`: another download may take the slot first.
    while (downloads >= MAX_DOWNLOADS) await new Promise<void>((resolve) => waiting.push(resolve));
    downloads++;
    try {
      const response = await fetchIcon(iconUrl(id), { signal: AbortSignal.timeout(15_000) });
      if (response.status === 404) {
        missing.add(id);
        await fs.mkdir(cacheDir, { recursive: true });
        await fs.writeFile(missingNote(cacheDir, id), '');
        return null;
      }
      if (!response.ok || response.headers.get('content-type') !== 'image/png') return null;
      return Buffer.from(await response.arrayBuffer());
    } finally {
      downloads--;
      waiting.shift()?.();
    }
  }

  async function load(id: number): Promise<Buffer | null> {
    const file = path.join(cacheDir, `${id}.png`);
    try {
      return await fs.readFile(file);
    } catch {
      // Not cached yet.
    }
    if (await exists(missingNote(cacheDir, id))) {
      missing.add(id);
      return null;
    }
    const icon = await download(id);
    if (icon) {
      await fs.mkdir(cacheDir, { recursive: true });
      // Write to a temporary name first, so a crash mid-write never leaves half a PNG behind.
      const temporary = `${file}.${process.pid}.tmp`;
      await fs.writeFile(temporary, icon);
      await fs.rename(temporary, file);
    }
    return icon;
  }

  return {
    getIcon(id) {
      if (missing.has(id)) return Promise.resolve(null);
      let promise = pending.get(id);
      if (!promise) {
        promise = load(id).finally(() => pending.delete(id));
        pending.set(id, promise);
      }
      return promise;
    },
  };
}
