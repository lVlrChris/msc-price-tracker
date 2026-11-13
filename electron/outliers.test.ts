import { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { farListings } from './outliers.js';

// The rule is SQL, so it's tested on a real (in-memory) Postgres: the same engine the app runs.
let db: PGlite;

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`CREATE TABLE listing (
    id serial, item_id int, name text, sold_out boolean, unit float8, recent boolean)`);
});

afterAll(async () => {
  await db.close();
});

// The far listings among these prices each, all for sale and in the window, as [unit, far_low].
async function far(units: number[], { soldOut = false, recent = true } = {}) {
  await db.exec('TRUNCATE listing');
  for (const unit of units) {
    await db.query(
      'INSERT INTO listing (item_id, name, sold_out, unit, recent) VALUES ($1, $2, $3, $4, $5)',
      [1, 'Iron Ore', soldOut, unit, recent],
    );
  }
  const { rows } = await db.query<{ unit: number; far_low: boolean }>(
    `WITH ${farListings('listing', 'flagged').trim()} SELECT unit, far_low FROM flagged WHERE far ORDER BY unit`,
  );
  return rows.map((r) => [r.unit, r.far_low]);
}

// An ore's week: prices close together.
const ORE = [299, 310, 320, 330, 330, 340, 350, 385, 400, 420, 500, 666];
// Gear whose stats vary: prices from 1k to 500k are all real.
const GLOVES = [1_299, 5_000, 10_000, 25_000, 45_000, 60_000, 100_000, 150_000, 300_000, 499_999];

describe('farListings', () => {
  it('leaves an ore its whole spread', async () => {
    expect(await far(ORE)).toEqual([]);
  });

  it('finds a troll price among close prices', async () => {
    expect(await far([...ORE, 15_000])).toEqual([[15_000, false]]);
  });

  it('finds a misread digit below, and says it is below', async () => {
    expect(await far([...ORE, 33])).toEqual([[33, true]]);
  });

  it('keeps the range of gear whose prices run wide', async () => {
    expect(await far(GLOVES)).toEqual([]);
  });

  it('still finds a placeholder among wide prices', async () => {
    expect(await far([...GLOVES, 8_888_888_888])).toEqual([[8_888_888_888, false]]);
  });

  it('uses the plain ratio with few listings', async () => {
    expect(await far([300, 320, 15_000])).toEqual([[15_000, false]]);
    expect(await far([300, 320, 1_200])).toEqual([]); // under 4 times the usual
  });

  // From real scans, the Inventory's "stands alone" case: an Omok Set at 200 next to 999.
  it('finds a lone cheap listing among few', async () => {
    expect(await far([200, 999, 999])).toEqual([[200, true]]);
  });

  // From real scans: a cheapest of 28 is far under the median of 52, but it isn't alone.
  it('keeps a cheapest listing that has company', async () => {
    expect(await far([28, 30, 35, 52, 60, 80, 90])).toEqual([]);
  });

  it('tells nothing apart with two listings, except a placeholder', async () => {
    expect(await far([300, 15_000])).toEqual([]);
    expect(await far([2_999, 8_888_888_888])).toEqual([[8_888_888_888, false]]);
  });

  it('judges sold listings against sold ones', async () => {
    await db.exec('TRUNCATE listing');
    for (const [unit, sold] of [
      ...ORE.map((u) => [u, false] as const),
      ...[30, 31, 32].map((u) => [u, true] as const),
    ]) {
      await db.query(
        'INSERT INTO listing (item_id, name, sold_out, unit, recent) VALUES (1, $1, $2, $3, true)',
        ['Iron Ore', sold, unit],
      );
    }
    const { rows } = await db.query(
      `WITH ${farListings('listing', 'flagged').trim()} SELECT unit FROM flagged WHERE far`,
    );
    expect(rows).toEqual([]);
  });

  it('judges a listing outside the window against the window', async () => {
    await far(ORE);
    await db.query(
      `INSERT INTO listing (item_id, name, sold_out, unit, recent) VALUES (1, 'Iron Ore', false, 15000, false)`,
    );
    const { rows } = await db.query<{ unit: number }>(
      `WITH ${farListings('listing', 'flagged').trim()} SELECT unit FROM flagged WHERE far`,
    );
    expect(rows.map((r) => r.unit)).toEqual([15_000]);
  });
});
