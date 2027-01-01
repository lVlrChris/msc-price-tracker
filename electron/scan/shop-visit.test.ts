import { describe, expect, it } from 'vitest';
import type {
  ItemRef,
  PriceContext,
  ResolvedName,
  SaveShopInput,
  ShopReading,
  ShopRow,
  WatchedItem,
} from '../../shared/types.js';
import { createShopVisit, isScanShopInput, type ShopLook, type VisitStore } from './shop-visit.js';

function row(
  slot: number,
  name: string,
  price: number | null = 50000,
  more: Partial<ShopRow> = {},
): ShopRow {
  return {
    slot,
    name,
    truncated: name.endsWith('...'),
    soldOut: false,
    bundle: 1,
    price,
    rawPrice: `1 for ${price} mesos`,
    confidence: 90,
    priceConfidence: 90,
    iconIds: [],
    byIcon: null,
    ...more,
  };
}

function reading(rows: ShopRow[], more: Partial<ShopReading> = {}): ShopReading {
  return {
    title: 'Cheap scrolls',
    seller: 'Kanny',
    rows,
    coveredSlots: [],
    tooltip: null,
    ...more,
  };
}

const look = (more: Partial<ShopLook> = {}): ShopLook => ({
  sessionId: 1,
  capturedAt: new Date('2026-11-08T12:00:00Z'),
  imageHash: 'a'.repeat(64),
  stillOpen: true,
  mapId: null,
  mapNameRaw: null,
  channel: null,
  ...more,
});

const watched = (itemId: number, name: string, targetPrice: number | null): WatchedItem => ({
  itemId,
  name,
  targetPrice,
  note: null,
  addedAt: new Date(),
  category: 'Use',
});

// The database, in memory: a visit per seller, an item list of names, and counts of each
// question asked, to see what the module remembers.
function fakeStore(
  items: Record<string, number> = {},
  watchlist: WatchedItem[] = [],
  unitPrices: number[] = [],
) {
  const visits = new Map<string, number>();
  const asked = { save: 0, names: [] as string[], priceContext: 0, watchlist: 0, identify: 0 };
  let down = false;
  const store: VisitStore = {
    async save(input: SaveShopInput) {
      asked.save++;
      if (down) throw new Error('connect ECONNREFUSED 127.0.0.1:5432');
      const known = input.openVisitId ?? visits.get(input.sellerName);
      const visitId = known ?? visits.size + 1;
      visits.set(input.sellerName, visitId);
      return {
        sessionId: input.sessionId,
        visitId,
        newVisit: known === undefined,
        snapshotId: 1,
        savedRows: input.rows.length,
        savedSlots: input.rows.map((row) => row.slot),
        skippedRows: 0,
      };
    },
    async identifyListing(_visitId, _listing, title) {
      asked.identify++;
      // Forgiving like the real match: a Q read for an O, and the level left off.
      const name = title.replace('Qre', 'Ore').replace(/ \(\+\d+\)$/, '');
      return name in items ? { itemId: items[name], name } : null;
    },
    async resolveNames(names): Promise<ResolvedName[]> {
      asked.names.push(...names);
      return names.flatMap((name) => {
        const full = Object.keys(items).find((item) =>
          item.startsWith(name.replace(/\.\.\.$/, '')),
        );
        return full
          ? [{ nameRaw: name, itemId: items[full], itemName: full, method: 'prefix' as const }]
          : [];
      });
    },
    async priceContext(refs: ItemRef[]): Promise<PriceContext[]> {
      asked.priceContext++;
      return refs.map((ref) => ({
        ...ref,
        asking: { count: unitPrices.length, sellers: 3, lastSeen: null },
        unitPrices,
        npcPrice: null,
      }));
    },
    async watchlist() {
      asked.watchlist++;
      return watchlist;
    },
  };
  return { store, asked, goDown: () => (down = true) };
}

describe('the open shop visit', () => {
  it('settles a row by its name: the item, its full name and a note', async () => {
    const { store } = fakeStore({ 'Overall Armor DEX Scroll: Greater': 2 });
    const visit = createShopVisit(store);
    const shop = await visit.record(
      look({ stillOpen: false }),
      reading([row(0, 'Overall Armor DEX Scroll: Greate')]),
    );
    expect(shop.rows[0]).toMatchObject({
      item: { itemId: 2, name: 'Overall Armor DEX Scroll: Greater' },
      name: 'Overall Armor DEX Scroll: Greater',
      itemUnknown: false,
    });
    expect(shop.events).toEqual([{ kind: 'visit', newVisit: true, title: 'Cheap scrolls' }]);
  });

  it('marks a name no item fits as unknown, once it was looked up', async () => {
    const { store } = fakeStore();
    const shop = await createShopVisit(store).record(look(), reading([row(0, 'Qwzx')]));
    expect(shop.rows[0]).toMatchObject({ item: { itemId: null, name: 'Qwzx' }, itemUnknown: true });
  });

  it('names a row hidden by its own tooltip from an earlier look, and keeps the name', async () => {
    const { store, asked } = fakeStore({ 'Gloves Accuracy Scroll: Greater': 7 });
    const visit = createShopVisit(store);
    const cutOff = row(1, 'Gloves Accuracy Sc...', 30000);
    await visit.record(look({ stillOpen: false }), reading([row(0, 'Metal Wand'), cutOff]));

    // Hovering slot 1: its tooltip covers it, so this look only reads slot 0.
    const tooltip = { title: 'Gloves Accuracy Scroll: Greater', slots: [1] };
    const hovered = await visit.record(
      look(),
      reading([row(0, 'Metal Wand')], { coveredSlots: [1], tooltip }),
    );
    expect(hovered.events).toContainEqual({ kind: 'hovered', slot: 1, name: tooltip.title });
    expect(hovered.coveredRows[0]).toMatchObject({
      name: 'Gloves Accuracy Scroll: Greater',
      item: { itemId: 7 },
    });

    // Mouse away: the row is read again, and keeps the tooltip's name.
    const after = await visit.record(look(), reading([row(0, 'Metal Wand'), cutOff]));
    expect(after.rows[1]).toMatchObject({
      name: tooltip.title,
      nameNote: 'Full name from the tooltip',
    });
    expect(asked.identify).toBe(1);
  });

  // One look at the shop, then a second with the row under its own tooltip.
  async function hover(items: Record<string, number>, name: string, title: string) {
    const visit = createShopVisit(fakeStore(items).store);
    await visit.record(look({ stillOpen: false }), reading([row(0, name)]));
    return visit.record(
      look(),
      reading([row(1, 'Metal Wand')], { coveredSlots: [0], tooltip: { title, slots: [0] } }),
    );
  }

  it("shows a hovered row's item by its name in the item list, not as the tooltip read", async () => {
    const shop = await hover({ 'Bronze Ore': 9 }, 'Bronze Ore', 'Bronze Qre');
    expect(shop.coveredRows[0]).toMatchObject({
      name: 'Bronze Ore',
      item: { itemId: 9, name: 'Bronze Ore' },
    });
    expect(shop.events).toContainEqual({ kind: 'hovered', slot: 0, name: 'Bronze Ore' });
  });

  it("keeps the level a hovered row's tooltip shows, beside the item's own name", async () => {
    const shop = await hover({ "Cat's Eye": 3 }, "Cat's Eye", "Cat's Eye (+5)");
    expect(shop.coveredRows[0]).toMatchObject({
      name: "Cat's Eye (+5)",
      item: { itemId: 3, name: "Cat's Eye" },
    });
  });

  it("keeps the item a row's name matched when its tooltip fits none", async () => {
    const shop = await hover({ 'Bronze Ore': 9 }, 'Bronze Ore', 'Bronze Orc');
    expect(shop.coveredRows[0]).toMatchObject({ name: 'Bronze Ore', item: { itemId: 9 } });
  });

  it('keeps hidden rows while the seller is misread, and forgets them once the shop closed', async () => {
    const { store } = fakeStore();
    const visit = createShopVisit(store);
    await visit.record(
      look({ stillOpen: false }),
      reading([row(0, 'Metal Wand'), row(1, 'Red Potion', 50)]),
    );

    // A sprite over the label: "Kanny" reads as "Kannv", but the window never closed.
    const misread = await visit.record(
      look(),
      reading([row(0, 'Metal Wand')], { seller: 'Kannv', coveredSlots: [1] }),
    );
    expect(misread.coveredRows.map(({ row }) => row.name)).toEqual(['Red Potion']);

    const reopened = await visit.record(
      look({ stillOpen: false }),
      reading([row(0, 'Metal Wand')], { coveredSlots: [1] }),
    );
    expect(reopened.coveredRows).toEqual([]);
  });

  it('takes the at-target mark off a watched row that sells out', async () => {
    const { store } = fakeStore({ 'Red Potion': 5 }, [watched(5, 'Red Potion', 60)]);
    const visit = createShopVisit(store);
    const forSale = await visit.record(
      look({ stillOpen: false }),
      reading([row(0, 'Red Potion', 50)]),
    );
    expect(forSale.rows[0].watch.kind).toBe('below');

    const sold = await visit.record(look(), reading([row(0, 'Red Potion', 50, { soldOut: true })]));
    expect(sold.rows[0].watch.kind).toBe('none');
  });

  it('says a watched listing once per visit', async () => {
    const { store } = fakeStore({ 'Red Potion': 5 }, [watched(5, 'Red Potion', 60)]);
    const visit = createShopVisit(store);
    const first = await visit.record(
      look({ stillOpen: false }),
      reading([row(0, 'Red Potion', 50)]),
    );
    const again = await visit.record(look(), reading([row(0, 'Red Potion', 50)]));
    expect(first.events.filter((event) => event.kind === 'watch')).toHaveLength(1);
    expect(again.events).toEqual([]);
  });

  it('asks about each name once per scan, and each price comparison once per visit', async () => {
    const { store, asked } = fakeStore({ 'Red Potion': 5 }, [], [40, 50, 60]);
    const visit = createShopVisit(store);
    const first = await visit.record(
      look({ stillOpen: false }),
      reading([row(0, 'Red Potion', 50)]),
    );
    await visit.record(look(), reading([row(0, 'Red Potion', 50)]));
    expect(asked.names).toEqual(['Red Potion']);
    expect(asked.priceContext).toBe(1);
    expect(first.rows[0].context?.unitPrices).toEqual([40, 50, 60]);
  });

  it('still shows the rows when the database is down, without asking it anything else', async () => {
    const { store, asked, goDown } = fakeStore();
    goDown();
    const byIcon = row(0, 'Hat HP Sc...', 900, {
      byIcon: { kind: 'icon', itemId: 4, name: 'Hat HP Scroll: Intermediate' },
    });
    const shop = await createShopVisit(store).record(look({ stillOpen: false }), reading([byIcon]));
    expect(shop.saved).toBeNull();
    expect(shop.saveError).toMatch(/ECONNREFUSED/);
    expect(shop.rows[0]).toMatchObject({
      name: 'Hat HP Scroll: Intermediate',
      item: { itemId: 4 },
      itemUnknown: false,
      context: null,
      watch: { kind: 'none' },
    });
    expect([asked.names.length, asked.priceContext, asked.watchlist]).toEqual([0, 0, 0]);
  });

  it('saves nothing for an empty shop', async () => {
    const { store, asked } = fakeStore();
    const shop = await createShopVisit(store).record(look(), reading([]));
    expect(shop.saved).toBeNull();
    expect(asked.save).toBe(0);
  });
});

describe('your own shop', () => {
  const mine = (more: Partial<ShopLook> = {}) => look({ mine: true, ...more });

  it('settles and compares its rows, and saves and announces nothing', async () => {
    const { store, asked } = fakeStore({ 'Red Potion': 1 }, [watched(1, 'Red Potion', 90)], [40]);
    const shop = await createShopVisit(store).record(
      mine({ stillOpen: false }),
      reading([row(0, 'Red Potion', 50)]),
    );
    expect(shop.rows[0]).toMatchObject({
      item: { itemId: 1 },
      context: { unitPrices: [40] },
      watch: { kind: 'none' },
    });
    expect([shop.saved, shop.saveError, shop.events]).toEqual([null, null, []]);
    expect([asked.save, asked.watchlist]).toEqual([0, 0]);
  });

  it('names a hovered row without storing it', async () => {
    const { store, asked } = fakeStore({ 'Gloves Accuracy Scroll: Greater': 7 });
    const visit = createShopVisit(store);
    const cutOff = row(0, 'Gloves Axx...', 30000);
    await visit.record(mine({ stillOpen: false }), reading([cutOff]));
    const tooltip = { title: 'Gloves Axxuracy', slots: [0] };
    store.resolveNames = async ([nameRaw]) => [
      { nameRaw, itemId: 7, itemName: 'Gloves Accuracy Scroll: Greater', method: 'fuzzy' },
    ];
    await visit.record(mine(), reading([], { coveredSlots: [0], tooltip }));
    const after = await visit.record(mine(), reading([cutOff]));
    expect(after.rows[0].item).toEqual({ itemId: 7, name: 'Gloves Accuracy Scroll: Greater' });
    expect([asked.save, asked.identify]).toEqual([0, 0]);
  });

  it("leaves the next player's shop a visit of its own", async () => {
    const { store, asked } = fakeStore({ 'Red Potion': 1 });
    const visit = createShopVisit(store);
    await visit.record(mine({ stillOpen: false }), reading([row(0, 'Red Potion', 50)]));
    const shop = await visit.record(
      look({ stillOpen: false }),
      reading([row(0, 'Red Potion', 50)]),
    );
    expect(shop.events).toContainEqual({ kind: 'visit', newVisit: true, title: 'Cheap scrolls' });
    expect([asked.save, asked.priceContext]).toEqual([1, 2]);
  });
});

describe('isScanShopInput', () => {
  const input = look();

  it('accepts a look as the scan panel sends it', () => {
    expect(isScanShopInput(input)).toBe(true);
    expect(isScanShopInput({ ...input, mine: true })).toBe(true);
  });

  it('rejects one with a field missing or of the wrong kind', () => {
    expect(isScanShopInput({ ...input, stillOpen: 'yes' })).toBe(false);
    expect(isScanShopInput({ ...input, imageHash: 'not a hash' })).toBe(false);
    expect(isScanShopInput({ ...input, capturedAt: '2026-11-08' })).toBe(false);
    expect(isScanShopInput({ ...input, mine: 'yes' })).toBe(false);
    expect(isScanShopInput(null)).toBe(false);
  });
});
