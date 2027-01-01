import { z } from 'zod';
import type {
  CraftPlanBody,
  InventoryTabBody,
  PriceFixBody,
  ShopListBody,
  SyncDocument,
  SyncEnvelope,
  SyncKind,
  TrainingBody,
  VisitBody,
  WatchlistBody,
} from '../../shared/sync.js';

// Checks a document from another device before it's saved. The service passes bodies on without
// looking at them, so this is the only check there is. `satisfies` holds each one to the shape in
// shared/sync.d.ts.

const id = z.number().int().nonnegative();
const count = z.number().int().nonnegative();
const time = z.iso.datetime();

const shopList = z.object({
  quantity: count,
  bundle: count,
  price: count.nullable(),
  addedAt: time,
}) satisfies z.ZodType<ShopListBody>;

const inventoryTab = z.object({
  readAt: time.nullable(),
  slots: z.array(
    z.object({
      slot: count,
      state: z.string(),
      itemId: id.nullable(),
      sharedIds: z.array(id),
      quantity: count.nullable(),
      pixelsKey: z.string(),
      picture: z.string(),
      seenAt: time,
    }),
  ),
}) satisfies z.ZodType<InventoryTabBody>;

const visit = z.object({
  scan: z.object({
    uid: z.guid(),
    startedAt: time,
    endedAt: time,
    sourceWindow: z.string().nullable(),
  }),
  shopTitle: z.string(),
  sellerName: z.string(),
  startedAt: time,
  lastSeenAt: time,
  mapId: id.nullable(),
  mapNameRaw: z.string().nullable(),
  channel: z.number().int().nullable(),
  snapshots: z.array(
    z.object({
      capturedAt: time,
      imageHash: z.string(),
      prices: z.array(
        z.object({
          slot: count,
          name: z.string(),
          truncated: z.boolean(),
          bundle: count.nullable(),
          price: count.nullable(),
          rawPrice: z.string(),
          confidence: z.number().int(),
          soldOut: z.boolean(),
          itemId: id.nullable(),
          itemSource: z.string().nullable(),
          priceSource: z.string(),
          excludedAt: time.nullable(),
        }),
      ),
    }),
  ),
}) satisfies z.ZodType<VisitBody>;

const priceFix = z.object({
  visitUid: z.guid(),
  snapshot: count,
  row: count,
  at: time,
  fix: z.discriminatedUnion('kind', [
    z.object({ kind: z.literal('price'), price: count, bundle: count }),
    z.object({ kind: z.literal('excluded'), excluded: z.boolean() }),
  ]),
}) satisfies z.ZodType<PriceFixBody>;

const watch = z.object({
  targetPrice: count.nullable(),
  note: z.string().nullable(),
  addedAt: time,
}) satisfies z.ZodType<WatchlistBody>;

const recipe = z.object({ professionId: count, tier: count, index: count, itemId: id });
const craftPlan = z.object({
  entries: z.array(z.object({ recipe, times: z.number().int().positive(), additive: z.boolean() })),
  craftItself: z.array(z.object({ itemId: id, recipe })),
}) satisfies z.ZodType<CraftPlanBody>;

const trainingItems = z.array(z.object({ name: z.string(), itemId: id.nullable(), count }));
const training = z.object({
  mapId: id.nullable(),
  mapNameRaw: z.string().nullable(),
  startedAt: time,
  endedAt: time,
  expGained: count,
  levelsGained: count,
  deaths: count,
  expLost: count,
  mesosGained: count.nullable(),
  readings: z.array(z.tuple([time, count, count, count.nullable()])),
  loot: trainingItems,
  used: trainingItems.nullable(),
}) satisfies z.ZodType<TrainingBody>;

const itemId = z.string().regex(/^\d{1,9}$/);
const ownerAndTab = z.string().regex(/^[^/]+\/.+$/);

// The newest format of each kind this version of the app knows.
const KNOWN: Record<SyncKind, { format: number; key: z.ZodType; body: z.ZodType }> = {
  'shop-list': { format: 1, key: itemId, body: shopList },
  'inventory-tab': { format: 1, key: ownerAndTab, body: inventoryTab },
  watchlist: { format: 1, key: itemId, body: watch },
  'craft-plan': { format: 1, key: z.literal('plan'), body: craftPlan },
  visit: { format: 1, key: z.guid(), body: visit },
  'price-fix': { format: 1, key: z.guid(), body: priceFix },
  training: { format: 1, key: z.guid(), body: training },
};

export type Checked =
  | { ok: true; document: SyncDocument }
  // 'newer-format': from a newer app, so this one has to be updated first.
  | { ok: false; why: 'newer-format' | 'unreadable'; details: string };

export function checkDocument(kind: SyncKind, envelope: SyncEnvelope): Checked {
  const known = KNOWN[kind];
  const refuse = (why: 'newer-format' | 'unreadable', details: string) =>
    ({ ok: false, why, details: `${kind} ${envelope.key}: ${details}` }) as const;
  if (envelope.format > known.format) return refuse('newer-format', `format ${envelope.format}`);

  const checked = z
    .object({
      kind: z.literal(kind),
      key: known.key,
      format: z.literal(known.format),
      changedAt: time,
      body: known.body.nullable(),
    })
    .safeParse(envelope);
  if (checked.success) return { ok: true, document: checked.data as SyncDocument };
  const [{ path, message }] = checked.error.issues;
  return refuse('unreadable', `${path.join('.')}: ${message}`);
}
