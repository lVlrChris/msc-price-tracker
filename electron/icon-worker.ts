import fs from 'node:fs';
import path from 'node:path';
import { parentPort, workerData } from 'node:worker_threads';
import { PNG } from 'pngjs';
import type { RgbaImage } from '../shared/types.js';
import { readGridSlots, slotPicture, type ReadingCache } from './grid-reading.js';
import { buildCandidates, forCategory, type Candidate, type IconItem } from './icon-matching.js';

// Reads grids on its own thread: decoding every icon takes seconds, and matching a whole grid can
// too, which would freeze the app's windows if it ran in the main process.

export type IconWorkerData = { cacheDir: string; items: IconItem[] };

export type GridJob = {
  id: number;
  image: RgbaImage;
  slots: number[];
  storageNumbers: boolean;
  category: string | null; // null: any item, for storage's one tab
};

const END_OF_PNG = Buffer.from('IEND');

// Icons as cached. maplestory.io adds a notice after the end of each PNG, which pngjs refuses.
function loadIcon(cacheDir: string, item: IconItem): { item: IconItem; image: RgbaImage } | null {
  const file = path.join(cacheDir, `${item.id}.png`);
  if (!fs.existsSync(file)) return null;
  const raw = fs.readFileSync(file);
  const { width, height, data } = PNG.sync.read(raw.subarray(0, raw.indexOf(END_OF_PNG) + 8));
  return { item, image: { width, height, data } };
}

const { cacheDir, items } = workerData as IconWorkerData;
const candidates = buildCandidates(
  items.flatMap((item) => {
    try {
      const icon = loadIcon(cacheDir, item);
      return icon ? [icon] : [];
    } catch {
      return []; // a broken file only means this item can't be recognised
    }
  }),
);
const byCategory = new Map<string, Candidate[]>();
const cache: ReadingCache = new Map();

function poolFor(category: string | null): Candidate[] {
  if (category === null) return candidates;
  let pool = byCategory.get(category);
  if (!pool) {
    pool = forCategory(candidates, category);
    byCategory.set(category, pool);
  }
  return pool;
}

parentPort!.on('message', ({ id, image, slots, storageNumbers, category }: GridJob) => {
  try {
    const readings = readGridSlots(
      {
        image,
        slots,
        storageNumbers,
        candidates: poolFor(category),
        cacheScope: category ?? 'all',
      },
      cache,
    );
    const results = [...readings].map(([slot, reading]) => ({
      slot,
      reading,
      picture: slotPicture(image, slot),
    }));
    parentPort!.postMessage({ id, results });
  } catch (err) {
    parentPort!.postMessage({ id, error: err instanceof Error ? err.message : String(err) });
  }
});
