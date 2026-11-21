import { and, asc, eq, inArray } from 'drizzle-orm';
import { Worker } from 'node:worker_threads';
import type { GridRead, GridResult, RgbaImage } from '../shared/types.js';
import { getDb } from './db.js';
import type {
  IconWorkerData,
  GridJob,
  Ready,
  ShopIconsJob,
  ShopIconsResult,
} from './icon-worker.js';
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

// Positions on screen: 5 columns by 6 rows.
const isSlotList = (value: unknown): value is number[] =>
  Array.isArray(value) && value.every((slot) => Number.isInteger(slot) && slot >= 0 && slot < 30);

// Far more than a tab holds: only there to keep a wrong number out of the database.
const MAX_FIRST_SLOT = 500;
const isFirstSlot = (value: unknown): value is number =>
  Number.isInteger(value) &&
  (value as number) >= 0 &&
  (value as number) <= MAX_FIRST_SLOT &&
  (value as number) % 5 === 0;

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
    isFirstSlot(read.firstSlot) &&
    typeof read.storageNumbers === 'boolean' &&
    (tooltip === null ||
      (typeof tooltip === 'object' && isRgbaImage(tooltip.title) && isSlotList(tooltip.slots)))
  );
}

type JobResult = { slot: number; reading: SlotReading; picture: RgbaImage }[];
type Reply = { id: number; results?: unknown; error?: string };
type Job = Omit<GridJob, 'id'> | Omit<ShopIconsJob, 'id'>;

// One worker for the app's whole run, started by the first read. It takes a few seconds to load
// the icons; grid reads wait for that in its message queue, shop rows don't (see shopIcons).
function createIconWorker(cacheDir: string) {
  let worker: Worker | null = null;
  let starting: Promise<Worker> | null = null;
  let ready = false; // the worker has loaded its icons
  let nextId = 0;
  const waiting = new Map<number, { resolve: (r: unknown) => void; reject: (e: Error) => void }>();

  // New icons arrived: the next read starts a worker that loads them, once nothing is waiting.
  let stale = false;

  const failAll = (error: Error) => {
    for (const { reject } of waiting.values()) reject(error);
    waiting.clear();
    worker = null; // the next read starts a new one
    ready = false;
  };

  async function start(): Promise<Worker> {
    const known: IconItem[] = await getDb()
      .select({ id: items.id, name: items.name, category: items.category })
      .from(items);
    const workerData: IconWorkerData = { cacheDir, items: known };
    const started = new Worker(new URL('./icon-worker.js', import.meta.url), { workerData });
    started.on('message', (reply: Reply | Ready) => {
      if (reply === 'ready') {
        if (started === worker) ready = true;
        return;
      }
      const { id, results, error } = reply;
      const job = waiting.get(id);
      waiting.delete(id);
      if (results) job?.resolve(results);
      else job?.reject(new Error(error ?? 'The icon worker gave no answer'));
    });
    started.on('error', failAll);
    return started;
  }

  // The running worker, starting one if needed. Two reads at once share one start.
  function running(): Promise<Worker> {
    if (stale && worker && waiting.size === 0) {
      void worker.terminate();
      worker = null;
      ready = false;
      stale = false;
    }
    if (worker) return Promise.resolve(worker);
    starting ??= start().then(
      (started) => {
        worker = started;
        starting = null;
        return started;
      },
      (error: unknown) => {
        starting = null;
        throw error;
      },
    );
    return starting;
  }

  async function post<T>(job: Job): Promise<T> {
    const target = await running();
    const id = nextId++;
    return new Promise<T>((resolve, reject) => {
      waiting.set(id, { resolve: (r) => resolve(r as T), reject });
      target.postMessage({ ...job, id });
    });
  }

  const read = (job: Omit<GridJob, 'id'>) => post<JobResult>(job);

  // Null while the icons are still loading, instead of waiting: the scan shows a shop as soon
  // as OCR has read it, and those seconds would hold up every row. Rows read meanwhile go by
  // their name alone, as they did before icons were used.
  async function shopIcons(
    strip: RgbaImage,
    slots: number[],
  ): Promise<Map<number, number[]> | null> {
    if (!ready || stale) {
      running().catch((err: unknown) => console.error('Starting the icon worker failed:', err));
      return null;
    }
    const results = await post<ShopIconsResult>({ kind: 'shopIcons', strip, slots });
    return new Map(results);
  }

  return { read, shopIcons, reload: () => (stale = true) };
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
  const slots = read.tooltip.slots
    .map((position) => read.firstSlot + position)
    .filter((slot) => stored.get(slot)?.state === 'shared');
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
      for (const { slot: position, reading, picture } of results) {
        const slot = read.firstSlot + position; // results come by position on screen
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
    const slots = results.flatMap(({ slot, reading: { match, quantity } }) =>
      match.kind === 'empty'
        ? []
        : [
            {
              slot,
              item: match.kind === 'item' ? match.item.name : null,
              shared: match.kind === 'shared',
              quantity,
              items:
                match.kind === 'item' ? [match.item] : match.kind === 'shared' ? match.items : [],
            },
          ],
    );
    return { changed, named: hovered?.name ?? null, slots };
  }

  return { readGrid, readShopIcons: icons.shopIcons, reloadIcons: icons.reload };
}
