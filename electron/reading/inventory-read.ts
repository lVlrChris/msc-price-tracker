import { and, asc, eq, inArray } from 'drizzle-orm';
import { Worker } from 'node:worker_threads';
import type { GridRead, GridResult, QuickSlot, RgbaImage, SlotHover } from '../../shared/types.js';
import { getDb } from '../db/db.js';
import type {
  IconWorkerData,
  GridJob,
  QuickSlotsJob,
  Ready,
  ShopIconsJob,
  ShopIconsResult,
} from './icon-worker.js';
import type { IconItem } from './icon-matching.js';
import {
  findFirstSlot,
  hoverBySlots,
  hoverInTab,
  movedFrom,
  MOVED,
  nextSlot,
  settleHover,
  type HoverCandidate,
  type SlotReading,
  type StoredSlot,
} from './inventory-slots.js';
import { readTooltipTitle } from './ocr.js';
import { isRgbaImage, toNativeImage } from '../game/rgba-image.js';
import { inventorySlots, inventoryTabs, items } from '../db/schema.js';

// Inventory tabs hold one category of item, storage's one tab anything.
const CATEGORIES: Record<string, string | null> = {
  Equip: 'Equip',
  Use: 'Use',
  'Set Up': 'Setup',
  Etc: 'Etc',
  All: null,
};

// Positions on screen: 5 columns by 6 rows.
const COLUMNS = 5;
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
    (read.firstSlot === null || isFirstSlot(read.firstSlot)) &&
    typeof read.storageNumbers === 'boolean' &&
    (tooltip === null ||
      (typeof tooltip === 'object' && isRgbaImage(tooltip.title) && isSlotList(tooltip.slots)))
  );
}

type JobResult = { slot: number; reading: SlotReading; picture: RgbaImage }[];
type Reply = { id: number; results?: unknown; error?: string };
type Job = Omit<GridJob, 'id'> | Omit<ShopIconsJob, 'id'> | Omit<QuickSlotsJob, 'id'>;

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

  const quickSlots = (pictures: RgbaImage[]) => post<QuickSlot[]>({ kind: 'quickSlots', pictures });

  return { read, shopIcons, quickSlots, reload: () => (stale = true) };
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

const possibleIds = (slot: StoredSlot): number[] =>
  slot.state === 'item' && slot.itemId !== null ? [slot.itemId] : slot.sharedIds;

// `slot` is null when only the whole tab told which item it is (hoverInTab).
type Hovered =
  | { kind: 'item'; slot: number | null; itemId: number; name: string }
  | Exclude<SlotHover, { kind: 'item' }>;

// The item under the tooltip, and its slot. The slots the cursor could be on settle it when they
// hold the same item; otherwise the title decides, as it always did for shared-icon slots, and if
// it fits none of them, any item in the tab (the game pushes a tooltip in from the window's edge,
// so its spot can point at other slots). When none can, why not: the selling view says so.
async function hoveredSlot(
  tooltip: NonNullable<GridRead['tooltip']>,
  firstSlot: number,
  stored: Map<number, StoredSlot>,
): Promise<Hovered> {
  const slots = tooltip.slots.map((position) => {
    const slot = firstSlot + position;
    return { slot, stored: stored.get(slot) };
  });
  const filled = slots.flatMap(({ slot, stored }) => (stored ? [{ slot, stored }] : []));
  const inTab = [...stored.entries()];
  const ids = [...new Set(inTab.flatMap(([, slot]) => possibleIds(slot)))];
  // Nothing known in the whole tab, so the title can't help: no OCR.
  if (ids.length === 0) return { kind: 'unread' };

  const named = await getDb()
    .select({ id: items.id, name: items.name })
    .from(items)
    .where(inArray(items.id, ids));
  const nameOf = new Map(named.map(({ id, name }) => [id, name]));
  const found = (slot: number | null, itemId: number): Hovered => ({
    kind: 'item',
    slot,
    itemId,
    name: nameOf.get(itemId) ?? '',
  });
  const candidate = (slot: number, stored: StoredSlot): HoverCandidate => ({
    slot,
    names: new Map(possibleIds(stored).map((id) => [nameOf.get(id) ?? '', id])),
  });

  const bySlots = hoverBySlots(slots);
  if (bySlots) return found(bySlots.slot, bySlots.itemId);
  const title = await readTooltipTitle(toNativeImage(tooltip.title));
  const byTitle = settleHover(
    title,
    filled.map(({ slot, stored }) => candidate(slot, stored)),
  );
  if (byTitle) return found(byTitle.slot, byTitle.itemId);
  const anywhere = hoverInTab(
    title,
    inTab.map(([slot, stored]) => candidate(slot, stored)),
  );
  if (anywhere !== null) return found(null, anywhere);
  // Under the cursor, nothing read yet: say that rather than blame the title.
  const underCursor = filled.some(({ stored }) => possibleIds(stored).length > 0);
  return underCursor ? { kind: 'no-match', title } : { kind: 'unread' };
}

export function createInventoryReader(cacheDir: string) {
  const icons = createIconWorker(cacheDir);
  const readIcons = icons.read;
  // What each slot last looked like when nothing fitted.
  const lastUnknown = new Map<string, string>();

  // The item, or those sharing its icon, that a slot showed.
  const iconIds = ({ match }: SlotReading): number[] =>
    match.kind === 'item'
      ? [match.item.id]
      : match.kind === 'shared'
        ? match.items.map(({ id }) => id)
        : [];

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
    const { firstSlot } = read;
    if (firstSlot === null) {
      const icons = results.map(({ slot, reading }) => ({ position: slot, ids: iconIds(reading) }));
      const foundAt = findFirstSlot(icons, stored, COLUMNS) ?? undefined;
      return { foundAt, changed: 0, named: null, slots: [], hover: null };
    }
    const now = new Date();
    let changed = 0;

    const planned = results.map(({ slot: position, reading, picture }) => {
      const slot = firstSlot + position; // results come by position on screen
      const before = stored.get(slot) ?? null;
      const unknownKey = `${owner} ${tab} ${slot}`;
      const seenBefore = lastUnknown.get(unknownKey) === reading.pixelsKey;
      if (reading.match.kind === 'unknown') lastUnknown.set(unknownKey, reading.pixelsKey);
      else lastUnknown.delete(unknownKey);
      const after = nextSlot(before, reading, seenBefore);
      return { slot, before, after, reading, picture, icon: iconIds(reading) };
    });
    // The items moved: names from tooltips aren't sure any more from there on. The slots in sight
    // are read afresh; the others are marked, and lose their name when they're next read.
    const from = movedFrom(planned);
    const unsure: number[] = [];
    if (from !== null) {
      for (const [slot, held] of stored) {
        if (slot < from || held.state !== 'item' || held.pixelsKey === MOVED) continue;
        const marked = { ...held, pixelsKey: MOVED };
        const seen = planned.find((plan) => plan.slot === slot);
        if (seen) {
          const after = nextSlot(marked, seen.reading, false);
          if (after !== marked) {
            seen.after = after;
            continue;
          }
        }
        stored.set(slot, marked);
        unsure.push(slot);
      }
    }

    await db.transaction(async (tx) => {
      if (unsure.length > 0) {
        await tx
          .update(inventorySlots)
          .set({ pixelsKey: MOVED })
          .where(and(inThisTab, inArray(inventorySlots.slot, unsure)));
      }
      for (const { slot, before, after, picture } of planned) {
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

    const hovered = read.tooltip ? await hoveredSlot(read.tooltip, firstSlot, stored) : null;
    // A shared-icon slot is settled for good: from now on it's that item.
    const named =
      hovered?.kind === 'item' &&
      hovered.slot !== null &&
      stored.get(hovered.slot)?.state === 'shared'
        ? { ...hovered, slot: hovered.slot }
        : null;
    if (named) {
      await db
        .update(inventorySlots)
        .set({ state: 'item', itemId: named.itemId, sharedIds: [] })
        .where(and(inThisTab, eq(inventorySlots.slot, named.slot)));
    }
    const hover: GridResult['hover'] =
      hovered?.kind === 'item'
        ? { kind: 'item', itemId: hovered.itemId, name: hovered.name }
        : hovered;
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
    const unplaced = hovered?.kind === 'item' && hovered.slot === null;
    return { changed, named: named?.name ?? null, slots, hover, unplaced };
  }

  return {
    readGrid,
    readShopIcons: icons.shopIcons,
    readQuickSlots: icons.quickSlots,
    reloadIcons: icons.reload,
  };
}
