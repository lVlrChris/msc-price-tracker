# Plan

What's built and what's next. Product decisions are in [PRODUCT.md](../PRODUCT.md), the look in
[DESIGN.md](../DESIGN.md). This replaces the first plan (2026-10-25), which assumed automatic
pagination and an overlay-only UI.

## Built

| Area        | State                                                                                                                                                                                                                                                                                        |
| ----------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Stack       | Electron + React + TypeScript, PGlite (Postgres in WebAssembly, in a worker thread), OpenCV.js (template matching), Tesseract.js (OCR), Drizzle ORM (schema in TypeScript, drizzle-kit migrations); some queries still plain SQL                                                             |
| Capture     | Window picker; native-resolution stream capture that works while the game is covered                                                                                                                                                                                                         |
| Detection   | Calibration (shop + anchor), aligned to a built-in button image; shop found per frame                                                                                                                                                                                                        |
| Reading     | Names, prices, bundles, title, seller, sold-out rows; rows covered by tooltips or the cursor are skipped; parallel, cached OCR                                                                                                                                                               |
| Storage     | Sessions → shop visits → snapshots → price records; duplicate rows skipped per visit (2 h gap)                                                                                                                                                                                               |
| Scanning    | Read-only: the user scrolls, the app watches, looking at every new frame (no interval). One scan = one session, closed on End, on closing the panel, or at the next start after a crash                                                                                                      |
| Shop visits | One visit per seller per session, so a title hidden by the seller's sprite can't split it (see [ocr-edge-cases.md](ocr-edge-cases.md))                                                                                                                                                       |
| Item names  | Items table and name matching (exact, prefix, fuzzy), hover tooltips identify cut-off names per listing, item icons, a shop row's icon narrows its name ([inventory-plan.md](inventory-plan.md#shop-rows-by-icon-2026-11-08))                                                                |
| Main window | Meso Drops design (DESIGN.md). Tabs Prices, Sessions, Settings; gold **Scan** button. Prices: search, item list (one line per item), item card with lowest, median and a 7-day chart, data bar. Sessions: a plain history table                                                              |
| Scan panel  | Its own window beside the game, starts by itself. Current shop's rows in shop order with ✓ / ⚠ / covered marks, full names (tooltip or item list, OCR corrections shown), sold rows, counts, event log. Problems: no shop, no shop for 2 min, game minimised, window lost (it keeps looking) |
| Setup       | In the main window, only when something is missing: window picker (large previews), calibration on a full capture with a live test                                                                                                                                                           |
| Settings    | Game window, calibration, Collect test frames (whole frames + what the scan read, for test fixtures), developer checks                                                                                                                                                                       |
| Windows     | Both reopen where you left them                                                                                                                                                                                                                                                              |
| Tests       | Vitest unit tests (parsing, dedupe, pixel checks on real fixtures) and an OCR integration check (12 fixtures)                                                                                                                                                                                |
| Repo        | Private on GitHub, one commit per change                                                                                                                                                                                                                                                     |

## Next, in order

### 1. Item detail (main window)

The hot path: "what does this item go for?" Prices (search, item list, item card with a 7-day
chart, data bar) is done, and the card now holds the whole item.

- Done: everything about an item on the Prices card, beside the list (`src/prices/ItemCard.tsx`): the
  figures plus the 7-day range, the chart with 24h / 7d / 30d, and a listings table with
  For sale / Sold / Low confidence filters (`getItemListings`). Built first as a separate
  item screen; merged into the card because two screens for one item was too much.
- Dropped: the wireframe's "Is this a good price?" box (not wanted). The scan panel's
  arrows still say cheap or pricey while scanning.
- Changed from the wireframe: low-confidence readings are **shown** by default, not hidden.
  In real scans most low-scored readings are right (183 of 2,395 score under 70), and they
  count in the figures, so hiding them made "cheapest 4,900" point at a row you couldn't see.
  Deciding which readings to leave out of the figures belongs to "To fix" below.
- Known gap: stacks. The Prices figures and the chart use the whole listing price, the price
  check and the scan panel's arrows the price each, so "5 for 300,000" counts as 300,000 in
  one and 60,000 in the other. Per-unit figures everywhere is the "per-unit price" item in
  step 2.
- Done: chart ranges, 24h (by the hour) / 7d / 30d; the figures stay on the week, as in the
  wireframe ("median · 7d").
- Done: the listing drawer, from any row of the card's listings table: what OCR read on the
  price line (with its confidence), the name OCR read and how it became the item, shop and
  seller, when (and the scan session), and the visit's row count. The wireframe's row crop
  and Edit / Exclude buttons come with step 2 (crops are only stored for flagged rows).
- Done: the Prices view groups listings by item (tooltip item, else the name's match), falling back to
  the raw name for listings with no item.
- Shares its price comparison with [price-verdict-plan.md](price-verdict-plan.md).

### 2. Corrections and "To fix"

Planned from the real scans: misread prices are rare (low
OCR confidence and price outliers are nearly all right), so what needs a person is mostly which
item a cut-off name is. Done: spaced thousands and empty slots, per-unit prices for stacks,
correct or exclude a reading (from the listing drawer). Parked as too manual: picking the item
for a cut-off name one listing at a time, and the To fix list that would mostly hold those. Row
crops wait until a misread needs one. Dropped 2026-12-12: those two, row crops and fixing from
the scan panel. Icons and tooltips settle cut-off names without a person.

### 3. Item names

- Done: `items` table (the game's item ID as key), imported once from maplestory.io:
  `https://maplestory.io/api/MCW/1/item` (region `MCW` = Classic World, ~7,400 items, ~2,650 not cash).
  meowdb.com has no public API and requires permission for scraping.
- Done: `item_name_matches`: raw OCR name → item ID, with the method (exact, prefix, fuzzy,
  manual) and the number of candidates. Fixing one match fixes every listing with that name.
  Matching: exact name; truncated names by prefix, only when a single name fits; misreads by edit
  distance (1 edit per 7 characters). Never a guess between different names: those stay unmatched.
- Done: truncated names that fit several items ("Overall Armor DEF Scroll..." = Lesser,
  Greater, ...) are identified per listing from the hover tooltip ([tooltip-plan.md](tooltip-plan.md)).
  The scan panel shows the full name.
- Done: item icons, fetched from `/api/MCW/1/item/{id}/icon` the first time they're needed, cached
  in the app's user data folder, served to the renderer through the `item-icon:` protocol.
- Done: group listings by matched item.
- Done (2026-11-08): what an NPC pays per item (`items.npc_price`), from each item's details
  (`/api/MCW/1/item/{id}`, `metaInfo.price`), fetched in the background for items without one
  (2,655 requests on the first start, none after). No price there counts as 0, as in the game.
  It rides along on the price context, for two uses: a scanned listing under it is marked in the
  scan panel and the overlay (buy it, sell it to an NPC), and the Inventory's suggested price
  never goes under it. In real scans, most equips listed under their NPC price had sold out.
- Done (2026-11-13): the NPC price in more places. The item card has an "NPC pays" fact (shown
  even when nothing was listed this week), the target panel offers "What an NPC pays", the
  Watchlist shows it under each target, and a My shop price says when an NPC pays more.
  What an NPC shop _charges_ isn't in maplestory.io (item details carry only `metaInfo.price`;
  an NPC's details only say `isShop`), so buy prices would need reading NPC shops in the game.
- Done (2026-11-13): one outlier rule for every price (`electron/prices/outliers.ts`), replacing the
  placeholder rule, the renderer's copy of it and the Inventory's "stands alone" check. On the
  real data it left out 215 of 7,148 listings across the 200 recent items, such as a 15,000
  Iron Ore among 299 to 666 and a Lemon read as 75 among 8,000s; gear like Work Gloves keeps
  its 1k to 500k range. The chart also draws your target and what an NPC pays as lines.
- Dropped 2026-12-12: confirming a truncated name once and remembering the match (too manual).

### 4. Scan panel

- Done, with changes from the first wireframes: the panel is its own window and the main window stays
  open; setup and calibration live in the main window (and Settings).
- Dropped 2026-12-12: the To fix count, with the To fix list.
- Dropped: a session summary after End (not wanted).
- Done: a Look up button on each read row opens the item in the main window's Prices tab.

### 5. Overlay

Planned in [overlay-plan.md](overlay-plan.md). Done: the window locator (where the game window is
on screen, from its capture handle, via one long-lived PowerShell), the overlay window (follows
the game, hides when it's covered) and its marks (unsure, cheap, watched, at target). Left:
calibration through the overlay.

- Transparent, click-through window over the game, marking rows ✓ / ⚠ / ░.
- The game window's screen position comes from its capture handle, through the window locator
  (`electron/game/window-locator.ts`).
- Calibration drags on the game through the overlay.

### 6. Finish

- Design pass with the impeccable skill: done for Prices, the scan panel, setup and Settings.
  Dropped 2026-12-12: a pass on the Sessions table, and a log file for scan problems.
- GitHub Actions: done (`.github/workflows/build.yml`). Lint, type-check and tests on every push;
  the installer on request. Releases by release-please (`release.yml`): merging its release PR
  tags, creates the GitHub Release and attaches the installer. The format check is left out until
  the committed files are formatted.
- Windows installer: done (`npm run dist`, `electron-builder.yml`), ~170 MB. No database, Docker or
  .NET needed. The app has its own icon (2026-11-13, `build/icon.svg`, `npm run icon`). Still to
  do: code signing if SmartScreen's warning becomes a problem.

## Planned in their own files

- [scan-speed-plan.md](scan-speed-plan.md): scan as fast as you scroll. Done: ~14 looks a second.
- [overlay-plan.md](overlay-plan.md): marks on the game window while scanning.
- [low-data-plan.md](low-data-plan.md): which figure leads, and the Low data mark.
- [price-verdict-plan.md](price-verdict-plan.md): cheap / typical / pricey on scanned prices.
- [inventory-plan.md](inventory-plan.md): read your inventory and storage by their icons.
- [watchlist-plan.md](watchlist-plan.md): items you're looking for, marked while scanning.
- [map-plan.md](map-plan.md): the map each shop is in, read from the minimap.
- [training-plan.md](training-plan.md): training in the game panel, which shows it outside the
  Free Market by itself. EXP an hour, per map with a 5-minute grace, with a graph, read from the
  status bar. Built 2026-11-28.
- [crafting-plan.md](crafting-plan.md): the Crafting tab. Recipes from maplestory.io, a craft list, and
  what it needs against your inventory and storage. Built 2026-11-13.
- [selling-plan.md](selling-plan.md): selling mode. Built 2026-11-28. While your own shop is open,
  the scan panel shows the item you hover, what it goes for, and your My shop list.
- [own-shop-plan.md](own-shop-plan.md): what your own shop has for sale, each with the cheapest price
  elsewhere. Step 1 built 2027-01-01; sales come next.
- [sync-plan.md](sync-plan.md): the same data on the PC and the laptop, through a small service on the
  homelab. All six steps built 2026-12-20.

## Backlog

Not ordered. Kept in the review of 2026-12-12; each is described where it's linked.

Features:

- Equipment stats from the tooltip, so gear with better stats isn't an outlier among plain ones:
  most price outliers are real prices for better items ([tooltip-plan.md](tooltip-plan.md#5-later)).
- Calibration through the overlay, drawn at the game's real size
  ([overlay-plan.md](overlay-plan.md#steps), step 4).
- Code signing for the installer, so SmartScreen doesn't warn (step 6 above).
- Rows first saved without their icon looked at again, so more listings are identified by
  themselves ([inventory-plan.md](inventory-plan.md#shop-rows-by-icon-2026-11-08)).
- Selling: hovering a row in your own shop focuses its item, and My shop lines are ticked off as
  they appear in your shop ([selling-plan.md](selling-plan.md#later-maybe)).

Code ([architecture-plan.md](architecture-plan.md)):

- #2, one IPC contract table.
- #3, an icon library module.
- #4, one definition of a listing's item and price each, with database tests on PGlite.
- #5, which shop visit a capture belongs to, as a step that can be tested.
- #7, name fitting stays inside name-matching.

## Open questions

- Sold-out rows: tag per listing, or their own "sold at" headline figure (start with tags).
- When a reading counts as "needs fixing" (decide from real scan data).
- Stopping `npm run dev` takes two Ctrl+C presses, also with `node --run dev`; next step is to
  see which process is still running after the first one.
- Sessions 28–30 are empty, zero-length sessions (probably dev restarts); remove them or not.
