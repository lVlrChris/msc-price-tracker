import { describe, expect, it } from 'vitest';
import type { ShopStock, SoldItems } from '../../shared/own-shop';
import type { SettledRow } from '../../shared/types';
import { addSales, afterFee, NO_SALES, salesOf } from './shop-sales';

const row = (name: string, price: number, soldOut = false) =>
  ({ row: { price, soldOut }, name }) as SettledRow;
const sale = (name: string, buyer = 'Ann', count = 1) => ({ name, buyer, count });
const stock = (rows: SettledRow[], soldItems: Partial<SoldItems> = {}): ShopStock => ({
  rows,
  complete: true,
  soldItems: { ...NO_SALES, ...soldItems },
});

it('takes the fee off as the game does: 3,999 pays 3,880', () => {
  expect(afterFee(3999)).toBe(3880);
});

describe('addSales', () => {
  it('adds what scrolling brings, and nothing twice', () => {
    const first = { entries: [sale('a'), sale('b')], totals: null };
    const second = { entries: [sale('b'), sale('c')], totals: { sales: 100, received: 97 } };
    const all = addSales(addSales(NO_SALES, first), second);
    expect(all.entries.map(({ name }) => name)).toEqual(['a', 'b', 'c']);
    expect(addSales(all, first).totals).toEqual({ sales: 100, received: 97 });
  });

  it('keeps two sales that read the same when one look shows both', () => {
    const twice = { entries: [sale('a'), sale('a')], totals: null };
    expect(addSales(addSales(NO_SALES, twice), twice).entries).toHaveLength(2);
  });
});

describe('salesOf', () => {
  const sword = 'One-Handed Sword Attack Scroll: Greater';

  it('tells what sold from the greyed-out rows alone', () => {
    const sales = salesOf(stock([row('Hat', 500), row(sword, 3999, true)]));
    expect(sales.sold.map(({ settled }) => settled.name)).toEqual([sword]);
    expect(sales).toMatchObject({ received: 3880, exact: false, others: [] });
  });

  it('adds the buyer and the total from Sold Items', () => {
    const sales = salesOf(
      stock([row(sword, 3999, true)], {
        entries: [sale('One-Handed Sword Attack...', 'Along123')],
        totals: { sales: 3999, received: 3880 },
      }),
    );
    expect(sales.sold[0].buyers).toEqual(['Along123']);
    expect(sales).toMatchObject({ received: 3880, exact: true, others: [] });
  });

  it('counts past a total from before the last sale', () => {
    const totals = { sales: 3999, received: 3880 };
    const sales = salesOf(stock([row('a', 3999, true), row('b', 1000, true)], { totals }));
    expect(sales).toMatchObject({ received: 4850, exact: false });
  });

  it('names no buyer when a cut-off name fits two rows', () => {
    const rows = [row(`${sword}`, 3999, true), row('One-Handed Sword Attack Scroll: Lesser', 900)];
    const sales = salesOf(stock(rows, { entries: [sale('One-Handed Sword Attack...')] }));
    expect(sales.sold[0].buyers).toEqual([]);
    expect(sales.others).toEqual([]);
  });

  it('counts bundles bought from a row still for sale', () => {
    const arrows = row('Arrow for Bow', 500);
    const entries = [sale('Arrow for Bow', 'Ann', 2), sale('Arrow for Bow', 'Bob', 1)];
    expect(salesOf(stock([arrows], { entries })).partly.get(arrows)).toBe(3);
  });

  it('lists a sale that fits no row by itself', () => {
    const entries = [sale('Topaz Ore')];
    expect(salesOf(stock([row('Hat', 500)], { entries })).others).toEqual(entries);
  });
});
