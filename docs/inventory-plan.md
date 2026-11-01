# Plan: scan your inventory and storage

Written 2026-11-01. Not built yet.

## The idea

While scanning, the app also reads your inventory and storage when they're open, so it knows
what you have. Later that becomes a list of what you could sell in your own shop, priced from
the data the scans collect.

Read-only, like shop scanning: you open the windows, switch tabs and scroll; the app watches.

## What the game shows

From screenshots, 2026-11-01:

- **Inventory:** tabs Equip, Use, Set Up, Etc, Cash, Deco. A grid of 4 columns by 6 rows with a
  scrollbar. Mesos at the bottom. The open tab is highlighted.
- **Storage:** two grids side by side. On the left the storage itself (one "All" tab, 5 columns),
  on the right your inventory (tabs Equip, Use, Set up, Etc; no Cash or Deco).
- **No names**, only icons. The quantity is in the icon's bottom left corner, in the same digit
  font as a shop row's stock ([stock-sales-plan.md](stock-sales-plan.md)), so one digit
  reader serves both. Equipment shows no number.
- A **selected** slot is tinted pink (the first slot of the right grid in the storage
  screenshot). Its icon won't match: skip it, like rows covered by the cursor.

## Matching icons

The item has to be recognised from its icon alone.

1. **Find out how exact it can be.** We already download icons from maplestory.io
   (`electron/item-icons.ts`). Put one on the slot's background colour (icons are transparent
   PNGs) and compare it with the same item cut from a screenshot. If the pixels are identical,
   matching is a lookup: hash the icon's pixels, skipping the corner where the digits are, and
   look the hash up. Same idea as the OCR cache. If they differ slightly, fall back to the best
   score among candidates (template matching, which the shop detection already uses).
2. **Fewer candidates per tab.** `items.category` already holds Equip, Use, Setup, Etc and
   Cash, the same split as the inventory tabs, so an Etc slot only compares with Etc icons.
   Check what the Deco tab holds.
3. **All candidate icons, once.** Matching needs every non-cash icon up front, not only the
   ones Lookup has shown: about 2,650 downloads. Fetch them once, slowly (the store already
   limits itself to 4 at a time), and keep them in the existing cache.
4. **Icons that look alike.** Some items share an icon (scrolls of one kind with different
   success rates, for example). Those slots stay "one of these" until you hover them: the
   tooltip shows the name, as in [tooltip-plan.md](tooltip-plan.md). Or you pick once and the
   app remembers it for that slot until the slot changes.

A bonus: the same matcher can recognise the icon on a **shop row**. That settles many truncated
names without a tooltip.

## Whose inventory

The inventory window doesn't say which character it belongs to. For now there's one character
(2026-11-01), so no picker: every inventory reading is that character's. The tables still store
an owner per slot, so a second character later only needs a picker in scan setup, not a
migration of the data. Storage belongs to the account, not to a character, so it's stored as
its own owner.

## Storage in the database

What you have _now_ matters more than history:

- `characters`: name.
- `inventory_slots`: owner (a character or storage), tab, slot number, item, quantity, seen at.
  Reading a slot replaces what was there.
- `inventory_mesos`: owner, amount, seen at (OCR, like prices).

The slot number needs the scroll position: read the scrollbar's thumb, or recognise rows seen
before, as the shop does. Check whether the grid scrolls by row or by page.

## Steps

1. Fixtures: every inventory tab, the storage window, a selected slot, quantities of 1–4
   digits, the grid scrolled.
2. The exactness test from step 1 of matching. It decides the approach.
3. Detect the inventory and storage windows in the scan loop next to the shop (calibrated
   once, like the shop), and which tab is open.
4. Icon matching and quantity reading, with tests on the fixtures.
5. The tables and an Inventory screen.
6. Later: **sell list.** Items you have, each with its lowest asking price, Low data mark
   ([low-data-plan.md](low-data-plan.md)) and a suggested price. Leave out items that
   can't be traded (check whether maplestory.io's item data says so).

## The tricky parts

- **Scan speed.** More windows to detect means more work per look. Build this after
  [scan-speed-plan.md](scan-speed-plan.md), so detection is already cheap.
- **Wrong matches are silent.** A wrong item with the right quantity looks believable. Show
  the matched icon next to the captured one in the Inventory screen, so mistakes are easy to
  spot and fix.
