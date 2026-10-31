# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users
Primarily the author: a MapleStory Classic player who knows the game's economy and its player-shop UI. Friends may use it later, so core flows should not depend on the author's private setup or inside knowledge, but public distribution to strangers is not a goal.

## Product Purpose
A Windows desktop app that watches MapleStory Classic player-shop windows, reads item names and prices from them (template detection + OCR, across multiple shop pages until the user stops), and stores the results in PostgreSQL for later lookup.

The jobs it serves:
- **Price-check before selling:** find what an item currently goes for, to price your own shop.
- **Price-check before buying:** judge whether a listing is a good deal or overpriced.
- **Track market trends:** see how an item's prices move over hours, days and weeks (min/avg/max).

Success means the user trusts the numbers enough to act on them: a price lookup is fast, and it is clear how much data and how confident the reading is behind each figure.

Flipping (hunting underpriced listings to resell) was not chosen as a goal.

## Positioning
The data comes from the user's own scans of live player shops, not from a shared or third-party price database. Every price can be traced back to a scan session, a shop snapshot and an OCR confidence value.

## Operating Context
- Runs alongside the game on Windows. The user binds the app to the MapleStory window and starts a scan session; the app captures frames, advances shop pages, and keeps going until stopped.
- Planned layout: a **main window** (scan controls, captured rows, trend views) plus a **transparent overlay** on the game window that shows what was detected, so the user can verify that a scan read the items correctly. Whether the main window lives on a second monitor or behind alt-tab is **undecided**.
- OCR is imperfect. Readings carry confidence scores, and low-confidence captures need to be visible and filterable rather than silently mixed in.

## Capabilities and Constraints
- Stack: Electron + React + TypeScript renderer, PostgreSQL (Docker locally) accessed only from the main process via IPC (`contextIsolation: true`, `nodeIntegration: false`).
- Built so far: Electron shell, DB health check, migrations, scan sessions (start/end/list), shop snapshot table, window picker and single-frame window capture.
- Planned: template-based region detection, OCR with normalization (meso separators, common misreads), pagination automation, deduplication of repeated item+price readings, item price records, time-series trend charts with confidence filtering.
- Terminology: *scan session*, *shop snapshot* (one captured shop page), *price record* (one item/price reading), *meso* (in-game currency).
- This is also a learning project. The current renderer is a developer scaffold ("Learning mode" panels explaining IPC and DB checks), not the intended product UI.

## Evidence on Hand
- No real captured price data yet; the price-record schema does not exist. Future work must not invent item names, prices or trends as if they were real. Clearly labeled sample data is fine for building views.
- No logo, brand name beyond "MapleStory Price Tracker", or other brand assets. `src/assets/` holds only Vite/React template images.

## Product Principles
1. **Trust before polish.** Show where a number came from and how confident it is. A wrong price that looks authoritative is worse than no price.
2. **Lookup is the hot path.** "What does this item go for?" should take a few seconds from opening the app.
3. **Scanning runs in the background.** Once a session is started, it should need little attention, and failures (lost window, unreadable page) are surfaced explicitly instead of silently skipped.
4. **Usable by a friend.** No reliance on the author's local paths, window titles or unexplained setup steps.
