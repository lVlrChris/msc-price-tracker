# Plan: sales from dropped stock

Inspired by MesoWatch, which counts "a row whose stock dropped between visits" as a sale.
Written 2026-11-01. Not built. **Dropped 2026-12-12:** sales stay the greyed-out rows. Kept for
the record; the digit reader it planned (`electron/digits.ts`) was built for the inventory.

## The idea

Each row's stock is the small number on the item's icon, bottom left: 140 Slime Bubbles,
10 Return Scrolls. If the same listing has less stock on a later look, the difference
was sold, at the price on the row.

Today the only sales are greyed-out rows, and a row only turns grey when its _last_
item sells. Stock drops catch every sale before that, so there will be far more of them.

## What the game does

Checked in the game, 2026-11-01:

- **The number counts units, not bundles.** The "To sell" dialog asks for the number of
  items, the price and the items per bundle. A row "100 for 10,000,000 mesos" with 300 on
  the icon is 3 bundles. A buyer takes whole bundles, so stock only drops in multiples of
  the bundle size. That gives a free check: a drop that isn't a multiple is a misread.
- **A seller can't take back part of a stack.** A lower stock with the row still there is a
  sale, _unless the shop was closed and reopened in between_ (see below).
- **Greyed out means sold out.** A greyed row shows no number: its stock is 0.

## Closed and reopened shops

A seller can close the shop, take everything back and open it again with different stock.
Listing 10, closing, and relisting 7 at the same price looks exactly like 3 sales. Signs that
a shop was reopened between two looks:

- **Greyed rows vanished.** A sold-out row stays greyed until the shop closes, so a fresh shop
  has none. If the earlier look had greyed rows and this one doesn't, the shop was reopened.
- **Rows changed order.** Rows only shift up when one is removed; a reopened shop can be in
  any order.
- **A row vanished.** A sold-out row stays greyed, so a row that's simply gone means the
  seller changed the shop.

When any sign shows, treat it as a new shop: count no stock drops between those two looks,
and this look becomes the new starting point. A reopen without
either sign can't be seen, so stock-drop sales are _inferred_, not _seen_: keep the kind on
every sale, so screens can tell them apart. Reopens get likelier the longer the gap, which is
why the comparison window below is short.

## Reading the number

The digits are small and sit on top of the icon's art: hard for Tesseract. The game draws
them with one fixed digit font, so match images instead of running OCR. Crop the digit area,
keep only the digit colour, and compare each digit with ten digit templates cut from the
fixtures. This is fast and exact, like the shop detection.

- A digit that doesn't match clearly makes the stock unknown (`null`), never a guess. A
  misread digit would invent a sale.
- Covered rows (cursor, tooltip) are skipped, as they already are.
- New column `price_records.stock` (`smallint`, null when unread).
- Fixtures with known stock numbers, including 1, 2 and 3 digits.

## Same listing, later look

Two records are the same listing when they have the same seller, item name, bundle size and
price. The slot doesn't count: rows move up when another row is removed. A seller can have
identical rows. As long as their number stays the same, pair them in slot order. When one of
them is gone, there's no telling which one sold what, so treat it as a new shop (decided
2026-11-01).

Compare with the latest earlier record of that listing, from this visit or an earlier one,
up to 24 hours back (a first guess: longer finds more sales but more reopened shops).

## Rules

A small pure function `stockSale(previous, current)`, unit tested:

| Earlier               | Now                    | Result                                                                           |
| --------------------- | ---------------------- | -------------------------------------------------------------------------------- |
| stock 10              | stock 7, same price    | 3 sold at that price                                                             |
| stock 4               | row greyed out         | 4 sold (replaces counting the grey row as 1 sale)                                |
| stock 300, bundle 100 | stock 250              | not a multiple of 100: misread, no sale                                          |
| stock 10              | stock 7, shop reopened | no sale (see above)                                                              |
| stock 7               | stock 10               | restocked, no sale                                                               |
| stock 10, price A     | stock 7, price B       | no sale counted: the 3 may have sold before or after the change, at either price |
| row there             | row gone (not greyed)  | new shop: no sale, start over                                                    |
| 2 identical rows      | 1 of them left         | new shop: no sale, start over                                                    |
| stock unknown         | anything               | no sale                                                                          |

The sale happened somewhere between the two looks, so store both times: `sold_after`
(earlier look) and `sold_before` (this look). With looks days apart, that's a wide window,
and charts should place the sale at `sold_before` and say so.

## Storage

A `sales` table, written when a record is saved: the later record, the earlier record, the
quantity, the price and bundle, `sold_after`, `sold_before`, and the kind (`stock-drop` or
`sold-out`). The rule lives in TypeScript (`stockSale`) instead of a SQL query, so it's easy
to test and to change. Records from before this change have no stock, so they can't be
backfilled. Their greyed rows still count as `sold-out` sales.

## Showing it

The Prices view and item detail read sales from the new table instead of `sold_out` rows.

Open question: does one buyer taking 50 count as one sale or as 50? For "what does it sell
for" one sale per event is fairer, because a single bulk buyer shouldn't outweigh everyone
else. Show the quantity next to it ("sold 50").

## Steps

1. Fixtures: a bundle above 1, two- and three-digit stock, sold-out rows, and the same shop
   before and after a reopen.
2. Digit reading: done, in `electron/digits.ts`, built for the inventory and tested on shop rows
   too. Stock starts at (-135, 120) from the shop's origin, 40 px per row. Still to add: the
   `stock` column, and only reading rows `rowIsCovered` lets through: a digit that's mostly
   hidden can read as a shorter number, which would invent a sale.
3. `stockSale` with tests for every row of the rules table.
4. The `sales` table, filled when records are saved.
5. The Prices view and item detail use it. Works together with [low-data-plan.md](low-data-plan.md).
