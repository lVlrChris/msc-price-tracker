# Plan

What's built and what's next. Product decisions are in [PRODUCT.md](../PRODUCT.md), screens in
[wireframes.md](wireframes.md). This replaces the first plan (2026-10-25), which assumed automatic
pagination and an overlay-only UI.

## Built

| Area | State |
|---|---|
| Stack | Electron + React + TypeScript, PostgreSQL in Docker, OpenCV.js (template matching), Tesseract.js (OCR), Drizzle ORM (schema in TypeScript, drizzle-kit migrations); existing queries still plain `pg` |
| Capture | Window picker; native-resolution stream capture that works while the game is covered |
| Detection | Calibration (shop + anchor), aligned to a built-in button image; shop found per frame |
| Reading | Names, prices, bundles, title, seller, sold-out rows; rows covered by tooltips or the cursor are skipped; parallel, cached OCR |
| Storage | Sessions → shop visits → snapshots → price records; duplicate rows skipped per visit (2 h gap) |
| Scanning | Read-only scan mode with an adjustable interval; the user scrolls, the app watches |
| Tests | Vitest unit tests (parsing, dedupe, pixel checks on real fixtures) and an OCR integration check |
| Repo | Private on GitHub, one commit per change |

The current renderer is a developer scaffold. Every screen below replaces part of it.

## Next, in order

### 1. Lookup and item detail (main window)

The hot path: "what does this item go for?" Uses the data already being collected.

- Lookup queries: search by name, recent items, the data summary bar (listings, shops, last scan).
- Item detail: lowest now, median and range over 7 days, "based on N listings · shops · days",
  the "is this a good price?" percentile check, listings table with Sold / For sale filters.
- Price chart (24h / 7d / 30d): median line, min–max band, sold marks.
- Listing provenance drawer: shop, seller, session, raw OCR text.
- Navigation between Lookup, Item detail and Sessions in the main window.

### 2. Corrections and "To fix"

- Rule for when a row "needs fixing". OCR confidence alone is unreliable (a correct price line once
  scored 38), so base it on real data: unparsed price, unmatched truncated name, then confidence.
- Store a crop (`bytea`) only for flagged rows; keep raw OCR values next to corrected ones.
- Fix-a-reading screen and the To fix list.
- Per-unit price for stackable items (bundle > 1).

### 3. Item names

- Item name list, probably from a MapleStory Classic wiki (source not decided).
- Confirm a truncated name once and remember the match; group listings by matched item.

### 4. Scan panel

- Main window turns into a ~320 px panel beside the game on **▶ Scan**, back on **End**.
- Setup inside Start scan: remembered window, calibration only on first run.
- Live list of the current shop visit in shop order, To fix count, event log.
- Problem states: no shop visible, no match for 2 minutes, window lost.
- Session summary after End.

### 5. Overlay

- Transparent, click-through window over the game, marking rows ✓ / ⚠ / ░.
- Needs the game window's screen position (captures only give image pixels): find a way to read
  window bounds on Windows.
- Calibration drags on the game through the overlay.

### 6. Finish

- Design pass with the impeccable skill (fonts, colours, spacing).
- Log file for scan problems.
- GitHub Actions running `npm test` on every push.
- Package as a Windows installer, usable by a friend without this repo's setup.

## Open questions

- Sold-out rows: tag per listing, or their own "sold at" headline figure (start with tags).
- Where the item name list comes from.
- How the overlay gets the game window's screen bounds.
- When a reading counts as "needs fixing" (decide from real scan data).
