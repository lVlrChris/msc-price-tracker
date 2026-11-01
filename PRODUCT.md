# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Primarily the author: a MapleStory Classic player who knows the game's economy and its player-shop UI. Friends may use it later, so core flows should not depend on the author's private setup or inside knowledge, but public distribution to strangers is not a goal.

## Product Purpose

A Windows desktop app that watches MapleStory Classic player-shop windows, reads item names and prices from them (template detection + OCR, while the user scrolls through each shop), and stores the results in PostgreSQL for later lookup.

The jobs it serves:

- **Price-check before selling:** find what an item currently goes for, to price your own shop.
- **Price-check before buying:** judge whether a listing is a good deal or overpriced.
- **Track market trends:** see how an item's prices move over hours, days and weeks (min/avg/max).

Success means the user trusts the numbers enough to act on them: a price lookup is fast, and it is clear how much data and how confident the reading is behind each figure.

Flipping (hunting underpriced listings to resell) was not chosen as a goal.

## Positioning

The data comes from the user's own scans of live player shops, not from a shared or third-party price database. Every price can be traced back to a scan session, a shop snapshot and an OCR confidence value.

## Operating Context

- Runs alongside the game on Windows. The user binds the app to the MapleStory window and starts a scan session; the app captures frames and keeps going until stopped.
- **Read-only:** the app never sends clicks or keys to the game. The user opens shops and scrolls through them by hand; the app notices when the visible rows change, records new rows and skips rows it already saw in that shop visit.
- The user plays MapleStory **windowed**. Layout:
  - **Main window** (full size): lookup, item detail with trends, sessions, setup.
  - **Scan panel**: while setting up and scanning, the app becomes a narrow vertical panel placed beside the game window.
  - **Transparent overlay** on the game window that shows what was detected, so the user can verify that a scan read the items correctly. During calibration it also takes the user's drags, so boxes are drawn on the game itself rather than on a shrunken frame in the panel.
- Wireframes for all screens: [docs/wireframes.md](docs/wireframes.md).
- OCR is imperfect. Readings carry confidence scores, and low-confidence captures need to be visible and filterable rather than silently mixed in.

## Capabilities and Constraints

- Stack: Electron + React + TypeScript renderer, PostgreSQL (Docker locally) accessed only from the main process via IPC (`contextIsolation: true`, `nodeIntegration: false`).
- Built so far: Electron shell, DB health check, migrations, scan sessions, window picker and capture, shop calibration and template detection, OCR of shop rows (names, prices, bundles, sold-out and covered rows), price records, and shop visits with duplicate-row skipping.
- Planned: lookup and item detail views, time-series trend charts with confidence filtering, the scan panel and overlay.
- Decided UI behaviour:
  - **Truncated names** ("Dark Scroll for Cl..."): the user confirms which item they are once, and the app remembers the match.
  - **Per-unit price** is shown only for stackable items (stars, potions and so on).
  - **OCR corrections:** the user can correct a misread name or price by hand. Corrected values must stay distinguishable from raw OCR readings.
  - Corrections can happen live in the scan panel or later from a "To fix" list. To support fixing later, a crop image is stored (Postgres `bytea`) only for flagged rows: low confidence, unparsed price, or an unmatched truncated name. Good readings keep storing just the shop image hash.
  - The scan panel lists the current shop's rows in **shop order**.
  - There is no separate setup screen: window binding and shop calibration are a first-run step inside **Start scan**, and are skipped once done.
  - Item names for matching truncated names will probably come from a MapleStory Classic wiki (not designed yet).
- Open question: whether sold-out rows (the price an item actually sold at) get their own headline figure or only a tag on each listing.
- Open question: how the overlay finds the game window's position on screen. Captures give image pixels only, but the overlay must map them to screen positions to draw row marks and to take calibration drags.
- Terminology: _scan session_, _shop visit_ (opening one shop and scrolling through it), _shop snapshot_ (one capture of the shop window), _price record_ (one item/price reading), _meso_ (in-game currency).
- This is also a learning project. The current renderer is a developer scaffold ("Learning mode" panels explaining IPC and DB checks), not the intended product UI.

## Evidence on Hand

- Little or no real captured price data yet. Future work must not invent item names, prices or trends as if they were real. Clearly labeled sample data is fine for building views.
- No logo, brand name beyond "MapleStory Price Tracker", or other brand assets. `src/assets/` holds only Vite/React template images.

## Product Principles

1. **Trust before polish.** Show where a number came from and how confident it is. A wrong price that looks authoritative is worse than no price.
2. **Lookup is the hot path.** "What does this item go for?" should take a few seconds from opening the app.
3. **Scanning runs in the background.** Once a session is started, it should need little attention, and failures (lost window, unreadable page) are surfaced explicitly instead of silently skipped.
4. **Usable by a friend.** No reliance on the author's local paths, window titles or unexplained setup steps.
