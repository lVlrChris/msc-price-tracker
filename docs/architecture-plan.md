# Plan: architecture

Written 2026-11-08, from an architecture review of the working tree (the
`improve-codebase-architecture` skill). Seven ways to make modules **deep**: a small interface
with a lot of behaviour behind it, so that one concept is understood, changed and tested in
one place. #1 and #6 are built. The rest were kept on 2026-12-12 and are in the backlog in
[plan.md](plan.md#backlog).

Terms used below:

- **Interface:** everything a caller must know: signatures, types, ordering rules, error modes.
- **Shallow:** the interface is nearly as big as what it hides.
- **Seam:** a place where behaviour can be swapped without editing callers. **Adapter:** what
  plugs into it. One adapter means the seam is only hypothetical; two make it real.
- **Locality:** what you need to change lives in one place. **Leverage:** what callers gain per
  thing they learn.
- **Deletion test:** inline the module into its callers. If complexity concentrates, the module
  earns its keep. If it just moves, the module is shallow.

## 1. The open shop visit: one module settles each row (built 2026-11-08)

"Which listing is this row, and which item is it?" is answered in four places during a scan:

- **Four definitions of "the same listing":** `listingKey` in `electron/scan/listings.ts`,
  `listingKey` in `src/scan/ScanPanel.tsx`, `sameListing` in `src/slot-memory.ts`, and the SQL in
  `identifyListing` (`electron/catalog/item-matching.ts`).
- **Two slot memories:** the renderer's starts over when the seller changes; the main
  process's starts over when the visit changes.
- **A hover result is passed between processes by slot number.**

The idea: one main-process module owns the open visit and returns each row already settled:
its item, its shown name, its price context, its watch match.

### Decided (2026-11-08)

- **It lives in the main process.** Main already has the database, the catalog and the hover
  memory, and three of the panel's four per-frame requests went there anyway.
  - Rejected, a renderer module with an `Io` seam: it keeps four requests a frame, and main
    would still need its own slot memory.
  - Rejected, splitting identity (main) from verdicts and watches (panel): two places would
    still decide about one row.
- **One request per frame: pixels in, finished rows out.** The panel draws each frame once,
  so no row changes from raw to corrected. Rows appear a little later than today, by however
  long the save and lookups take (not measured yet). This overlaps with #3's
  `readShopFrame`.
- **One slot memory, which starts over when the visit changes.** The panel's copy started over
  when the seller name changed, so a seller misread within the same visit lost the rows hidden
  under a tooltip.
- **The module also reports what's new in a frame:** a new or returning shop, a row named by a
  tooltip, a watch at or below its target. The panel only plays the sound and writes the log.
  The "announce once per visit" memory moves into the module.
- **Tests use a fake store.** The module talks to a small Store interface: save a snapshot,
  look up names, price context, watchlist. The app plugs in Postgres; tests plug in memory.
  The SQL itself stays untested until #4.
- **Database down: rows still come back, with a warning.** They're decided as far as they can
  be without it (OCR names, items settled by icon). No verdicts or watch marks, and "Not
  saved" shows as today.

### Built

- `electron/scan/shop-visit.ts` (`createShopVisit`, with a `VisitStore` seam), tested in
  `shop-visit.test.ts` with an in-memory store. The panel calls one IPC, `shops:scan`.
- **Deleted:** `src/slot-memory.ts` and its test; the panel's `listingKey`, `rowItem`,
  `shownName` and `Names`; the IPC calls `ocr:read-shop`, `shops:save`, `items:resolve-names`,
  `items:price-context`, `watchlist:match` and `captures:keep` (keeping a capture happens in
  `shops:scan`). No other screen used them. Also deleted: the validators only those calls used.
- **Bug fixed:** the panel's `listingKey` left out `soldOut`, so a watched row that sold out kept
  its key, `watchAskedFor` skipped asking again, and the "at target" mark stayed up. The module
  uses the one `listingKey` in `electron/scan/listings.ts`, and a test covers it.
- **Checked in play:** every scan since 2026-11-08 goes through `shops:scan`.

## 2. One IPC contract table (Strong)

IPC (inter-process communication) is the messages between windows and the main process.

- **Files:** `electron/main.ts` (40 handlers), `electron/preload.cts`, `ShellApi` in
  `shared/types.d.ts`, `src/shell-api.d.ts`.
- **Problem:** every new call means four edits: a channel string and a validator in main, the
  same string in preload, a signature in `ShellApi`, and the caller. 22 of the 23 commits that
  touched preload also touched main and types.
  - Validators are optional. Some are copied: `items:overview` restates `isItemRef`,
    `shops:save` restates `SaveShopInput` in about 45 lines.
  - Which window may call what is scattered through `event.sender` checks.
  - None of it can be tested, because it all sits inside `app.whenReady()`.
- **Idea:** one table, with one entry per call: channel, validator (required), the window
  allowed to call it, whether it needs the database, and the handler. Preload and the
  `ShellApi` type are derived from the table, and main registers from it. A test checks every
  entry against bad input and window permissions, without Electron.
- **Independent of #1.** Lower risk, and a good warm-up.

## 3. An icon library module, and one "read shop frame" (Strong / Worth exploring)

- **Files:** `electron/main.ts` 223-235 and 321-366, `electron/reading/inventory-read.ts` 53-148 and
  258, `icon-worker.ts`, `icon-presence.ts`, `shop-icons.ts`, `item-icons.ts`, and `ocr.ts`
  `readShop`.
- **Problem:** "is the icon cache current" is three states that main must reset in the right
  order:
  - the worker's loaded icons (`reload`);
  - `icon-presence`'s folder listing (`forgetIconList`);
  - the worker's item list, loaded once at start. Item imports don't tell the worker.

  Also, the shop's icon reader (`readShopIcons`) lives in the inventory reader, and the order
  of steps for reading one shop frame exists only inside an IPC handler.

- **Idea:** an icon library module owns the cache folder, the downloads, which items have icons,
  the worker and its reloads. It answers two questions: icons of shop row cells, and icons of
  grid slots. One `readShopFrame` returns finished rows, and main only registers it. Tests run
  it on `test/fixtures/shops` with a fake OCR and a fake icon adapter.

## 4. One definition of a listing's item and price each (Worth exploring)

- **Files:** `electron/catalog/item-group.ts`, `electron/prices/prices.ts` (`ITEM_ID`, `UNIT`),
  `price-context.ts`, `watchlist.ts`, `item-listings.ts`, and `rowItem` in `ScanPanel.tsx`.
- **Problem:** the rule "disputed → none, else its own item, else the name match" is written in
  raw SQL, in Drizzle and in TypeScript, and the copies point at each other in comments.
  - "Price each" (`price / coalesce(bundle, 1)`) is written three times.
  - None of these queries has a test, because the database is one global with no second
    adapter.
- **Idea:** deepen `item-group` into the one place for a listing's item, group name, price each
  and "counts towards prices". An in-process Postgres for tests (PGlite) would make the database
  a real seam.

## 5. Which shop visit a capture belongs to (Worth exploring)

- **Files:** `saveShopSnapshot` in `electron/scan/shop-snapshots.ts`, and `stillSameShop`,
  `shopMoved`, `pickNewRows` in `electron/scan/listings.ts`.
- **Problem:** the decision runs:
  1. the open visit, if it's the same shop in the same place;
  2. else the latest visit by seller (or by title, when no seller was read) within 2 h, in the
     same place;
  3. else a new visit.

  It's woven into a 180-line transaction, between SQL statements, so it can't be tested
  without a database. That's where misread-seller and sprite-over-title cases
  ([ocr-edge-cases.md](ocr-edge-cases.md)) would go wrong.

- **Idea:** a pure "choose the visit" step over candidate visits fetched for the capture,
  separate from writing the snapshot. Or test the whole save against #4's test database. It
  may end up inside #1's module.

## 6. A shop watcher, like the grid and place watchers (Worth exploring)

- **Files:** `runScan` in `src/scan/ScanPanel.tsx` (about 370 lines, about 20 mutable variables).
  For comparison: `grid-watcher.ts`, `grid-reader.ts`, `place-watcher.ts`.
- **Problem:** the grid and place steps each have a module with an `Io` seam (a game adapter
  and a test adapter). The shop step, the core of the app, is inline in a React file and can't
  be tested. It covers finding the shop, skipping unchanged pixels, cropping, carrying over the
  open visit, the resets on close or visit change, the overlay, and keeping captures.
- **Idea:** a shop watcher with an `Io` seam. `runScan` keeps only the window and the session.
- **Do it after #1,** or it inherits #1's per-visit state.
- **Done 2026-11-29**, differently: `src/scan/shop-watcher.ts` says whether a shop is open, whose and
  where (with an `Io` seam and tests on the shop fixtures), and `src/game/screen-watcher.ts` runs the
  one loop. `runScan` is gone: reading a shop is `src/scan/shop-reader.ts`, one job among several
  ([game-panel-architecture.html](game-panel-architecture.html)).

## 7. Name fitting stays inside name-matching (Speculative)

- **Files:** `electron/catalog/name-matching.ts` (exports `TRUNCATION`, `CHARS_PER_EDIT`, `normalize`,
  `editDistance`), `nameFitsTitle` in `hovered-listing.ts`, `watch-match.ts`,
  `tooltip-name.ts`.
- **Problem:** `hovered-listing` rebuilds the cut-off-name rule from `name-matching`'s
  constants. `tooltip-name` has a third tolerance rule, and nothing explains the differences.
- **Idea:** move "does this row's name fit that full name" into `name-matching`, stop
  exporting its constants, and document the tolerance levels there. Cheap, but it causes
  little friction today.

## Considered, rejected

- **`ItemCard`, `InventoryView`, `PricesView`:** big but presentational. Their logic is already
  in pure, tested modules (`sell-list`, `shop-list`, `headline`, `verdict`).
- **`TargetEditor`:** thin, but it saves two callers from repeating 10 labels. `PriceEditor`'s
  15-prop interface is wide; look again once that work settles.
- **Deep and tested through their own interfaces:** `row-identity`, `icon-matching`,
  `shop-icons`, `digits`, `pixels`, `template-match`, `place-reading`.
- **`item-group`:** small, but it concentrates a rule for three callers. It's the seed of #4.
