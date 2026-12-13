import { describe, expect, it } from 'vitest';
import type { ItemRef } from '../../shared/types';
import { createCardLoader, type CardData } from './card-data';

const elixir: ItemRef = { itemId: 2000004, name: 'Elixir' };
const leather: ItemRef = { itemId: 4000021, name: 'Leather' };
const cutOff: ItemRef = { itemId: null, name: 'Dark Scroll for Cl' };

// A stand-in for the database: records what it was asked for, and fails while `failing`.
function setup({ freshMs = 1000, keep = 10 } = {}) {
  const clock = { now: 0 };
  const fake = { asked: [] as string[], failing: false };
  const loader = createCardLoader(
    async (item) => {
      fake.asked.push(item.name);
      if (fake.failing) throw new Error('database down');
      return {
        overview: { name: item.name },
        listings: [],
        at: new Date(clock.now),
      } as unknown as CardData;
    },
    freshMs,
    keep,
    () => clock.now,
  );
  return { loader, clock, fake };
}

describe('createCardLoader', () => {
  it('reuses a load that is still running, so hover and click ask once', async () => {
    const { loader, fake } = setup();
    const hover = loader.load(elixir);
    const click = loader.load(elixir);
    expect(click).toBe(hover);
    await click;
    expect(fake.asked).toEqual(['Elixir']);
  });

  it('has nothing to peek at until the first load finishes', async () => {
    const { loader } = setup();
    const load = loader.load(elixir);
    expect(loader.peek(elixir)).toBeNull();
    const card = await load;
    expect(loader.peek(elixir)).toBe(card);
  });

  it('keeps showing an old card while it loads again', async () => {
    const { loader, clock, fake } = setup({ freshMs: 1000 });
    const first = await loader.load(elixir);
    clock.now = 999;
    await loader.load(elixir);
    expect(fake.asked).toHaveLength(1);

    clock.now = 1000;
    const again = loader.load(elixir);
    expect(fake.asked).toHaveLength(2);
    expect(loader.peek(elixir)).toBe(first);
    const card = await again;
    expect(loader.peek(elixir)).toBe(card);
  });

  it('keeps an item and a raw name apart', async () => {
    const { loader } = setup();
    await loader.load(elixir);
    await loader.load(cutOff);
    expect(loader.peek(cutOff)?.overview.name).toBe('Dark Scroll for Cl');
  });

  it('asks again after forget, and shows nothing from before the fix', async () => {
    const { loader, fake } = setup();
    await loader.load(elixir);
    loader.forget(elixir);
    expect(loader.peek(elixir)).toBeNull();
    await loader.load(elixir);
    expect(fake.asked).toHaveLength(2);
  });

  it("doesn't keep a failed load, so the click tries again", async () => {
    const { loader, fake } = setup();
    fake.failing = true;
    await expect(loader.load(elixir)).rejects.toThrow('database down');
    fake.failing = false;
    await expect(loader.load(elixir)).resolves.toBeDefined();
    expect(fake.asked).toHaveLength(2);
  });

  it('preloads in list order, skipping cards it already has', async () => {
    const { loader, fake } = setup();
    await loader.load(leather);
    await loader.preload([elixir, leather, cutOff]);
    expect(fake.asked).toEqual(['Leather', 'Elixir', 'Dark Scroll for Cl']);
    expect(loader.peek(cutOff)).not.toBeNull();
  });

  it('stops a preload when a new search starts another', async () => {
    const { loader, fake } = setup();
    const old = loader.preload([elixir, leather]);
    const next = loader.preload([cutOff]);
    await Promise.all([old, next]);
    // The old one had already asked for Elixir; it never gets to Leather.
    expect(fake.asked).toEqual(['Elixir', 'Dark Scroll for Cl']);
  });

  it('carries on past a card that fails to preload', async () => {
    const { loader, fake } = setup();
    fake.failing = true;
    const run = loader.preload([elixir, leather]);
    fake.failing = false;
    await run;
    expect(loader.peek(elixir)).toBeNull();
    expect(loader.peek(leather)).not.toBeNull();
  });

  it('drops the oldest cards beyond `keep`', async () => {
    const { loader } = setup({ keep: 2 });
    await loader.preload([elixir, leather, cutOff]);
    expect(loader.peek(elixir)).toBeNull();
    expect(loader.peek(leather)).not.toBeNull();
    expect(loader.peek(cutOff)).not.toBeNull();
  });
});
