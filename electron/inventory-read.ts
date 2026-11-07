import { and, asc, eq, inArray } from 'drizzle-orm';
import { Worker } from 'node:worker_threads';
import type { GridRead, GridResult, RgbaImage } from '../shared/types.js';
import { getDb } from './db.js';
import type { IconWorkerData, GridJob } from './icon-worker.js';
import type { IconItem } from './icon-matching.js';
import {
  nextSlot,
  settleHover,
  type HoverCandidate,
  type SlotReading,
  type StoredSlot,
} from './inventory-slots.js';
import { readTooltipTitle } from './ocr.js';
import { isRgbaImage, toNativeImage } from './rgba-image.js';
import { inventorySlots, inventoryTabs, items } from './schema.js';

// Inventory tabs hold one category of item, storage's one tab anything.
const CATEGORIES: Record<string, string | null> = {
  Equip: 'Equip',
  Use: 'Use',
  'Set Up': 'Setup',
  Etc: 'Etc',
  All: null,
};

const isSlotList = (value: unknown): value is number[] =>
  Array.isArray(value) && value.every((slot) => Number.isInteger(slot) && slot >= 0 && slot < 30);

export function isGridRead(value: unknown): value is GridRead {
  if (typeof value !== 'object' || value === null) return false;
  const read = value as Record<string, unknown>;
  const tooltip = read.tooltip as Record<string, unknown> | null;
  return (
    (read.owner === 'character' || read.owner === 'storage') &&
    typeof read.tab === 'string' &&
    read.tab in CATEGORIES &&
    isRgbaImage(read.image) &&
    isSlotList(read.slots) &&
    typeof read.storageNumbers === 'boolean' &&
    (tooltip === null ||
      (typeof tooltip === 'object' && isRgbaImage(tooltip.title) && isSlotList(tooltip.slots)))
  );
}

type JobResult = { slot: number; reading: SlotReading; picture: RgbaImage }[];
type Reply = { id: number; results?: JobResult; error?: string };

// One worker for the app's whole run, started by the first read. It takes a few seconds to load
// the icons; reads wait for that in its message queue.
function createIconWorker(cacheDir: string) {
  let worker: Worker | null = null;
  let nextId = 0;
  const waiting = new Map<
    number,
    { resolve: (r: JobResult) => void; reject: (e: Error) => void }
  >();

  // New icons arrived: the next read starts a worker that loads them, once nothing is waiting.
  let stale = false;

  const failAll = (error: Error) => {
    for (const { reject } of waiting.values()) reject(error);
    waiting.clear();
    worker = null; // the next read starts a new one
  };

  async function start(): Promise<Worker> {
    const known: IconItem[] = await getDb()
      .select({ id: items.id, name: items.name, category: items.category })
      .from(items);
    const workerData: IconWorkerData = { cacheDir, items: known };
    const started = new Worker(new URL('./icon-worker.js', import.meta.url), { workerData });
    started.on('message', ({ id, results, error }: Reply) => {
      const job = waiting.get(id);
      waiting.delete(id);
      if (results) job?.resolve(results);
      else job?.reject(new Error(error ?? 'The icon worker gave no answer'));
    });
    started.on('error', failAll);
    return started;
  }

  async function read(job: Omit<GridJob, 'id'>): Promise<JobResult> {
    if (stale && worker && waiting.size === 0) {
      void worker.terminate();
      worker = null;
      stale = false;
    }
    worker ??= await start();
    const id = nextId++;
    const running = worker;
    return new Promise((resolve, reject) => {
      waiting.set(id, { resolve, reject });
      running.postMessage({ ...job, id });
    });
  }

  return { read, reload: () => (stale = true) };
}

// Every item, cheapest to fetch first: cash items are only for shop rows and storage.
export async function iconItemIds(): Promise<number[]> {
  const rows = await getDb()
    .select({ id: items.id })
    .from(items)
    .orderBy(asc(items.isCash), asc(items.id));
  return rows.map(({ id }) => id);
}

const toStored = (row: typeof inventorySlots.$inferSelect): StoredSlot => ({
  state: row.state as StoredSlot['state'],
  itemId: row.itemId,
  sharedIds: row.sharedIds,
  quantity: row.quantity,
  pixelsKey: row.pixelsKey,
});

// The tooltip's slot, among the ones sharing an icon, gets its name from the title.
async function nameHoveredSlot(
  read: GridRead,
  stored: Map<number, StoredSlot>,
): Promise<{ slot: number; itemId: number; name: string } | null> {
  if (!read.tooltip) return null;
  const slots = read.tooltip.slots.filter((slot) => stored.get(slot)?.state === 'shared');
  if (slots.length === 0) return null;

  const ids = slots.flatMap((slot) => stored.get(slot)!.sharedIds);
  const named = await getDb()
    .select({ id: items.id, name: items.name })
    .from(items)
    .where(inArray(items.id, ids));
  const nameOf = new Map(named.map(({ id, name }) => [id, name]));
  const candidates: HoverCandidate[] = slots.map((slot) => ({
    slot,
    names: new Map(stored.get(slot)!.sharedIds.map((id) => [nameOf.get(id) ?? '', id])),
  }));
  const title = await readTooltipTitle(toNativeImage(read.tooltip.title));
  const settled = settleHover(title, candidates);
  return settled && { ...settled, name: nameOf.get(settled.itemId) ?? '' };
}

export function createInventoryReader(cacheDir: string) {
  const icons = createIconWorker(cacheDir);
  const readIcons = icons.read;
  // What each slot last looked like when nothing fitted.
  const lastUnknown = new Map<string, string>();

  async function readGrid(read: GridRead): Promise<GridResult> {
    const { owner, tab } = read;
    const db = getDb();
    const inThisTab = and(eq(inventorySlots.owner, owner), eq(inventorySlots.tab, tab));

    const results = await readIcons({
      image: read.image,
      slots: read.slots,
      storageNumbers: read.storageNumbers,
      category: CATEGORIES[tab],
    });

    const rows = await db.select().from(inventorySlots).where(inThisTab);
    const stored = new Map(rows.map((row) => [row.slot, toStored(row)]));
    const now = new Date();
    let changed = 0;

    await db.transaction(async (tx) => {
      for (const { slot, reading, picture } of results) {
        const before = stored.get(slot) ?? null;
        const unknownKey = `${owner} ${tab} ${slot}`;
        const seenBefore = lastUnknown.get(unknownKey) === reading.pixelsKey;
        if (reading.match.kind === 'unknown') lastUnknown.set(unknownKey, reading.pixelsKey);
        else lastUnknown.delete(unknownKey);
        const after = nextSlot(before, reading, seenBefore);
        if (after === before) continue;
        changed++;
        const here = and(inThisTab, eq(inventorySlots.slot, slot));
        if (after === null) {
          stored.delete(slot);
          await tx.delete(inventorySlots).where(here);
          continue;
        }
        stored.set(slot, after);
        const values = { ...after, seenAt: now, picture: toNativeImage(picture).toDataURL() };
        await tx
          .insert(inventorySlots)
          .values({ owner, tab, slot, ...values })
          .onConflictDoUpdate({
            target: [inventorySlots.owner, inventorySlots.tab, inventorySlots.slot],
            set: values,
          });
      }
      if (results.length === 0) return; // only a tooltip: no slot was read
      await tx
        .insert(inventoryTabs)
        .values({ owner, tab, readAt: now })
        .onConflictDoUpdate({
          target: [inventoryTabs.owner, inventoryTabs.tab],
          set: { readAt: now },
        });
    });

    const hovered = await nameHoveredSlot(read, stored);
    if (hovered) {
      await db
        .update(inventorySlots)
        .set({ state: 'item', itemId: hovered.itemId, sharedIds: [] })
        .where(and(inThisTab, eq(inventorySlots.slot, hovered.slot)));
    }
    return { changed, named: hovered?.name ?? null };
  }

  return { readGrid, reloadIcons: icons.reload };
}
