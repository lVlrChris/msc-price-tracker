import { relations } from 'drizzle-orm';
import {
  bigint,
  boolean,
  foreignKey,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  smallint,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';

// The database tables, described in TypeScript. Change this file, then run
// `npx drizzle-kit generate` to write the migration that brings the database in line.
// bigint columns use mode 'number': ids stay far below JavaScript's 2^53 limit.

// One scan = from pressing Start to pressing End.
export const scanSessions = pgTable('scan_sessions', {
  id: bigint({ mode: 'number' }).primaryKey().generatedAlwaysAsIdentity(),
  // The scan's id on every device: each device numbers its own scans from 1 (docs/sync-plan.md).
  uid: uuid().defaultRandom().notNull().unique(),
  startedAt: timestamp('started_at', { withTimezone: true }).defaultNow().notNull(),
  endedAt: timestamp('ended_at', { withTimezone: true }),
  sourceWindow: text('source_window'),
  settings: jsonb().default({}).notNull(),
});

// One visit = you opening one shop and scrolling through it. Captures of the same
// shop (same title + seller) shortly after each other belong to the same visit.
export const shopVisits = pgTable(
  'shop_visits',
  {
    id: bigint({ mode: 'number' }).primaryKey().generatedAlwaysAsIdentity(),
    uid: uuid().defaultRandom().notNull().unique(), // its id on every device, as a scan's
    sessionId: bigint('session_id', { mode: 'number' }).notNull(),
    shopTitle: text('shop_title').notNull(),
    sellerName: text('seller_name').notNull(),
    startedAt: timestamp('started_at', { withTimezone: true }).notNull(),
    lastSeenAt: timestamp('last_seen_at', { withTimezone: true }).notNull(),
    // Where the shop stood, so you can walk back to it. Null when it wasn't known: the
    // minimap was hidden, or the channel list hadn't been opened. A name that matched no
    // map keeps only map_name_raw. A function, because maps is defined further down.
    mapId: integer('map_id').references(() => maps.id, { onDelete: 'set null' }),
    mapNameRaw: text('map_name_raw'),
    channel: smallint(),
  },
  (table) => [
    index('shop_visits_session_id_idx').on(table.sessionId),
    foreignKey({
      columns: [table.sessionId],
      foreignColumns: [scanSessions.id],
      name: 'shop_visits_session_id_fkey',
    }).onDelete('cascade'),
  ],
);

// Where the game panel saw you, as it happened (src/game/place-log.ts). Rows are only ever added:
// electron/scan/place-log.ts works out from them which shops a channel read later belongs to.
// It stays on this device. No foreign key to maps: a log keeps what was read then.
export const placeLog = pgTable('place_log', {
  id: bigint({ mode: 'number' }).primaryKey().generatedAlwaysAsIdentity(),
  uid: uuid().defaultRandom().notNull().unique(), // its id on every device, should it ever sync
  at: timestamp({ withTimezone: true, precision: 3 }).notNull(), // when it happened in the game
  kind: text().notNull(), // start, map, channel or channel-unsure (PlaceEvent in shared/types.d.ts)
  mapId: integer('map_id'),
  mapNameRaw: text('map_name_raw'),
  channel: smallint(),
  format: smallint().default(1).notNull(), // so a later version can still read old rows
});

// One captured frame of a shop window.
// The session, shop title and seller come from the visit, so they aren't repeated here.
export const shopSnapshots = pgTable(
  'shop_snapshots',
  {
    id: bigint({ mode: 'number' }).primaryKey().generatedAlwaysAsIdentity(),
    visitId: bigint('visit_id', { mode: 'number' }).notNull(),
    capturedAt: timestamp('captured_at', { withTimezone: true }).defaultNow().notNull(),
    imageHash: text('image_hash').notNull(),
  },
  (table) => [
    index('shop_snapshots_visit_id_idx').on(table.visitId),
    foreignKey({
      columns: [table.visitId],
      foreignColumns: [shopVisits.id],
      name: 'shop_snapshots_visit_id_fkey',
    }).onDelete('cascade'),
  ],
);

// One listing row read from a snapshot.
export const priceRecords = pgTable(
  'price_records',
  {
    id: bigint({ mode: 'number' }).primaryKey().generatedAlwaysAsIdentity(),
    snapshotId: bigint('snapshot_id', { mode: 'number' }).notNull(),
    slot: smallint().notNull(),
    itemNameRaw: text('item_name_raw').notNull(),
    nameTruncated: boolean('name_truncated').notNull(),
    bundleSize: integer('bundle_size'),
    // mesos; null when OCR couldn't read the price line. bigint: a seller who never wants to sell
    // out (and lose the spot) asks 8,888,888,888, past integer's 2,147,483,647.
    price: bigint({ mode: 'number' }),
    rawPriceText: text('raw_price_text').notNull(),
    ocrConfidence: smallint('ocr_confidence').notNull(),
    soldOut: boolean('sold_out').default(false).notNull(),
    // The listing's item, from the item list: what every price, chart and watch goes by. The
    // name OCR read stays in item_name_raw, as evidence. Null: no item, and the listing goes by
    // its raw name, under Unidentified. A function, because items is defined further down.
    itemId: integer('item_id').references(() => items.id, { onDelete: 'set null' }),
    // Where item_id came from. 'exact', 'prefix', 'fuzzy': the name matched it that way
    // (name-matching.ts), and matching again can change it (rematchNames). 'tooltip': its hover
    // tooltip. 'icon': the row's icon narrowed the name to one item (row-identity.ts). Those two
    // name the item outright and are never matched again. 'disputed': the icon rules out the
    // item the name matched, so no item until a tooltip settles it. Null: nothing matched.
    itemSource: text('item_source', {
      enum: ['exact', 'prefix', 'fuzzy', 'tooltip', 'icon', 'disputed'],
    }),
    // 'manual' once you corrected the price or bundle by hand. What OCR read stays in
    // raw_price_text, so a correction is always told apart from the reading.
    priceSource: text('price_source', { enum: ['ocr', 'manual'] })
      .default('ocr')
      .notNull(),
    // When you left this reading out of the prices (a misread, a joke price). Null while
    // it counts. Kept, not deleted, so it can count again.
    excludedAt: timestamp('excluded_at', { withTimezone: true }),
  },
  (table) => [
    index('price_records_item_name_idx').on(table.itemNameRaw),
    index('price_records_item_id_idx').on(table.itemId),
    index('price_records_snapshot_id_idx').on(table.snapshotId),
    foreignKey({
      columns: [table.snapshotId],
      foreignColumns: [shopSnapshots.id],
      name: 'price_records_snapshot_id_fkey',
    }).onDelete('cascade'),
  ],
);

// Your fixes to what was read, as they were made (electron/prices/price-fixes.ts). Rows are only ever
// added; price_records has the outcome. No foreign key: a fix can arrive from another device before
// its visit does.
export const priceFixes = pgTable(
  'price_fixes',
  {
    uid: uuid().defaultRandom().primaryKey(),
    visitUid: uuid('visit_uid').notNull(),
    // Which price: its place in the visit, from 0, because its id differs per device.
    snapshotIndex: integer('snapshot_index').notNull(),
    rowIndex: integer('row_index').notNull(),
    at: timestamp({ withTimezone: true, precision: 3 }).notNull(),
    kind: text({ enum: ['price', 'excluded'] }).notNull(),
    price: bigint({ mode: 'number' }), // with bundle, for 'price'
    bundle: integer(),
    excluded: boolean(), // for 'excluded'; false: it counts again
  },
  (table) => [index('price_fixes_visit_uid_idx').on(table.visitUid)],
);

// Every item in the game, imported from maplestory.io (region MCW). The key is the game's
// own item ID, so it matches the icon URL: /api/MCW/1/item/{id}/icon.
export const items = pgTable(
  'items',
  {
    id: integer('id').primaryKey().notNull(),
    name: text('name').notNull(),
    category: text('category').notNull(), // Equip, Use, Setup, Etc, Cash
    isCash: boolean('is_cash').notNull(),
    // Mesos an NPC shop pays for one, from the item's own details (item-import.ts). 0: an NPC
    // pays nothing, or maplestory.io gives no price, as the game does then. Null: not fetched yet.
    npcPrice: integer('npc_price'),
  },
  (table) => [index('items_name_idx').on(table.name)],
);

// Every map in the game, imported from maplestory.io like the items, under the game's own
// map ID. Some maps share a street and name under several ids, so neither is unique.
export const maps = pgTable('maps', {
  id: integer('id').primaryKey().notNull(),
  name: text('name').notNull(),
  streetName: text('street_name').notNull(),
});

// One stay in one map while training (src/training/training.ts), saved once it gains EXP. ended_at is
// the last reading saved, so a session cut short by a crash still ends where its data does.
export const trainingSessions = pgTable(
  'training_sessions',
  {
    id: bigint({ mode: 'number' }).primaryKey().generatedAlwaysAsIdentity(),
    uid: uuid().defaultRandom().notNull().unique(), // the same on every device that has the session
    mapId: integer('map_id').references(() => maps.id, { onDelete: 'set null' }),
    mapNameRaw: text('map_name_raw'),
    startedAt: timestamp('started_at', { withTimezone: true }).notNull(),
    endedAt: timestamp('ended_at', { withTimezone: true }).notNull(),
    expGained: bigint('exp_gained', { mode: 'number' }).notNull(),
    levelsGained: smallint('levels_gained').notNull(),
    deaths: smallint().notNull(),
    expLost: bigint('exp_lost', { mode: 'number' }).notNull(),
    // From the messages at the bottom right of the game. Null: none were read.
    mesosGained: bigint('mesos_gained', { mode: 'number' }),
    // Whether the quick slots were read: without training_used rows, nothing was used then.
    usedRead: boolean('used_read').default(false).notNull(),
  },
  (table) => [index('training_sessions_map_idx').on(table.mapId)],
);

// The EXP bar each time it changed during a training session: what a session's numbers come
// from, kept so they can be worked out again. percent_hundredths: 56.08% is 5608.
export const expReadings = pgTable(
  'exp_readings',
  {
    sessionId: bigint('session_id', { mode: 'number' })
      .notNull()
      .references(() => trainingSessions.id, { onDelete: 'cascade' }),
    at: timestamp({ withTimezone: true }).notNull(),
    exp: bigint({ mode: 'number' }).notNull(),
    percentHundredths: smallint('percent_hundredths').notNull(),
    // Picked up in the session by then, for the graph. Null: no message had been read.
    mesos: bigint({ mode: 'number' }),
  },
  (table) => [primaryKey({ columns: [table.sessionId, table.at] })],
);

// What a training session picked up, a row per item, from the same messages. name is the item
// list's, or as it was read when it isn't on there (an event item, say); item_id is null then.
export const trainingLoot = pgTable(
  'training_loot',
  {
    sessionId: bigint('session_id', { mode: 'number' })
      .notNull()
      .references(() => trainingSessions.id, { onDelete: 'cascade' }),
    name: text().notNull(),
    itemId: integer('item_id').references(() => items.id, { onDelete: 'set null' }),
    count: integer().notNull(),
  },
  (table) => [primaryKey({ columns: [table.sessionId, table.name] })],
);

// What a training session used up (potions, food, pet food), a row per item, from the numbers in the
// quick slots going down. item_id is null when several items have the icon that was seen.
export const trainingUsed = pgTable(
  'training_used',
  {
    sessionId: bigint('session_id', { mode: 'number' })
      .notNull()
      .references(() => trainingSessions.id, { onDelete: 'cascade' }),
    name: text().notNull(),
    itemId: integer('item_id').references(() => items.id, { onDelete: 'set null' }),
    count: integer().notNull(),
  },
  (table) => [primaryKey({ columns: [table.sessionId, table.name] })],
);

export const watchlist = pgTable('watchlist', {
  itemId: integer('item_id')
    .primaryKey()
    .references(() => items.id, { onDelete: 'cascade' }),
  targetPrice: bigint('target_price', { mode: 'number' }),
  note: text('note'),
  addedAt: timestamp('added_at', { withTimezone: true }).defaultNow().notNull(),
});

// What each inventory and storage slot holds now: not a history. Reading a slot replaces its row.
// owner is 'character' or 'storage'; a second character would get an owner of its own.
export const inventorySlots = pgTable(
  'inventory_slots',
  {
    owner: text().notNull(),
    tab: text().notNull(), // Equip, Use, Set Up, Etc, or All for storage
    slot: smallint().notNull(),
    state: text().notNull(), // item, shared (one of sharedIds, same icon) or unknown
    itemId: integer('item_id').references(() => items.id, { onDelete: 'set null' }),
    sharedIds: jsonb('shared_ids').$type<number[]>().default([]).notNull(),
    quantity: integer(),
    pixelsKey: text('pixels_key').notNull(), // a name from a tooltip holds until this changes
    picture: text().notNull(), // the slot as captured, a PNG data URL, to check a match by eye
    seenAt: timestamp('seen_at', { withTimezone: true }).notNull(),
  },
  (table) => [primaryKey({ columns: [table.owner, table.tab, table.slot] })],
);

// When each tab was last read. An empty tab has no slots, but "read just now" still means something.
export const inventoryTabs = pgTable(
  'inventory_tabs',
  {
    owner: text().notNull(),
    tab: text().notNull(),
    readAt: timestamp('read_at', { withTimezone: true }).notNull(),
  },
  (table) => [primaryKey({ columns: [table.owner, table.tab] })],
);

// What you mean to put in your own shop. You type it into the game yourself: the app never does.
export const shopList = pgTable('shop_list', {
  itemId: integer('item_id')
    .primaryKey()
    .references(() => items.id, { onDelete: 'cascade' }),
  quantity: integer().notNull(), // items in all
  bundle: integer().default(1).notNull(), // items per bundle, as the game's To sell box asks
  // Per bundle. Null until you set one: an item nobody listed this week has no price to start at.
  price: bigint({ mode: 'number' }),
  addedAt: timestamp('added_at', { withTimezone: true }).defaultNow().notNull(),
});

// Every crafting recipe in the game's Crafting Journal, imported from maplestory.io
// (/api/MCW/1/craft/recipes). maplestory.io gives a recipe no id of its own: it's its
// profession, tier and place in that tier, so that's unique, and the id is ours.
export const recipes = pgTable(
  'recipes',
  {
    id: integer().primaryKey().generatedAlwaysAsIdentity(),
    professionId: smallint('profession_id').notNull(),
    profession: text().notNull(), // Smithing, Weaponcrafting, Tailoring, Woodcrafting, ...
    tier: smallint().notNull(), // the profession level it needs
    recipeIndex: smallint('recipe_index').notNull(),
    resultItemId: integer('result_item_id')
      .notNull()
      .references(() => items.id, { onDelete: 'cascade' }),
    resultCount: integer('result_count').notNull(), // Arrows for Bows: 500 per craft
    meso: integer().notNull(), // per craft; 0 when maplestory.io gives none
  },
  (table) => [
    uniqueIndex('recipes_profession_tier_index_idx').on(
      table.professionId,
      table.tier,
      table.recipeIndex,
    ),
  ],
);

// What one craft uses up. The journal's Additive (a catalyst) is one of them, flagged.
export const recipeIngredients = pgTable(
  'recipe_ingredients',
  {
    recipeId: integer('recipe_id')
      .notNull()
      .references(() => recipes.id, { onDelete: 'cascade' }),
    itemId: integer('item_id')
      .notNull()
      .references(() => items.id, { onDelete: 'cascade' }),
    count: integer().notNull(),
    additive: boolean().notNull(),
  },
  (table) => [primaryKey({ columns: [table.recipeId, table.itemId] })],
);

// The recipes you mean to craft, and how many times each, in the order you added them.
export const craftList = pgTable('craft_list', {
  recipeId: integer('recipe_id')
    .primaryKey()
    .references(() => recipes.id, { onDelete: 'cascade' }),
  times: integer().notNull(),
  position: smallint().notNull(),
  // Whether to use the journal's Additive (a catalyst). It's optional, so it's off until you tick it.
  additive: boolean().default(false).notNull(),
});

// Ingredients you'll craft yourself instead of getting them, and by which recipe (Processed
// Wood has four). It holds for the whole craft list, not per recipe.
export const craftItself = pgTable('craft_itself', {
  itemId: integer('item_id')
    .primaryKey()
    .references(() => items.id, { onDelete: 'cascade' }),
  recipeId: integer('recipe_id')
    .notNull()
    .references(() => recipes.id, { onDelete: 'cascade' }),
});

// Sync between devices (docs/sync-plan.md, electron/sync/). A row per kind of document this device
// syncs: no rows, no sync.
export const syncState = pgTable('sync_state', {
  kind: text().primaryKey(), // shop-list, visit, training, ... (SyncKind in shared/sync.d.ts)
  // The last of the server's changes of this kind that's saved here.
  readUpTo: bigint('read_up_to', { mode: 'number' }).default(0).notNull(),
});

// When each synced document last changed, on whichever device. Triggers on the tables above keep it
// (drizzle/0027_sync.sql, 0029_sync_rest.sql and 0031_price_fixes.sql), so no function that saves
// something has to think of sync.
export const syncDocuments = pgTable(
  'sync_documents',
  {
    kind: text().notNull(),
    key: text().notNull(), // an item id, owner/tab, 'plan', or a visit's, fix's or training session's uid
    // To the millisecond, and always later than the change before it, even if a clock runs behind.
    changedAt: timestamp('changed_at', { withTimezone: true, precision: 3 }).notNull(),
    deleted: boolean().notNull(),
    sent: boolean().notNull(), // false: the server doesn't have this change yet
  },
  (table) => [primaryKey({ columns: [table.kind, table.key] })],
);

// Relations don't change the database. They tell Drizzle's query API how tables connect,
// so a query can ask for "a visit with its snapshots" without writing the join.
export const scanSessionsRelations = relations(scanSessions, ({ many }) => ({
  shopVisits: many(shopVisits),
}));

export const shopVisitsRelations = relations(shopVisits, ({ one, many }) => ({
  scanSession: one(scanSessions, { fields: [shopVisits.sessionId], references: [scanSessions.id] }),
  shopSnapshots: many(shopSnapshots),
}));

export const shopSnapshotsRelations = relations(shopSnapshots, ({ one, many }) => ({
  shopVisit: one(shopVisits, { fields: [shopSnapshots.visitId], references: [shopVisits.id] }),
  priceRecords: many(priceRecords),
}));

export const priceRecordsRelations = relations(priceRecords, ({ one }) => ({
  shopSnapshot: one(shopSnapshots, {
    fields: [priceRecords.snapshotId],
    references: [shopSnapshots.id],
  }),
}));
