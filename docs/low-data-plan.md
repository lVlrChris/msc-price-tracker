# Plan: low data

Written 2026-11-01. Steps 1 and 2 built; step 3 (the headline and the Low data mark) is next.

## The idea

One player's scans are a fraction of what a crowdsourced site collects. Most items will
have a handful of listings and fewer sales. So no price figure depends on sales alone.
Every figure says how much it's based on, and it's marked **Low data** when that isn't much.

## Which figure leads

- **Enough sales:** "Sold for" (the median of sales) leads, with asking prices beside it.
- **Too few sales:** the asking price leads, clearly labelled as asking, not sold. Unsold
  rows tend to be overpriced (that's why they're still there), so the **lowest** asking
  price is the honest "you could buy it for" number. The median asking price is context.
- **Nothing recent:** show the last known figures with their date ("last seen 12 Oct").

Sales come from greyed rows now and from stock drops later ([stock-sales-plan.md](stock-sales-plan.md)).

## What counts as "enough"

Listings alone mislead: one seller with ten identical rows is one opinion, not ten. Count:

- **Sellers:** distinct sellers in the window.
- **Listings or sales:** how many.
- **Age:** when the item was last seen.

A first guess, to tune on real data:

| Level          | Rule (last 7 days)                                         |
| -------------- | ---------------------------------------------------------- |
| Enough         | ≥ 3 sellers and ≥ 5 listings (or ≥ 5 sales for "Sold for") |
| Low data       | at least 1 listing, but below that                         |
| Nothing recent | nothing in 7 days, but older data exists                   |
| No data        | never seen                                                 |

One shared, unit-tested function `dataStrength(counts)` decides this. It replaces the
listings-only `THIN_DATA = 5` in `src/LookupView.tsx` and the "thin data" rule in
[price-verdict-plan.md](price-verdict-plan.md), so every screen agrees on what "low" means.

## Showing it

- DESIGN.md already has a colour for this: apricot means "too little data to trust", and a
  "too few listings" note exists. **Low data** uses that mark, with the evidence in latte:
  "2 listings · 1 seller · 3 days".
- The cheap/typical/pricey verdict stays silent on low data, as the verdict plan says.
- Lookup's item list shows the mark per item, so you can see at a glance which prices to
  trust.

## Steps

1. Done: `dataStrength(counts)` in `src/data-strength.ts`, with tests. It returns `'enough'`,
   `'low'`, `'stale'` (nothing recent) or `'none'`. In `src/`, not `shared/`: the Electron
   build only compiles `electron/` (its `rootDir`), so `shared/` holds types only. Both
   windows that need it (Lookup, and the scan panel for the verdict) are renderer code.
2. Done: `listItems` and `getItemOverview` return `asking` and `sales` as `DataCounts`
   (count and distinct sellers in the window, last seen ever). `THIN_DATA` is gone: Lookup
   asks `dataStrength` about the asking figure, which leads everywhere until step 3. The
   list says "N listings", "N · too few", "none this week" or "only sold"; the card's note
   names listings and sellers. On the real data (559 lines): 51 enough, 428 low, 80 only
   sold; 3 items with 5+ listings were low because they came from 1 or 2 sellers.
3. Item detail and Lookup: headline chooses sold or asking, Low data mark, evidence line.
   A UI change: do it with the impeccable skill.
4. Switch the verdict plan's thin-data rule to `dataStrength` when that plan is built.
