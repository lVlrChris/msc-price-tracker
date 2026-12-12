# Plan: identifying items from hover tooltips

Part of step 3 (Item names) in [plan.md](plan.md). Written 2026-10-31.

## The problem

The shop cuts long names off: `Overall Armor DEF Scroll...` fits Lesser, Intermediate and
Greater, which sell for very different prices. Name matching can't tell them apart, so
these listings stay unmatched (106 of 111 scanned names match; three of the five that
don't are scrolls like this).

Hovering a row in the game shows a tooltip with the full name. The tracker can read it
while you hover, the same way it reads rows while you scroll: you move the mouse, the
app only watches. Nothing here sends input to the game.

**The tooltip identifies one listing, not a name.** Two shops can both show
`Overall Armor DEF Scroll...` while one sells Lesser and the other Greater. So the item
found in a tooltip is stored on that listing (its `price_records` rows), and it takes
priority over the name match. `item_name_matches` stays as it is for names that are
unambiguous.

## What the fixtures show

Measured on the five fixtures with a tooltip in `test/fixtures/shops/`:

- **The box** is a flat navy fill, RGB (82, 86, 130), with a lighter border. It is
  slightly see-through: text underneath shows faintly, but far darker than the title.
- **The title** is the full item name in bold white, (255, 253, 247), on the first line,
  after a small bullet. Underneath: the item's picture, its description and, for
  scrolls, the success rate and stat ("Success rate: 10%, DEX +3").
- **It opens below and to the right of the cursor**, also on the bottom row, where it runs
  past the shop window's edge.
- **Its position gives the row only roughly.** The box's top sits 33 to 57 px below the
  top of the hovered row, depending on where in the row the cursor was. Rows are 40 px
  apart, so the position narrows it to one or two rows. The name decides between them.
  (We don't look for the mouse itself: not through Windows, and not by finding the
  game's cursor in the frame. The tooltip's position is enough.)
- **The hovered row itself is unreadable in that frame.** In all of them the cursor or
  the tooltip's edge covers it, so `rowIsCovered` skips it. The row's name and price
  have to come from an earlier frame, from before you started hovering.

## How it will work

1. `readShop` also looks for a tooltip. If there is one, it reads the title and reports
   which slots the cursor could be on.
2. The main process remembers, per shop visit, the last reading of each slot. Of the
   candidate slots, the one whose name fits the title is the hovered listing: the title
   starts with a truncated name (without the `...`), or equals a full name.
3. The title is matched to an item with the existing `matchName` (exact, or fuzzy for a
   misread). That item is stored on the visit's price records for that listing.
4. The Prices view uses a listing's own item first, then its name's match.

## Steps

Each step is one commit with its tests.

### 1. Find the tooltip and read its title (done)

- `pixels.ts`: `findTooltip(bitmap, origin)` finds a run of at least 80 px of clearly
  blue fill over the list, then the box's edges a little lower, below the cursor. The
  fill is see-through, so over an orange row or the game world it isn't blue; the edges
  use a looser "dark, not reddish" test. Tested on the fixtures: the five with a
  tooltip find the box, the others don't.
- `shop-layout.ts`: `tooltipSlots(box)`, the one or two slots the cursor could be on (the
  box's top is 23 to 65 px below the hovered row's top), and `tooltipTitle(box)`.
- `ocr.ts`: crops the title, keeps pixels brighter than 150 in every channel (the title
  is pure white; the bullet and the text under the box are dimmer), and reads it.
  `cleanTooltipTitle` drops the bullet if OCR picks it up anyway.
- `ShopReading` has `tooltip: { title: string; slots: number[] } | null`, and
  `npm run test:ocr` checks it on every fixture.
- The bold title is harder for Tesseract than the row names: at a cut-off of 135 or 160
  instead of 150, one letter slips somewhere ("Hecki" for "Necki").

### 2. Work out which listing was hovered (done)

- `hovered-listing.ts` (pure) and `main.ts`: keep the last reading of each slot per
  visit, in memory, updated by every save. A new visit starts empty, and so does a
  scroll: when a slot shows a different listing than before, nothing else remembered
  can be trusted.
- The save returns `hovered` (slot, name, title). Nothing stores it yet; that's step 3.
- `npm run test:ocr` also replays four captures of one shop in order and checks each
  tooltip lands on the right listing.
- A pure function, `hoveredListing(tooltip, lastRowsBySlot)`, picks the candidate slot
  whose name fits the title. Exactly one fits: that's the listing. None or two: do
  nothing (better no answer than a wrong one). Unit-tested.
- The check by name also catches a stale memory: if you scrolled and hovered at the
  same moment, the remembered name won't fit the title.
- "Fits" compares normalized names and allows a misread letter (the existing
  `editDistance`), since either reading can be off by one letter.

### 3. Store the item on the listing (done)

- `schema.ts`: `price_records.item_id` (nullable, references `items`, set to null if
  the item is deleted), migration `0006_tooltip_item_ids`. No `item_source` column yet:
  with one source it would always say `'tooltip'`. Add it with manual fixes (the To fix
  screen).
- `item-matching.ts`: `identifyListing` matches the title with
  `matchName(title, false, catalog)` and sets `item_id` on this visit's price records for
  the hovered listing (same name, bundle, price and sold out as `listingKey`) that don't
  have an item yet.
- The listing was usually saved by an earlier frame (before you hovered), so this is an
  update of existing rows, not part of the insert.
- Known gap: two listings with the same truncated name _and_ the same price in one shop
  count as one listing, so hovering one identifies both.

### 4. Use it in Prices (done)

- The Prices view groups by item: `coalesce(price_records.item_id, item_name_matches.item_id)`,
  falling back to the raw name for listings with no item. This is the "group listings
  by matched item" work already in plan.md, so do them together.
- Ambiguous truncated names then split into the right items as you hover them, and any
  not hovered yet stay under their truncated name.
- A Prices list line is an `ItemRef`: an item id with the item's name, or no id and the raw
  name. The item card asks for the same `ItemRef`. Search finds a line by its item's
  name or by any raw name in it.
- Checked on the real data (1,608 listings, 559 lines): every listing lands in exactly
  one line, and `Overall Armor DEF Scroll: Greater` (hovered) sits apart from
  `Overall Armor DEF Scroll...` (not hovered yet).

### 5. Later

- The scan panel marks ambiguous rows ("hover to identify") and shows a tick once a
  tooltip identified them.
- Store the tooltip's description text, for stats that change the price (scroll
  success rates are in the name already; equipment stats are not). Kept, in the backlog in
  [plan.md](plan.md#backlog).
- Dropped 2026-12-12: using tooltips to confirm fuzzy matches.

## What you need to do

- **Hover until the tooltip shows.** It appears after a short delay. The scan looks at
  every new frame (about 14 a second, see [scan-speed-plan.md](scan-speed-plan.md)), so a
  moment after it appears is enough.
- **Capture a few more fixtures**, because the five we have don't cover these cases yet:
  - a tooltip near the right or bottom edge of the game window (it may open the other way)
  - a very long title, for example `One-Handed Sword Attack Scroll: Intermediate`
  - upgraded equipment, whose title may carry extras such as `(+3)` or a different colour
  - one shop with two listings of the same truncated name at different prices

## Open questions

- Does the tooltip ever open above or left of the cursor? If so, the candidate slots
  must be worked out per direction. The new fixtures will tell.
- Do tooltips from other parts of the game (your inventory, the chat) ever overlap the
  shop? The name check rejects them, but it's worth seeing one.
- Should a tooltip that disagrees with an existing name match (an exact or fuzzy match)
  override it for that listing? Probably yes, since the tooltip shows the full name.

## Effort

Steps 1 and 2 are the hard part, about the size of the earlier OCR steps (tooltips and
the cursor, step 11). Steps 3 and 4 are mostly a migration and query changes, done the
same way as the name matching.
