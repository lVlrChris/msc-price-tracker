// Which prices are far off the rest: the one rule every price figure, the chart, the scan panel's
// arrows, the Watchlist and the Inventory's suggestions use to leave odd listings out. It lives
// here once, as SQL, and the renderer gets prices with these already left out.
//
// Far off is a misread digit (10 times off), a troll price (15,000 for an ore that goes for 330),
// a dump, or a placeholder (8,888,888,888 for a row the seller never wants sold, so the shop
// can't sell out). Such a listing still shows, and counts as a listing; it just doesn't decide
// a price.

// A price each more than this many times the usual is a placeholder, with any number of
// listings: with [2,999, 8,888,888,888] the usual is 2,999.
export const PLACEHOLDER = 100;

// Far means FAR times off the usual price, either way, from FAR_MIN listings of a kind: with two
// there's no telling which one is off. FAR is what the Inventory's old "stands alone" check
// caught on real scans (200 next to 999 and 999). With FAR_MANY listings or more, a far price
// must also be outside Tukey's fence, measured in ratios: FENCE times the middle half's spread
// beyond it. The fence follows how wide an item's prices run, so gear whose stats vary (1k to
// 500k) keeps its range, while an ore's prices, which sit close together, lose the odd one.
export const FAR = 4;
export const FAR_MIN = 3;
export const FENCE = 1.5;
export const FAR_MANY = 8;

// CTEs that add `far` and `far_low` (far, and below the rest) to every row of the CTE `source`,
// as a CTE named `out`. `source` needs these columns:
// - item_id, name: the group, an item or (with no item) a raw name, as the Prices view groups;
//   name is never null (the item's name, or the raw one), so the join below can hash on it
// - sold_out: for-sale and sold listings are judged apart, since sold prices run lower
// - unit: the price each
// - recent: whether it counts towards the usual price (the window, less excluded readings)
// The usual price is the lower middle one (percentile_disc), so with [2,999, 8,888,888,888]
// it's 2,999 rather than half the placeholder. A row outside `recent` is judged against the
// window's prices too, and against nothing when the window has none.
export function farListings(source: string, out: string): string {
  return `
    ${out}_usual AS (
      SELECT item_id, name, sold_out,
             percentile_disc(0.5) WITHIN GROUP (ORDER BY unit)  AS price,
             percentile_cont(0.25) WITHIN GROUP (ORDER BY unit) AS q1,
             percentile_cont(0.75) WITHIN GROUP (ORDER BY unit) AS q3,
             count(*)                                           AS listings
      FROM ${source} WHERE recent
      GROUP BY item_id, name, sold_out),
    -- Where far starts, above and below. A q1 of 0 makes the spread null, and greatest() and
    -- least() then go by the usual price alone. Above never starts past a placeholder, however
    -- wide the prices run.
    ${out}_fence AS (
      SELECT item_id, name, sold_out,
             CASE WHEN listings >= ${FAR_MANY}
                    THEN least(price * ${PLACEHOLDER},
                               greatest(price * ${FAR}, q3 * power(q3 / nullif(q1, 0), ${FENCE})))
                  WHEN listings >= ${FAR_MIN} THEN price * ${FAR}
                  ELSE price * ${PLACEHOLDER} END                           AS above,
             CASE WHEN listings >= ${FAR_MANY}
                    THEN least(price / ${FAR}, q1 / power(q3 / nullif(q1, 0), ${FENCE}))
                  WHEN listings >= ${FAR_MIN} THEN price / ${FAR} END AS below
      FROM ${out}_usual),
    ${out} AS (
      SELECT s.*,
             coalesce(s.unit > f.above OR s.unit < f.below, false) AS far,
             coalesce(s.unit < f.below, false)                     AS far_low
      FROM ${source} s
      LEFT JOIN ${out}_fence f ON f.item_id IS NOT DISTINCT FROM s.item_id
                              AND f.name = s.name
                              AND f.sold_out = s.sold_out)`;
}
