# MapleStory Price Tracker

Learning-first desktop app scaffold using Electron + React + TypeScript.

## Step 1 implemented: Electron shell

This repo currently demonstrates:

- Electron main process booting a BrowserWindow.
- Preload script exposing a safe API bridge (`window.shellApi`).
- React renderer calling IPC (`getShellInfo`) and rendering results.
- TypeScript across renderer and Electron processes.

## Step 2 implemented: PostgreSQL health check

A minimal, teachable slice that proves the main process can talk to Postgres,
without any app-specific schema yet:

- `electron/db.ts` - creates a `pg` connection `Pool` from `DATABASE_URL` (lazily,
  so the app doesn't crash on boot if the env var is missing) and exposes
  `checkDbHealth()`, which runs `SELECT NOW()` and returns `{ ok, serverTime }`
  or `{ ok: false, error }`.
- `electron/main.ts` - loads `.env` via `dotenv` at startup, and adds an IPC
  handler `db:check-health` that calls `checkDbHealth()`.
- `electron/preload.ts` - exposes `window.shellApi.checkDbHealth()` alongside
  the existing shell info bridge. Renderer code never touches `pg` or
  `DATABASE_URL` directly - only main process code does (`contextIsolation: true`,
  `nodeIntegration: false`).
- `src/shell-api.d.ts` - adds the `DbHealthResult` type shared between main and
  renderer.
- `src/App.tsx` - new "Database status" panel with a button that calls
  `checkDbHealth()` and shows the server time on success or the error message
  on failure.

Postgres in Docker, `pg` and `.env` were replaced by PGlite in step 16: there's no setup.

## Step 3 implemented: migrations

Replaced by Drizzle in step 12. The first version was a hand-written runner applying
`migrations/*.sql` in filename order, tracked in a `schema_migrations` table.

## Step 4 implemented: window capture

- `electron/capture.ts` - lists open windows with small thumbnails (`desktopCapturer`),
  used only for the picker.
- `src/capture.ts` - captures one full-resolution frame of a window via the
  `getUserMedia` video stream. This reads the window's own content even when other
  windows cover it (not when minimized), unlike `desktopCapturer` thumbnails.
- `src/CapturePanel.tsx` - pick a window and capture it.
- Shared IPC types live in `shared/types.d.ts` (types only, emits no JS).

## Step 5 implemented: automatic shop detection

- Calibrate once on a frame with a shop open: draw the whole shop window, then an
  "anchor" inside it that looks the same in every shop (the BUY ITEM / LEAVE STORE
  buttons work well), then save the template.
- `src/template-match.ts` - finds the anchor in each new frame with OpenCV's
  `matchTemplate` and derives the shop rectangle from it. Score >= 0.9 means a shop
  is open (measured: 1.000 with a shop, ~0.3 without).
- `src/opencv.ts` - loads OpenCV.js (13 MB WebAssembly) lazily on first use.

## Step 6 implemented: reading prices (OCR)

- `electron/ocr.ts` - crops each visible row's name and price lines, enlarges them
  4x, and reads them with Tesseract.js (local English data from
  `@tesseract.js-data/eng`, no downloads). Parses "1 for 12,999 mesos" into
  bundle size and price; skips empty slots.
- Row positions are measured relative to `src/assets/shop-buttons.png`. When you save
  a calibration, the app finds that image once and stores where it sits relative to
  your hand-drawn anchor, so rows line up to the pixel.
- Templates saved before this step are ignored; calibrate once more.

## Step 7 implemented: saving prices

- `migrations/004_create_price_records.sql` - one row per item seen, linked to a
  `shop_snapshots` row (one captured shop), which belongs to a `scan_sessions` row.
- `electron/shop-snapshots.ts` - saves a snapshot and its rows in one transaction
  to the running scan session. Validates rows from the renderer with a type guard.
- Start a session in the Scan sessions panel, capture a shop, click "Save to session".

## Step 8 implemented: shop identity and sold-out items

- Reads the shop title and seller name. The seller label is white text on dark blue
  that character sprites can overlap, so it's thresholded (keep only near-white
  pixels), padded, then cleaned to letters and digits.
- Marks greyed-out rows as sold out (darkest pixel of the name > 100; normal text ~1).
- `migrations/005_...sql` stores `shop_title`, `seller_name` and `sold_out`.

## Step 9 implemented: duplicate detection and automatic saving

- `migrations/006_create_shop_visits.sql` - a visit groups captures of one shop
  (same title + seller) within a session. Coming back to that shop within 2 hours
  continues the visit, even after browsing other shops (`VISIT_GAP_MS`).
- `electron/shop-snapshots.ts` - per listing (name + bundle + price + sold out), a row
  is saved only when a capture shows more copies than the visit has recorded. Scrolling
  saves only new rows; identical listings are kept; an item going grey is saved as a sale.
- Every capture with a shop is now saved automatically to the running session.

## Step 10 implemented: scan mode

- "Start scanning" keeps one video stream of the game window open (`openCapture` in
  `src/capture.ts`) and, every 2 s after the previous capture finishes, finds the shop,
  reads it and saves new rows. Identical shop crops skip OCR.
- `backgroundThrottling: false` in `electron/main.ts` keeps the loop running at full
  speed while the tracker window is behind the game.
- Workflow: start a session, start scanning, then browse and scroll shops in-game.
- Speed: OCR runs on up to 4 Tesseract workers in parallel, and every line's result is
  cached by its exact pixels, so scrolling only reads the newly visible row. Measured:
  new shop ~0.3-0.5 s, scrolled shop ~0.14 s, unchanged ~0.05 s. Interval down to 0.2 s.

## Step 11 implemented: tooltips and the cursor

- Before reading a row, `electron/ocr.ts` checks three lines that look identical in
  every clean row (the line above, the white underline, the line below). If a tooltip or
  the game cursor changed any of their pixels, the row is skipped and not saved; scan
  mode reads it on a later capture. Tested on 20 frames with tooltips: every row that
  was read was correct.
- A clicked (selected) row has an orange underline instead of white; both count as clean.

## Step 12 implemented: Drizzle

- `electron/schema.ts` - every table, described in TypeScript. This is the source of
  truth: change it, then run `npx drizzle-kit generate --name <what changed>` to write
  the migration into `drizzle/`. For SQL Drizzle can't infer (data fixes), use
  `npx drizzle-kit generate --custom --name <what>` and write the SQL yourself.
- `drizzle/` - generated migrations plus `meta/` snapshots. Commit them. You may fix a
  generated file before it is applied anywhere; never edit one after.
- `electron/db.ts` - `whenMigrated()` applies pending migrations once on startup, all in
  one transaction, tracked in `drizzle.__drizzle_migrations`. IPC handlers that query
  the database (`handleDb` in `main.ts`) wait for it.
- `drizzle.config.ts` - settings for the `drizzle-kit` CLI only.
- Snapshots no longer repeat their visit's session, shop title and seller.
- Before risky database work, back the database up: see step 16. (The `.dump` files in
  `backups/` are from the Postgres days, read with `pg_restore`.)

## Step 13 implemented: item list

- `electron/item-import.ts` - on startup, once the migrations have run, downloads
  maplestory.io's MapleStory Classic World item list (`/api/MCW/1/item`, one ~2.6 MB
  request) into `items` if that table is still empty. Re-running `importItems()` refreshes
  existing items instead of duplicating them (`onConflictDoUpdate`).
- `electron/item-catalog.ts` - checks each entry from the API before it's saved (pure,
  unit-tested): skips malformed entries and trims names.
- First import: 7,361 items. 91 of the 111 distinct names scanned so far match an item
  exactly; the rest are truncated names or OCR misreads (often b read as h).

## Step 14 implemented: matching scanned names to items

- `electron/name-matching.ts` - the rules (pure, unit-tested): exact name (ignoring case
  and spacing); a truncated name ("...") by prefix, only when one name fits; otherwise the
  closest name by edit distance, allowing 1 edit per 7 characters. Several fitting names,
  ties and short junk stay unmatched rather than guessed.
- `electron/item-matching.ts` - matches names that have no row in `item_name_matches`
  yet: on startup, and after every save. The item list is kept in memory, and names that
  matched nothing aren't retried until the list changes.
- `item_name_matches` stores the method and the number of candidates, so a guess (fuzzy,
  or the first of several) can be confirmed later. A `manual` match is never replaced.
- On the scans so far: 106 of 111 names matched (91 exact, 7 prefix, 8 fuzzy). Unmatched:
  two junk readings and three truncated scroll names that fit several items.

## Step 15 implemented: item icons

- `electron/item-icons.ts` - the renderer asks for `item-icon://item/<id>`; the main
  process answers from `%APPDATA%/ms-price-tracker/item-icons/<id>.png`, downloading from
  maplestory.io the first time (4 downloads at most at once, one per icon even when
  asked twice, 404s remembered until restart). Registered in `main.ts` with
  `protocol.handle`; the CSP's `img-src` allows `item-icon:`.
- The id goes in the URL path, not the host: Chromium reads an all-digit host as an IPv4
  address.
- `src/ItemIcon.tsx` - the icon in a dark well beside the name in the Prices list (36px)
  and on the item card (2×, pixelated). Unmatched names keep an empty well.

## Step 16 implemented: PGlite instead of Postgres in Docker

So the app installs without Docker, a database server or a `.env` file.

- The database is PGlite: Postgres compiled to WebAssembly, its files in
  `%APPDATA%/ms-price-tracker/database`. Same SQL, same migrations, same Drizzle schema.
- `electron/db-worker.ts` - PGlite runs in a worker thread. It runs a query on the thread that
  calls it, and the Prices list takes ~0.5 s, so in the main process it would stall windows,
  the scan and the overlay. `electron/db.ts` sends each query over (`db-messages.ts`) and
  hands Drizzle's PGlite driver a stand-in client that does the same.
- Plain SQL goes through `query(text, params)`, and a transaction through
  `inTransaction(async (tx) => …)`. One connection: inside a transaction, use only `tx`.
- Values come back as they did from `pg`: bigints as strings, dates as local midnight.
- PGlite sorts text by byte (collation `C`, capitals first), so name sorts use `lower()`.
- PGlite has no autovacuum: the worker runs `VACUUM ANALYZE` after a minute without queries,
  at most once an hour. Without statistics the planner guesses one row per table, and the
  item card took 4× as long.
- Only one process may open the folder. A second copy of the app needs `--user-data-dir`,
  which gives it its own database.
- Back up: close the app, then copy the `database` folder.
- Moved over from Docker on 2026-11-10 with every table and id counter checked; 55 query
  functions returned the same results on both. The Docker container still holds the old data.

## Step 17 implemented: Windows installer and GitHub Actions

- `npm run dist` - builds everything, publishes the capture helper self-contained (.NET inside,
  `npm run publish:capture`) and makes `release/MapleStory Price Tracker Setup <version>.exe` with
  electron-builder (`electron-builder.yml`). It installs per user without an admin prompt.
- The installed app uses the same data folder as `npm run dev`, `%APPDATA%/ms-price-tracker`:
  one database for both, and only one of them can run at a time. After a schema change in dev,
  update the installed app too. Uninstalling leaves the data folder alone.
- `CaptureHelper.exe` ships in `resources/`, outside `app.asar` (Windows can't run an exe from
  inside it); `main.ts` finds it under `process.resourcesPath` when packaged.
- React and OpenCV are devDependencies: Vite bundles them into `dist/`, so the installer doesn't
  ship them again. `dependencies` is what the main process loads at runtime.
- Unsigned: Windows SmartScreen warns on first run (More info → Run anyway).
- `.github/workflows/build.yml` - on a Windows runner: lint, type-check and test on every push and
  pull request. The installer too when run by hand (Actions → Build → Run workflow), as a download
  on that run.
- Releases: `.github/workflows/release.yml` runs release-please on every push to `main`. It keeps a
  pull request open, "chore(main): release x.y.z", with the next version (from the commit
  messages: `feat:` → minor, `fix:` → patch, `feat!:` → breaking) in `package.json` and the new
  `CHANGELOG.md` entries. Merging it is releasing: release-please tags the commit and creates the
  GitHub Release, and the same workflow builds the installer (build.yml, called) and attaches it.
  Settings: `release-please-config.json`; the last released version: `.release-please-manifest.json`.

## Run

```bash
npm install
npm run dev
```

## Build renderer

```bash
npm run build
```

## Project structure

- `electron/main.ts` - Electron app entry, env loading, and IPC handlers
- `electron/preload.ts` - secure preload bridge
- `electron/db.ts` - PostgreSQL pool, Drizzle instance, migrations and health check
- `electron/schema.ts` - database tables (Drizzle); migrations are generated into `drizzle/`
- `tsconfig.electron.json` - TypeScript config for Electron process build
- `src/App.tsx` - renderer UI, shell info demo, and DB health check panel
- `src/shell-api.d.ts` - type-safe preload API contract

## Next learning steps

1. Design the scan session / price record schema.
2. Add migration/schema bootstrap.
3. Expose repository APIs via preload.
4. Build first scan session panel in the renderer.

## Tests

```bash
npm test          # unit tests (Vitest): parsing, duplicate detection, pixel checks; ~1 s
npm run test:ocr  # integration test: real OCR on every shop fixture via Electron; ~3 s
```

- `test/fixtures/shops/` holds shop crops from real game frames (tooltips, cursor,
  selected row, sold-out items, an empty slot) and `expected.json` with their readings,
  checked by eye. To cover a new problem case, add its PNG and expected reading there.
  Where OCR consistently misreads the screen, the reading stays and the screen's text is
  noted in `sellerOnScreen` or `nameOnScreen`: a seller only needs to read the same way
  every time. All fixtures showing one seller must read the same name.
- Logic that needs no Electron or database lives in pure modules (`parsing.ts`,
  `listings.ts`, `pixels.ts`, `shop-layout.ts`) so Vitest can load it directly.

## Repository

Private on GitHub: `git@github.com:lVlrChris/msc-price-tracker.git`. The test fixtures
are game screenshots showing other players' character names; keep that in mind before
ever making the repository public.
