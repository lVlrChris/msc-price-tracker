# Plan: scan your inventory and storage

Written 2026-11-01. Built, steps 1 to 7 (2026-11-08): see
[Exactness test](#exactness-test-2026-11-03) and
[On the inventory](#on-the-inventory-2026-11-04). The scan saves what's in your slots, and the
Inventory tab shows what you could sell, for how much, and the shop you mean to set up.

**Scope:** the Equip, Use, Set Up and Etc tabs, and storage. The Cash and Deco tabs are left out
(decided 2026-11-04): they aren't important.

## The idea

While scanning, the app also reads your inventory and storage when they're open, so it knows
what you have. That becomes a list of what you could sell in your own shop, priced from the data
the scans collect, so setting up a shop is easy and the prices are good.

Read-only, like shop scanning: you open the windows, switch tabs and scroll; the app watches.

## What the game shows

From screenshots on 2026-11-01 and stream frames on 2026-11-04:

- **Inventory:** tabs Equip, Use, Set Up, Etc, Cash, Deco. A grid of 5 columns by 6 rows with a
  scrollbar. Mesos at the bottom. The open tab is pink, and stays pale pink while you work in
  another of the game's windows, such as storage.
- **Storage:** two grids side by side, 5 columns by 6 rows each. On the left the storage itself
  (one "All" tab), on the right your inventory (tabs Equip, Use, Set up, Etc; no Cash or Deco).
- **Slots** repeat every 36 px across and 34 px down, in both windows. The empty slot colour is
  224,223,212, the same as a shop row's icon cell.
- **Windows move.** You can drag both, and the item inventory stays open next to storage, so
  several grids can be on screen at once. Other windows can cover them.
- **No names**, only icons. The quantity starts in the icon's bottom left corner, in the same
  digit font as a shop row's stock, so one digit
  reader serves both. Three digits already span most of the slot's width. Equipment shows a 1.
- A **selected** slot is tinted pink. Its icon won't match: leave it unknown, like rows covered
  by the cursor.
- **Marks on slots.** A blue border with a small triangle marks the arrows you'll use next. A
  small clock at the top left marks a time-limited item. Neither changes what the item is, so
  the matcher looks past them. An orange border also appears, and doesn't affect the score.

## Matching icons

The item has to be recognised from its icon alone.

1. **Score candidates, don't hash.** We already download icons from maplestory.io
   (`electron/catalog/item-icons.ts`). Put each candidate on the slot's background colour (icons are
   transparent PNGs) and score it against the slot: brightness pixel by pixel, colour in 4 px
   blocks, only above the digits. The lowest score wins, if it's under the cut-off of 12.
   If not, score again leaving out the top left corner, where the clock and the blue border's
   triangle sit. Still above 12 means the slot is unknown, never a guess. Don't leave the corner
   out from the start: it raises every score and closes the gap the cut-off relies on. A hash of
   the icon can't work, because the video stream changes the pixels
   ([exactness test](#exactness-test-2026-11-03)). Hashing still has a job as a cache: an
   unchanged slot has identical pixels from frame to frame, so its answer can be remembered, like
   the OCR cache.
2. **Fewer candidates per tab.** `items.category` already holds Equip, Use, Setup and Etc, the
   same split as the inventory tabs, so an Etc slot only compares with Etc icons.
3. **All icons, once.** Matching needs its icons up front, not only the ones Prices has shown:
   all 7,361 items, cash included. Cash items appear in shops (White Casual Suit, Angel Halo), so
   one candidate list serves the inventory, storage and the shop-row bonus below. It costs about
   twice the time of non-cash icons alone, but only for slots that changed. Fetch once, slowly
   (the store already limits itself to 4 at a time), non-cash first, and keep them in the
   existing cache.
4. **Icons that look alike.** 521 items share their icon with an item of another name, in 120
   groups. The largest are the scrolls: about 52 items each for Lesser, Intermediate, Greater
   and Chaos, whatever they raise, so a scroll's icon only shows its type, not its name. An
   exact tie means the same art, so the slot stays "one of several": it shows its icon and
   quantity, has no name, and stays off the sell list until you hover it. Never show the
   matcher's first candidate as the answer: a slot it listed as Hat Accuracy Scroll was an
   Earring LUK Scroll.
5. **Tooltips name shared icons,** the same trick as the shop
   ([tooltip-plan.md](tooltip-plan.md)). You hover, the app only watches. The tooltip's position
   gives the slots the cursor could be on, and the title decides. The title is only compared
   with the items sharing that slot's icon, about 52 for a scroll, not with all 7,361 names, so
   a partly hidden title is enough. Exactly one slot and one name must fit clearly: a tie is no
   answer, because a wrong item is worse than none. The answer is remembered until that slot's
   pixels change. Slots you never hover stay "one of several".

A bonus: the same matcher can recognise the icon on a **shop row**. That settles many truncated
names without a tooltip. Built: see [Shop rows by icon](#shop-rows-by-icon-2026-11-08).

## Exactness test, 2026-11-03

Run on the shop fixtures, which are real stream frames, because no inventory fixtures exist yet.
42 different icon cells, each compared with the maplestory.io icon for its item, then ranked
against 418 candidates including look-alike families (Red and Blue Bandana, the ores).

| Score                                  | Right item first | Tightest margin | Median margin |
| -------------------------------------- | ---------------- | --------------- | ------------- |
| Red, green and blue, pixel by pixel    | 42 of 42         | 1.35×           | 4.2×          |
| Brightness only                        | 42 of 42         | 1.12×           | 6.0×          |
| Brightness, plus colour in 4 px blocks | 42 of 42         | 1.45×           | 6.4×          |

The margin is the best wrong item's score divided by the right item's. The tightest call in the
last row is Purple against Blue Jewelry Boots.

- **Pixels are not identical.** Median 3% of a cell's pixels match exactly, 68% at best.
- **The art is the same.** Brightness differs by almost nothing. The error is colour, along
  edges between colours, which is how video compression blurs. Grey items come out nearly exact
  and bright ones worst. Brightness alone can't tell recolours apart, so colour stays, but in
  blocks large enough to survive the blur.
- **Icons sit in a fixed place.** The bottom edge is the same in every cell and the icon is
  centred across it, in all 49 cells measured, so few positions need trying. That includes
  Cherub's Bow, a 38×38 icon with sparkles that fills the whole cell.
- **Digits hide the bottom third of a cell**, so the score only uses the rows above them.
- **Icon files can't be compared as files.** maplestory.io adds a JSON notice with a timestamp
  after the end of each PNG. `pngjs` refuses to read them until it's cut off.

## On the inventory, 2026-11-04

206 occupied slots from `test/fixtures/inventory`, from two captures, against every icon in the
tab's category, or all 7,191 icons for the storage grid. Brightness picks a shortlist of 12, then
brightness plus block colour decides. The second pass leaves out the top left corner.

| Outcome                  | Slots | Scores         |
| ------------------------ | ----- | -------------- |
| Named on the first pass  | 192   | 9.6 or less    |
| Named on the second pass | 7     | 3.7 to 8.0     |
| Unknown                  | 7     | 22.6 or higher |

- **All 199 named slots look right** next to their icon, by eye. Tooltips also confirm Bronze
  Arrows, Cake, Return Scroll - Nearest Town, White Potion, Fried Chicken, Lemon, Wooden Buckler,
  Animal Fur Bundle, Blue Mushroom Cap and Horny Mushroom Cap. The answers are in
  `test/fixtures/inventory/expected.json`.
- **The 7 unknown slots should be unknown:** the cursor over an empty slot, two selected slots,
  and two items seen twice each that match no icon, a pumpkin bucket and a white gem.
- **Other ways of ignoring marks did worse.** Leaving the corner out everywhere shrinks the gap
  to 11.8 against 12.0. Also leaving out the slot's outer 2 px pushes real items over the
  cut-off (Lemon, Pig's Head).
- **The bottom edge is less fixed here.** The icon's bottom is 31 px below the slot's top for most
  items, but a few sit 1–2 px off (The Green Relaxer, Animal Fur Bundle), so the matcher tries 16
  positions.
- **Tight calls:** Bronze against Iron Arrows at 1.5×, Wild Boar against Fire Boar's Tooth at
  1.8×.
- **Speed:** about 95 ms a slot against all the icons, with `electron/reading/icon-matching.ts`. With the
  cache that's a cost per changed slot, not per look. Loading is slower: about 9 s to decode and
  prepare the icons, most of it decoding with `pngjs`. Do that once, and off any thread that
  serves the scan or the windows.
- **Missing icons:** maplestory.io has no icon for 170 of the 7,361 items, 166 of them cash
  Equip. Those can only ever read as unknown.
- **The window's title bar finds it,** even after dragging: it matched near exactly at every
  position.

## Shop rows by icon, 2026-11-08

Each shop row's icon is matched too, and the icon and the name narrow each other down
(`electron/catalog/row-identity.ts`). Neither decides alone.

- **Where:** the matcher's 31 × 20 window starts at (-133, 99) from the shop's origin, 40 px
  further per row (`ICON` in `electron/reading/shop-layout.ts`). The cell is 34 × 34 inside, wider than a
  slot. Fitted on the 105 fixture rows: 1 px either way gives the same answers.
- **On the fixtures, against every icon:** every row named by its icon alone was the right item,
  including two the fixture's OCR misreads (Sahretooth, Aguamarine). Scrolls come back as their
  strength's group of 52 or 53.
- **Sold-out rows are faded, and that's undone.** A sold row draws its icon blended towards
  white: each channel is about 0.26 × itself + 188 (per channel 0.257/0.258/0.254 and
  187.9/188.6/187.5), the same on all 17 sold fixture rows with a known item, to within 0.6 to 3
  levels. A cell is taken as faded when more of it is the faded background (about 245, 246, 241)
  than the plain one. Undone, all 21 sold fixture rows match their item or a group holding it,
  scoring 3.0 to 7.3, so the usual cut-off holds; none of the 84 unsold rows was taken as faded.
  Before this, every sold row came back unknown, so a sold `Overall Armor DEF Scroll...` seen
  live (2026-11-08) had no strength.
- **The rules:**
  - The icon said nothing: the name's match stands.
  - The name matched an item the icon could be (compared by name, since a few names exist under
    several ids): the name's match stands.
  - The name matched an item the icon rules out: **disputed**. No item at all, not even the name's,
    until a hover tooltip settles it. Except when the matcher has no icon for that item: then the
    icon can only have matched a look-alike, so the name stands. Seen live with Evil Skull, a cash
    item maplestory.io has no icon for (`electron/reading/icon-presence.ts` knows which have one).
  - The name matched nothing: it's matched again, with the same rules, against only the icon's
    items. One answer: that item.
- **Close calls count.** For shop rows the icon's answer is every icon within 2× of the best score,
  not only the best: in the first live scan, Emerald Staff lost to Sapphire Staff (the same shape,
  another colour) and its exact name was disputed. The name picks among close calls.
- **What it settles:** names cut off before a scroll's strength (`Overall Armor DEX Scroll...` is
  Lesser, Intermediate, Greater or Chaos by name). On the fixtures, 8 of 105 rows, all scrolls; the
  rest already matched by name. In the first live scan, 23 listings, all scrolls, several with OCR
  misreads too (`Bottormwear DEF Scroll...`, `Crosshow Attack Scroll: |...`).
- **Stored as** `price_records.item_id` with `item_source` `'icon'`, or `item_source`
  `'disputed'` with no item. A tooltip replaces either. Tooltip items from before are marked
  `'tooltip'` by migration 0015.
- **Rows read while the icons load** (a few seconds after the app starts, or after new icons
  arrive) go by their name alone, so a shop shows as soon as OCR has read it.
- **The scan panel shows it** as soon as the shop is read: main adds each row's verdict
  (`ShopRow.byIcon`), and the panel takes the tooltip's item, then the icon's, then the name's. A
  settled row shows the full name with "Full name from its icon"; a disputed one is unsure, with
  "Icon is another item: hover it in the game". Price verdicts and the watchlist use the same item.
- **Not yet:** a row first saved without its icon (while icons loaded, or before sold rows were
  read) isn't looked at again later. In the backlog ([plan.md](plan.md#backlog)).

### To explore: should this run in the background? (dropped 2026-12-12)

Asked for 2026-11-08: icons shouldn't slow the scan down. Dropped 2026-12-12. The numbers stay
here in case the scan feels slow again.

`readShop` waits for the icons before it returns, and the scan doesn't look at the game while a read
runs. Matching runs on the icon worker's thread, at the same time as OCR, but it's the slower of
the two for new rows:

| One shop, all rows new         | Time                                                                |
| ------------------------------ | ------------------------------------------------------------------- |
| OCR                            | about 0.3 s (`npm run test:ocr`: 28 shops in 8 s, warm-up included) |
| Icons, against all 6,586 icons | about 280 ms a row on one thread, so about 1.7 s for 6 rows         |

A row already seen costs nothing (cached by its pixels), and scrolling usually brings one or two
new rows, so it's about 0.3 to 0.6 s per scroll step. That's still slower than the ~60 ms a look took
before, and rows that scroll past during that time aren't seen.

Options to measure before choosing:

1. **Save first, settle the item afterwards.** Save the rows by name, then match the icons in the
   background and update the saved records' `item_id` and `item_source`. The scan never waits. The
   cost is tying the icon result back to the right records, and the scan panel learns the item a
   moment later.
2. **Fewer candidates per row.** When the name already narrows things down (a cut-off name's
   prefix), score only those items' icons, plus their look-alikes by brightness. Much faster, but
   a dispute needs the whole set to see that another item fits better.
3. **A faster matcher.** Most of the time is the brightness pass over 6,586 icons × 16 positions.
   Shop icons sit in a fixed place, so fewer positions may do. A cheaper first pass could also
   drop most icons early.
4. **More threads.** Split the candidates over two or three workers. The OCR workers already use
   most of the free cores, and the game needs one.

## Tooltips on the inventory, 2026-11-04

Tested on the tooltips in the two captures, with the app's own OCR steps.

- **Titles read well.** In the inventory window, `findTooltip` found the box and all the titles
  matched the right name, most of them exactly.
- **Scrolls work against their icon's group, with one exception.** `nameInTitle` names Earring LUK
  Intermediate and Cape Weapon Def. Lesser from what OCR read in storage. Only a few scrolls
  so far, so it's a small sample.
- **The exception, solved 2026-11-28:** in storage the cursor always hides the title's first letter,
  and for Two-handed against One-Handed that looked like the letter that decides. It isn't: what's
  left ("wo-handed") still says Two. The tie came from One-Handed borrowing the o inside "wo", and
  a name starting inside a word now costs an edit (`editsToFind`). In the inventory the box opens
  further from the cursor and titles read whole.
- **The cursor hides the title's first letter** and adds noise there (`W:arring`). That's why the
  title is compared at the end of the name too, and why ties must count as no answer: with a
  worse crop, Earring LUK and Overall Armor LUK tied, and only the sort order picked one.
- **`findSlotTooltip` replaces `findTooltip` here.** The box is see-through, and the bright strip
  between storage's grids stops the shop's edge walk. So this one walks left below the cursor
  until 8 bright pixels in a row, and ends the title at the last white letter instead of at the
  box's edge, which can't be seen over the game world. Its left edge is sometimes a few px off.
- **The box sits at a different distance per window:** 24–44 px below the hovered slot's top in the
  inventory, 16–28 px in storage. That's about a row of spread, so `hoveredSlots` gives a few
  candidates and the title decides, as in the shop. If two neighbouring slots hold the same kind of
  scroll and both fit, there's no answer.
- **The cursor tells the slot, since 2026-12-31** (`src/vision/game-cursor.ts`). With the inventory
  near the game window's right edge, the game pushes tooltips left, the wide scroll ones most, so
  the box pointed at the wrong slots and a hovered scroll was read but never stored. The hand is
  drawn pixel for pixel the same, in four shapes (open, closing, closed, and storage's pointing finger),
  so it's compared with a picture of each (`src/assets/cursor-*.png`, cut from real frames,
  transparent where anything can be). The box's position is only used when no hand is in sight.
- **The box is found by the item's picture in it, since 2026-12-31** (`findPicture`): a pale 68 px
  square with the dark box around it, 28 px below the box's top. Some items have lines in between
  ("Account-bound"): then the light blue dot before the title tells where it is, or in storage,
  where the cursor covers the dot, the orange line under it. Finding it by the blue fill
  broke on six screenshots of hovered scrolls: a blue sky at the window's edge passed for a box, so
  the grid wasn't read at all, and a storage box over the game was missed or its title cut off. The
  fill is now only for a box whose picture is out of sight.
- **Close names, 2026-12-31:** 9 of the 52 scrolls per strength are a letter or so from another
  (Hat HP and Hat MP), so none could be 2 edits ahead. A title read exactly now wins by 1.

## Reading the numbers, 2026-11-04

`electron/reading/digits.ts` matches each digit exactly against a small font, kept in the code as pixel
art: bright fill, dark outline, and "don't care" for the holes in 0, 6, 8 and 9, which show the
icon's art. A stack of 800 looks like 808 by eye for that reason.

- **204 of the 206 slots read,** all as checked by eye. The other 2 are the cursor over an empty
  slot and the pink selected slot, and they give no number, as they should.
- **Shop rows read too,** with no changes: stock starts 135 px left of and 120 px below the shop's
  origin.
- **The left storage grid draws its numbers 1 px higher** than every other grid.
- **Known limit:** a digit with a little of it covered gives no reading, but one that's mostly
  hidden looks like art, so 1000 can read as 100. In the inventory that fixes itself as soon as
  the cursor moves off, because the slot's pixels change and it's read again. Shop rows have
  `rowIsCovered`, which stock-sales needs, because a shorter number there would invent a sale.

## Windows on top of each other, 2026-11-04

You can drag the inventory over storage, or the other way round
(`test/fixtures/inventory/overlap-*`).

- **Inventory on top of storage:** both windows are found, but storage's slots underneath show
  the inventory's items. Reading them would put those items in storage.
- **Storage on top of the inventory:** the inventory's title is hidden, so it counts as closed,
  and nothing of it is read. That's safe. With its title showing, its lower rows could still be
  covered.
- **The rule for step 6:** don't read a slot that touches the other window's rectangle, whichever
  is on top, and keep what that slot held. Working out which one is on top isn't worth it: moving
  a window away makes every slot readable again.
- **A covered slot isn't an empty slot.** Only a slot that was really seen empty may clear what it
  held. Unknown keeps the old reading too.
- **The cursor on ORGANIZE ITEM** scores 0.87, below the threshold, so storage can count as closed
  for a moment. Nothing is read meanwhile, so it costs nothing but a line in the log.

## The Inventory screen, agreed 2026-11-04

A new top-bar tab, in two columns. Built after the slot reading, so it's designed around real data.

- **Can sell:** inventory and storage in one list, best earners first (quantity × price). The same
  item in both places adds up, and each row says where it is; storage items need fetching.
- **Suggested price:** just under the cheapest asking price this week: 1% below, at least 1 meso,
  rounded down to 3 significant digits (160 becomes 159, 4,000 becomes 3,960). Under 2 mesos it
  keeps two decimals, for arrows and the like. You can edit it, with the `10k` and `1.5m` shorthand.
- **My shop:** tick an item to add it, then set quantity and price. A shop holds 18 items, so it
  shows `3 of 18`. The list is saved, and shows what it earns if everything sells. You keep it open
  beside the game and type the prices into the game's To sell box yourself.
- **Needs a look:** shared-icon and unknown slots, kept apart, with no price. Hovering a scroll in
  the game moves it to Can sell.
- **Checking a match:** Show captured puts each slot's picture next to its matched icon.
- **Type filter and this week's prices** (asked for 2026-11-08): filter buttons by type (Equip, Use,
  Set Up, Etc), and cheapest, typical asking and sold for beside each suggestion. A shop line's price
  is picked like a watch target, from those prices, with the same control (`src/prices/PriceEditor.tsx`).
- **Items that can't be traded** aren't filtered out: you just don't tick them.
- **Trust:** the Low data mark stays, and a suggestion still shows. If the cheapest listing stands
  alone, under 60% of the next one, the row says so and the suggestion goes by the next one, because
  undercutting a misread or a dumped item loses money. Comparing with the median didn't work: it
  flagged 28 of 40 items, against 2 of 52 for this, both plainly odd (200 next to 999). Each tab says
  when it was last read, or that it never was.
- **States:** nothing read yet, a tab not read yet, no price this week (listed last), and an item on
  the shop list that has left your inventory (marked, not removed).
- **No gold button:** the window's one gold action stays Scan.

Your data on 2026-11-04: of 65 different items, 38 had enough data for a price, 20 had low data
and 7 had none this week.

## Whose inventory

The inventory window doesn't say which character it belongs to. For now there's one character
(2026-11-01), so no picker: every inventory reading is that character's. The tables still store
an owner per slot, so a second character later only needs a picker in scan setup, not a
migration of the data. Storage belongs to the account, not to a character, so it's stored as
its own owner.

## Storage in the database

What you have _now_ matters more than history:

- `inventory_slots`: owner (`character` or `storage`), tab, slot number, state (`item`, `shared` or
  `unknown`), item, the items sharing the icon, quantity, the slot's picture, seen at. Reading a
  slot replaces what was there, by the rules in `electron/reading/inventory-slots.ts`.
- `inventory_tabs`: when each tab was last read, which an empty tab can't show through its slots.

A second character would be another owner, so there's no `characters` table until then. Mesos
aren't stored: nothing needs them yet.

A slot's number counts from the top of the tab, not the screen: scrolled down 2 rows, the
top-left slot is slot 10. See [Scrolling](#scrolling-2026-11-18).

## Scrolling, 2026-11-18

Until now each grid was read as one screen of 30 slots: the tabs had grey bars, and storage was
only read with its handle at the top. With an expanded inventory, scrolling made every position
show another item, so each step rewrote about 27 slots, and what was saved was the last screen
seen. Measured on kept frames (`test/fixtures/inventory`, the `*-scroll-*` crops):

- **A tab that fits** has grey arrows and no handle. One that doesn't has blue arrows and a blue
  handle.
- **The handle is always 25 px tall**, and its top always moves over the same distance: 152 px in
  storage's two bars, 151 in the inventory window's. Storage's 10 rows move it 38 px a row; an
  Etc tab of 7 rows moves it the whole way for its one row. So the handle gives how far down you
  are as a fraction, not the row.
- **How many rows a tab scrolls** is learnt from the first step the scan sees: the grid moves up
  by whole rows, so comparing it with the last crop gives how many rows moved, and the handle how
  far that is. From then on the handle alone gives the row. Learnt per tab for the scan, shared
  by the inventory window and storage's right side. A position between two of the tab's steps
  means the tab grew: it's learnt again.
- **Scrolled before the scan started** (2026-12-31): there's no step to learn from, so main reads the
  icons and looks for them among the tab's stored slots (`findFirstSlot`). At least 60% must fit in
  one place, clearly more than anywhere else, and the handle must allow it. Remembering the rows from
  last time wouldn't do: at the bottom every number of rows fits, so a tab that grew would be read
  one row off.
- **Until then** a scrolled grid isn't read; at the top it is. A hidden handle (the cursor on it)
  isn't read either. A tooltip's fill is blue like a handle, so while one is open the grid is
  where it was last seen.

`src/vision/scrollbar.ts` reads the bar and learns the rows, `src/vision/grid-reader.ts` sends the first slot
with each read, and `electron/reading/inventory-read.ts` adds it to each position.

## Names after items move, 2026-12-31

A name from a tooltip stays while the slot's icon fits it. When the game closes a gap or sorts the
tab, another scroll with the same icon can land there and take the name: seen on a real Use tab,
where every scroll moved up a slot and _Shield Accuracy_ stayed behind. That slot's own pixels are
the same, so `movedFrom` looks at the slots around it. Dragging changes two slots at most, so three
slots holding another item, or one plus one that emptied or filled, means the items moved. From
there on the names are dropped, and those scrolls go back to Needs a look until you hover them.

Not caught: a small move whose other end is scrolled out of sight.

## Steps

1. Fixtures: done, in `test/fixtures/inventory`. Take more with **Settings → Collect test
   frames**, which keeps frames as the scan gets them from the capture helper, then
   `npm run fixture`. Screenshots won't do: they differ from the scan's frames in small ways.
2. The exactness test from step 1 of matching. Done, see above.
3. Detect the inventory and storage windows in the scan loop next to the shop, and which tab is
   open. Done: `src/vision/grid-watcher.ts` and `src/vision/inventory-window.ts`. It finds the inventory by its
   title and storage by its ORGANIZE ITEM button, near the last spot, and searches the whole frame
   every 5 s for a window that isn't open, but never with a shop open. Tested on stream frames, not
   yet in a live scan. Measure what those searches cost a look.
4. Icon matching and quantity reading. Done: `electron/reading/icon-matching.ts` and
   `electron/reading/digits.ts`, tested on the fixtures.
5. Tooltips name the shared-icon slots. Done: `src/vision/slot-tooltip.ts` finds the box and the slots it
   could belong to, `electron/reading/tooltip-name.ts` picks the name, and a name lasts until the slot's
   pixels change.
6. The tables and an Inventory screen. Reading and the tables are done: `src/vision/grid-reader.ts` sends a
   grid's crop when it changes, and `electron/reading/inventory-read.ts` reads it on a worker thread
   (`electron/reading/icon-worker.ts`), so neither the scan nor a window waits. A first read takes about
   5 s, with the icons loading once; unchanged pixels take 14 ms. What the screen needs is done too:
   `src/inventory/sell-list.ts` (ranking and suggested prices), `electron/prices/inventory-overview.ts` (its data,
   and the shop list). The screen: `src/inventory/InventoryView.tsx`, reviewed on sample data in the review
   database. A fresh install fetches the icons itself at startup, two at a time, and notes the 170
   that maplestory.io doesn't have so it doesn't ask again.
7. Done: **sell list.** Items you have, each with its lowest asking price, Low data mark
   ([low-data-plan.md](low-data-plan.md)) and a suggested price. Leave out items that
   can't be traded (check whether maplestory.io's item data says so).

## The tricky parts

- **Scan speed.** More windows to detect means more work per look. Build this after
  [scan-speed-plan.md](scan-speed-plan.md), so detection is already cheap.
- **Wrong matches are silent.** A wrong item with the right quantity looks believable. Show
  the matched icon next to the captured one in the Inventory screen, so mistakes are easy to
  spot and fix.
