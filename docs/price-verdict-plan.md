# Plan: "cheap" or "expensive" on scanned prices

Asked for while testing the scan panel. Written 2026-11-01. Built; step 4 dropped.

## The idea

While you scroll a shop, each row in the scan panel says how its price compares with
what the same item usually goes for: **cheap**, **typical** or **pricey**. The item
detail screen's "Is this a good price?" check (in the first wireframes) needs the same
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
   raw name when neither exists. The Prices view does this already (`ItemRef` in
   `shared/types.d.ts`, the `LISTINGS` join in `electron/prices/prices.ts`); reuse it.
2. **Stacks.** Compare the price per unit (`price / bundle_size`), or "100 Elixirs for
   500,000" would look expensive next to single Elixirs.
3. **Thin data.** Unless `dataStrength` (`src/prices/data-strength.ts`) says `'enough'`, say
   nothing rather than guess. The panel shows no word; the item screen says "too few".
4. **Leave this listing out.** The row being judged was just saved, so it is already in
   the data. With little data, it would pull the median toward itself.
5. **Sold listings.** Leave them out of the median, as the Prices view already does: a sold
   listing shows what _did_ sell, which is useful, but a different question.
6. **Cost per save.** Ask once per item per scan, like the name lookup in
   `ScanPanel.tsx`: one query for all new items in a capture, cached for the scan.

## Steps

1. Done: `getPriceContext(items, excludeVisitId)` in `electron/prices/price-context.ts`, written
   with Drizzle. Per `ItemRef` (grouped like Prices), the for-sale listings of the last 7
   days: count, sellers, last seen, and the sorted prices per unit (float, so stacks keep
   their fractions). Point 4 above is done by leaving out the **whole current shop visit**:
   the row just saved, and also a seller's other identical listings in that shop, which
   would otherwise judge each other. So the cache is per shop visit, not per scan: one
   query per shop for the items it hasn't seen yet (point 6).
2. Done: `verdict(unitPrice, context)` and `median()` in `src/prices/verdict.ts`, with tests for
   the 80% / 125% edges, stacks, too few listings and too few sellers (`dataStrength`).
3. Done, with the impeccable skill. The user chose no word, just an arrow, "maybe colour
   too": a 16px drawn arrow after the price, down in a new Cheap Green (`--cheap`,
   #74c784, a lighter step of the bills drop's green) and up in Cream Ink. Typical, low
   data and sold rows draw nothing. The arrow's title and screen-reader text carry the
   word and the numbers: "Cheap: 31% below the usual 1,300 (5 listings this week)".
   Checked through the real pipeline (stand-in game window, review database).
4. Dropped: the item card's "Is this a good price?" check was built, then removed as not
   wanted. The arrows in the scan panel are the verdict's only use.
