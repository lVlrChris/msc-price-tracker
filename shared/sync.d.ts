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
  Of<'shop-list', ShopListBody> | Of<'inventory-tab', InventoryTabBody> | Of<'visit', VisitBody>;

export type SyncKind = SyncDocument['kind'];
