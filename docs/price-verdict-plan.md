# Plan: "cheap" or "expensive" on scanned prices

Asked for while testing the scan panel. Written 2026-11-01. Not built yet.

## The idea

While you scroll a shop, each row in the scan panel says how its price compares with
what the same item usually goes for: **cheap**, **typical** or **pricey**. The item
detail screen's "Is this a good price?" check (wireframes, Item detail) needs the same
comparison, so both should share one piece of code.

## What "usually" means

Compare with the **median** of for-sale listings of the same item over the last 7 days.
The median, not the average, so one silly listing at 999,999,999 doesn't move it.

- **Cheap:** at most 80% of the median.
- **Typical:** between 80% and 125%.
- **Pricey:** at least 125%.

The thresholds are a first guess, to tune after looking at real scans. A **percentile**
("cheaper than 70% of listings this week") says more and is what the item detail
wireframe shows; the panel can use the three words and the item screen the percentile.

## The tricky parts

1. **Which listings count as the same item.** Group by the item (`price_records.item_id`
   from a tooltip, else the name's match in `item_name_matches`), falling back to the
   raw name when neither exists. Lookup does this already (`ItemRef` in
   `shared/types.d.ts`, the `LISTINGS` join in `electron/lookup.ts`); reuse it.
2. **Stacks.** Compare the price per unit (`price / bundle_size`), or "100 Elixirs for
   500,000" would look expensive next to single Elixirs.
3. **Thin data.** Unless `dataStrength` (`src/data-strength.ts`) says `'enough'`, say
   nothing rather than guess. The panel shows no word; the item screen says "too few".
4. **Leave this listing out.** The row being judged was just saved, so it is already in
   the data. With little data, it would pull the median toward itself.
5. **Sold listings.** Leave them out of the median, as Lookup already does: a sold
   listing shows what *did* sell, which is useful, but a different question.
6. **Cost per save.** Ask once per item per scan, like the name lookup in
   `ScanPanel.tsx`: one query for all new items in a capture, cached for the scan.

## Steps

1. A main-process function `priceContext(items)` returning, per item, the 7-day median
   per unit, the listing count, and (for the percentile) the sorted per-unit prices or a
   few percentile cut-offs. Written with Drizzle, like `listSessions`.
2. A small pure function `verdict(pricePerUnit, context)` → `'cheap' | 'typical' |
   'pricey' | null`, with unit tests for the thresholds, stacks and thin data.
3. Show it in the scan panel: a word after the price, latte for typical, and colour only
   if DESIGN.md gets a meaning for it. Gold is taken (it means price) and apricot means
   "don't trust this", so cheap/pricey need a decision in the design pass, not a guess.
4. Reuse it for the item detail screen's good-price check.
