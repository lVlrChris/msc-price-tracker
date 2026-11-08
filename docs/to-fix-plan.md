# Plan: corrections and "To fix"

Step 2 in [plan.md](plan.md). Written 2026-11-01, from the real scans (2,484 readings).

## What actually needs fixing

The first plan guessed that low OCR confidence would find the misreads. The data says otherwise:

| Signal                                    | Readings | What they are                                                                                                                                                                          |
| ----------------------------------------- | -------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| OCR confidence under 70                   | 195      | Nearly all read correctly. A weak signal, as plan.md feared.                                                                                                                           |
| Price 5× above or below the item's median | 50       | Nearly all real: equipment with better stats, and joke prices like 11,111. Only 3 also have low confidence.                                                                            |
| Price line not parsed                     | 18       | 12 are the parser's fault: thousands written with a space ("44 999", "87 654", "24, 555"). The other 6 are junk read from an empty slot: a name of "&#124;", "\\" or "S" and no price. |
| No item for the name                      | 60       | 44 are cut-off names that fit several items ("Overall Armor LUK Scroll..."), the rest junk or rare misreads ("heat").                                                                  |

So misread prices are rare. What needs a person is mostly **which item a cut-off name is**,
and the odd misread spotted by eye. The plan follows that.

## Steps

Each step is one commit with its tests.

### 1. Read spaced thousands, drop empty-slot rows (done)

- `parsePriceLine` accepts a space (or ", ") between digit groups of three: "44 999" is
  44,999. Only groups of exactly three, so "1 for 5 0" stays unparsed.
- A row with no price line and fewer than two letters in its name is an empty slot, not a listing:
  `readShop` leaves it out.
- A migration re-parses the existing unparsed rows from `raw_price_text` and deletes the
  empty-slot ones. After it, no reading in the real data is unparsed.
- Done: migration `0008_spaced_prices_and_empty_slots`. Tried first on the real data in a
  rolled-back transaction: 12 prices read, 6 empty slots removed, none left unparsed. The
  OCR check still reads all 26 fixture shops correctly.

### 2. Per-unit prices for stacks (done)

- The Prices figures, the list, the chart and the card's listings use the price each
  (`price / bundle`), like the price check and the scan panel's arrows already do. Today
  "5 for 300,000" counts as 300,000 in one place and 60,000 in another.
- Prices of stackable items read "each" where they show: "60,000 each".
- Done. Prices each can be fractions: 1,000 arrows for 888 mesos are 0.89 each, so
  `roundMesos` keeps two decimals below 10 mesos instead of showing 0. An item counts as
  stacked when any of its listings came as more than one (10 items in the real scans).

### 3. Correct or exclude a reading (done)

- `price_records` gets `price_source` (`'ocr'` or `'manual'`) and `excluded_at`. A
  correction overwrites `price` and `bundle_size`; the raw OCR text stays in
  `raw_price_text`, so a corrected value is always told apart from what OCR read.
- The listing drawer's Edit (price, bundle) and Exclude ("leave out of prices"). Excluded
  readings drop out of every figure, the chart and the verdicts, and show struck through
  in the listings table, where they can be included again.
- Done: migration `0009_price_corrections`; "Correct the price" and "Leave out of prices" /
  "Count it again" in the drawer; prices typed with the shared `parseMesos`, which refuses
  fractions and prices too big to store. The Watchlist's own query is the watchlist
  session's to switch over.

### 4. Pick the item for a cut-off name (parked)

Parked on 2026-11-03: picking items one listing at a time is too manual. In the real scans it
would be about 100 listings under 30 names, nearly all scrolls where the four grades (Chaos,
Greater, Intermediate, Lesser) fit the visible part. The less manual route is hovering while
scanning: tooltips already identify a listing, and the scan panel could point out the rows that
need a hover (tooltip plan, step 5 "Later"). The design as it stood:

- In the drawer, a listing with no item asks "Which item is this?" with the items whose
  name fits (the catalog's prefix matches, the same list the matcher found too many in).
- The answer goes on that listing (`price_records.item_id`, a new `item_source` of
  `'manual'`), like a tooltip does. A tooltip showed that the same cut-off name can be a
  different item in another shop, so the default is this listing only, with an option for
  every unidentified listing of that name.

### 5. The To fix list (parked with step 4)

Its readings would be mostly the listings step 4 fixes, so it waits with it.

- Readings that need you: listings with no item, and any unparsed price left after step 1.
  Newest first, grouped by name, each opening the drawer's fixer.
- The data bar on Prices says "N to fix ▸" when there are any (the wireframe's Prices).

### Later

- **Row crops** (`bytea`, flagged rows only). Without unparsed prices they matter less:
  picking among cut-off names needs the candidates, not the picture. Revisit if misreads
  show up that can't be judged without seeing the row.
- **Fixing live in the scan panel** (wireframe B). The main window first; the panel's ⚠
  rows could open the same fixer later.
- **Stats in the price**: equipment outliers are real prices for better items. Reading the
  tooltip's stats (tooltip plan, later) would let them be compared with like items.
