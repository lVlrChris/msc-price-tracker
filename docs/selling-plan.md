# Plan: selling mode

Written 2026-11-28. Built the same night, steps 1 to 5; not yet tried in a live scan.

## The idea

When you set up your own shop in the game, the scan panel turns into a selling view: the item
you're hovering in your inventory, with what it goes for, and your My shop list under it. You
type the prices into the game's To sell box yourself, as now; the app still never sends input.

## Agreed, 2026-11-28

- **It turns on by itself** when your own shop is on screen. There's no switch.
- **Your shop is the same window** as the shops you browse, with your title and your name.
- **Your own rows aren't saved as prices.** They would pull the suggested price towards your own,
  and the next suggestion would undercut you.
- **It shows in the scan panel**, beside the game.

## What your shop looks like, 2026-11-28

From one frame of your open shop (`test/fixtures/shops/own-shop-open.png`):

- **The shop finder already finds it.** It anchors on the visitor's buttons (Seller Info / Buy
  Item / Leave Store, `src/assets/shop-buttons.png`), and the owner's buttons have the same shapes
  and colours. So until now your own shop was read and saved like anyone's: that frame's scan
  saved your 6 rows with seller Chrisen.
- **Only the labels differ:** SOLD ITEMS / OPEN STORE / CLOSE STORE. The middle one is greyed once
  the shop is open, so it isn't used. `src/scan/own-shop.ts` compares the top and bottom labels, as
  light pixels, with both sets of labels kept in the code as pixel art, and takes the closer
  one. Light means every channel over 140: the peach labels of stream frames pass, the button
  fills don't. Tested on all 31 shop fixtures: 30 visitor shops (stream and exact frames), 1 own.
- **Before Open Store** (session 998, `test/fixtures/own-shop/before-open.png`): SOLD ITEMS is
  green and OPEN STORE lit, but the labels' light pixels are the same, 0 of 924 off.
- **The first live try didn't turn on** (2026-11-28): the shop finder's anchor is your
  calibration's crop of the visitor's BUY ITEM / LEAVE STORE, and on your buttons it scores just
  around the 0.9 threshold: 0.908 open, 0.899 before Open Store. So your shop counted as no shop.
  Its best spot is still your buttons, so the scan now asks `isOwnShop` there whatever the score,
  and `isOwnShop` has to hold on its own: at most 100 of the 924 pixels off the owner's labels
  (a visitor's are about 363 off, a dark spot 279).

## What it shows

- **The focused item:** the last item you hovered. It stays when the tooltip goes, because you
  hover an item, drag it to the shop and then type its price with nothing hovered. With it: how
  many you have (carried and stored), cheapest, typical asking and sold for this week, what an NPC
  pays, the Low data mark, and the suggested price each. Under that, its line on your list with
  the Inventory tab's price control, or Add to shop (everything you have, at the suggested price,
  as ticking it in the Inventory tab does).
- **Your list:** the Inventory tab's My shop list (`shop_list`, `src/inventory/shop-list.ts`) as ledger lines:
  what to type in ("2 × 100", "20 items"), the price per bundle, and a line that has left your
  inventory or waits in storage. The focused item's line is marked and scrolled into view. The
  heading says how many of 18 and what the shop earns if everything sells.

## How it's built

1. **The hovered item, for every tooltip** (`electron/reading/inventory-read.ts`). Until now a slot's
   tooltip only named shared-icon slots (scrolls), to store which scroll it is. Now every tooltip
   settles the hovered item: when the slots the cursor could be on all hold the same item, without
   reading the title (`hoverBySlots` in `electron/reading/inventory-slots.ts`); otherwise the title picks,
   as it did for scrolls. `GridResult.hover` carries it: an item, unsure, or null without a
   tooltip.
2. **Your shop, found** (`src/scan/own-shop.ts`), right after the shop finder in the scan loop
   (`src/scan/ScanPanel.tsx`). Your shop is never sent to main, so nothing is read or saved and there's
   no OCR cost. To the rest of the loop it's no shop: whole frames keep coming and your inventory
   is looked for (the grid watcher doesn't search while a shop is open). Measure scan speed counts
   those looks as `own-shop`.
3. **The selling view** (`src/inventory/SellingView.tsx`), in place of the shop's rows, with "Selling" in the
   header. Its data comes from `useInventoryOverview` (`src/inventory/use-inventory-overview.ts`), which the
   Inventory tab now uses too. Main sends `inventory:changed` to the scan panel as well as the main
   window, so it reloads when a scan saves a slot.
4. Reviewed on sample data in a harness page (both themes, 520 and 440 px, every state).
5. **Why a hover didn't take** (2026-11-28, after the first live try missed some hovers). A line
   above the focused item says what the scan makes of the tooltip right now (`src/vision/hover-line.ts`):
   no window open, no tooltip in sight, the item, or a miss and why. Misses: the tooltip was seen
   but not which slot it's for (`TooltipSeen` from `src/vision/grid-reader.ts`; a grid's first look, before
   its scrollbar was seen, can't place one), the slot under it isn't read yet (`unread`), or the
   title read fits none of the items there (`no-match`, with what was read). While selling, each
   miss is logged once, and with Collect test frames on its frame is kept as `slot-missed`, at
   most every 10 seconds. Since 2026-12-31 also outside your own shop, and when the item was told
   but not its slot. A hover the scan never saw still reads "No tooltip in sight": the
   windows are looked at every 500 ms, so a quick hover can fall between two looks.
6. **The tooltips it missed** (session 1065, 5 kept `slot-missed` frames). Your inventory sits at
   the window's right edge, so the game pushes a tooltip in from there, and where it is points at
   the slots to the left: Topaz Ore read against Emerald and Opal Ore. Over the window's frame the
   box's left edge was also found too far left, so it fitted no slot at all. Now, when the slots
   under the cursor don't fit the title, main looks for it among every item in the tab
   (`hoverInTab`), and the inventory sends a tooltip that fits no slot too (storage doesn't: its
   other grid is beside it). Only the item, never the slot, so nothing is saved from it. Two
   matching rules came with it (`electron/reading/tooltip-name.ts`): a name starting inside a word costs
   an edit ("Opal Ore" was nearly found in "Topaz Ore"), and a longer name holding the best one
   wins when at most one edit further ("Topaz Qre" is Topaz Ore, not Topaz).

## Left

- Try it in a live scan again, after the anchor fix: open your shop with your inventory open and
  hover items.
- The 6 rows already saved from your own shop (session 932, seller Chrisen) are still in the
  prices. Remove them or not.

## Later, maybe

Both kept on 2026-12-12, in the backlog in [plan.md](plan.md#backlog).

- Hovering a row in your own shop focuses that item too (`electron/scan/hovered-listing.ts` reads a shop
  row's tooltip).
- Ticking off list lines as they appear in your shop.
