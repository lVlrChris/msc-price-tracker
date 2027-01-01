// What devices send each other (docs/sync-plan.md). A document is the smallest thing that syncs: it
// arrives complete, and the latest change to it wins. Times are ISO text, as they travel as JSON.

// One line of My shop. Its key is the item id.
export type ShopListBody = {
  quantity: number;
  bundle: number;
  price: number | null;
  addedAt: string;
};

// One inventory or storage tab with all its slots. Its key is owner/tab.
export type InventoryTabBody = {
  readAt: string | null;
  slots: {
    slot: number;
    state: string;
    itemId: number | null;
    sharedIds: number[];
    quantity: number | null;
    pixelsKey: string;
    picture: string;
    seenAt: string;
  }[];
};

// One shop visit with everything read there, and the scan it was in. Its key is the visit's uid.
export type VisitBody = {
  scan: { uid: string; startedAt: string; endedAt: string; sourceWindow: string | null };
  shopTitle: string;
  sellerName: string;
  startedAt: string;
  lastSeenAt: string;
  mapId: number | null;
  mapNameRaw: string | null;
  channel: number | null;
  snapshots: {
    capturedAt: string;
    imageHash: string;
    prices: {
      slot: number;
      name: string;
      truncated: boolean;
      bundle: number | null;
      price: number | null;
      rawPrice: string;
      confidence: number;
      soldOut: boolean;
      itemId: number | null;
      itemSource: string | null;
      priceSource: string;
      excludedAt: string | null;
    }[];
  }[];
};

// One fix to a price of a visit: corrected, or left out of the prices. Its key is the fix's uid. It
// never changes, so two devices that fix the same visit don't replace each other's.
export type PriceFixBody = {
  visitUid: string;
  // Which price: the number of the snapshot in the visit, and of the row in that, from 0.
  snapshot: number;
  row: number;
  at: string; // the latest fix of each kind to a price counts
  fix: { kind: 'price'; price: number; bundle: number } | { kind: 'excluded'; excluded: boolean };
};

// One watched item. Its key is the item id.
export type WatchlistBody = {
  targetPrice: number | null;
  note: string | null;
  addedAt: string;
};

// A recipe by its place in the game's Crafting Journal, because its id differs per device. And what
// it makes, so a list that was renumbered since can't turn it into another recipe.
export type RecipeRef = { professionId: number; tier: number; index: number; itemId: number };

// The whole craft list, in order. There's one, with the key 'plan'.
export type CraftPlanBody = {
  entries: { recipe: RecipeRef; times: number; additive: boolean }[];
  craftItself: { itemId: number; recipe: RecipeRef }[];
};

type TrainingItem = { name: string; itemId: number | null; count: number };

// One training session: a stay in one map. Its key is the session's uid.
export type TrainingBody = {
  mapId: number | null;
  mapNameRaw: string | null;
  startedAt: string;
  endedAt: string;
  expGained: number;
  levelsGained: number;
  deaths: number;
  expLost: number;
  mesosGained: number | null;
  // Without names, because a session has thousands of them.
  readings: [at: string, exp: number, percentHundredths: number, mesos: number | null][];
  loot: TrainingItem[];
  used: TrainingItem[] | null; // null: the quick slots weren't read
};

// `format` goes up when a kind's body changes shape. A device stops syncing a kind whose format is
// newer than it knows, until the app is updated. `body` is null when the document was deleted.
type Of<Kind extends string, Body> = {
  kind: Kind;
  key: string;
  format: 1;
  changedAt: string;
  body: Body | null;
};

export type SyncDocument =
  | Of<'shop-list', ShopListBody>
  | Of<'inventory-tab', InventoryTabBody>
  | Of<'watchlist', WatchlistBody>
  | Of<'craft-plan', CraftPlanBody>
  | Of<'visit', VisitBody>
  | Of<'price-fix', PriceFixBody>
  | Of<'training', TrainingBody>;

export type SyncKind = SyncDocument['kind'];

// What the app and the sync service (server/) say to each other: JSON over HTTPS, under /v1. After
// pairing, every request carries the device's key: `Authorization: Bearer <key>`.

// A document as the service sees it. It checks only this much: what's in a body is between the
// devices, so a new app version can sync something new without a new service.
export type SyncEnvelope = {
  kind: string;
  key: string;
  format: number;
  changedAt: string;
  body: unknown; // null when the document was deleted
};

// POST /v1/spaces: the first device. Makes a space: the place where its devices meet.
export type CreateSpaceRequest = { setupCode: string; deviceName: string };
// POST /v1/pair: another device, with the code from POST /v1/pair-codes.
export type PairRequest = { code: string; deviceName: string };
// What both answer. The key is shown this once; the service keeps only a hash of it.
export type Paired = { deviceId: string; key: string; serverId: string };

// POST /v1/pair-codes: works once, for ten minutes. A new one replaces the device's last.
export type PairCode = { code: string; expiresAt: string };

// Which server the device thinks it's talking to, and the highest change number it has had from it,
// from either answer below. When that can't be right (a new server, or one put back from an older
// copy), the service answers 409 `other-server` with its serverId, and the device starts over:
// send everything, read from 0.
export type Seen = { serverId: string; seen: number };

// POST /v1/push
export type PushRequest = Seen & { documents: SyncEnvelope[] };
export type PushResult =
  | 'stored'
  // The service has a later change, which the device gets when it reads the changes.
  | 'older'
  // The service has it in a newer format, from a device with a newer app. Saving this one would lose
  // what that format added, so the device has to be updated first.
  | 'newer-format';
export type PushResponse = {
  results: PushResult[]; // in the order they were sent
  lastChange: number;
};

// GET /v1/changes?kind=&after=&serverId=&seen=
export type ChangesResponse = {
  documents: SyncEnvelope[]; // in the order they changed
  readUpTo: number; // the next request's `after`
  more: boolean; // there's more to read right away
};

// GET /v1/devices, and DELETE /v1/devices/:id. Removing the last one deletes the space's data.
export type SyncDevice = {
  id: string;
  name: string;
  addedAt: string;
  lastSeenAt: string; // to the minute or so
  current: boolean; // the one asking
};

// Every answer that isn't a success.
export type SyncError = {
  error:
    | 'bad-request'
    | 'wrong-code' // a setup or pairing code that's wrong, used or too old
    | 'too-many-attempts'
    | 'not-paired' // no key, or the device was removed
    | 'other-server'
    | 'not-found'
    | 'too-large'
    | 'server-error';
  message: string;
  serverId?: string; // with 'other-server'
};
