---
version: 1
slug: "src-app-tsx"
primary_target: "src/App.tsx"
related_targets: ["src/prices/PricesView.tsx","src/prices/ItemCard.tsx","src/App.css","src/index.css","src/settings/theme.ts"]
---

# Main window (Prices, Watchlist, Sessions, Settings)

Mode: Operate. Used beside the windowed game, mostly evenings. Job: "what does this item go for?" in a few seconds, with the evidence beside every number. Sample data only for review; never the user's real database.

The user replaced Meso Drops after exploring many directions: dark but not muddy, with clear steps between layers. They chose a graphite table with a trend line per item, two palettes as a user setting, and the Side panel layout. They rejected the in-table detail view. The look must come from precise, trustworthy data screens, with the game showing through item icons and meso drops, not through toy or game-skin chrome.

## Direction contract

THESIS: Market Graphite. A trusted market tracker: graphite layers, a sortable-feeling item list where every row carries its own 7-day trend line, and one roomy item panel beside it. Refuses both the muddy single-colour room it replaces and the costume of game chrome.

OWN-WORLD: Slightly tinted graphite in clear tonal steps (ground, panel, raised, line), held in two themes the user picks in Settings. Ellinia: green graphite, lime prices, teal accent. Perion: warm graphite, sand prices, burnt orange accent. Each colour keeps one job: price, accent (selection, focus, the Scan action), sold, up, down, warning. Item icons sit on graphite tiles one step above the row (pale until 2026-11-14). Windows system sans, tabular figures, 6-8px radii, flat layers with hairline edges.

STORY: The player opens the window, sees every recent item with its price and how it's moving, picks one, and reads the answer, chart and listings in the panel without losing the list. An item with too little data says so instead of drawing a trend.

FIRST VIEWPORT: Top bar with wordmark, tabs and Scan. Left: search, filter chips, then the item list (icon tile, name, drop and price, trend line, 7-day change, listing count). Right, about 640px: icon, name, evidence, Watch; big price; three facts; week chart with range toggles; listings with filters. List and panel scroll separately, so neither is lost. Listing counts and last scan sit in a quiet foot line.

FORM: The Side panel structure, position 1 of 7 on my ordered list, chosen by the user from the dealt hand. seed:be78203eecb83ead

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance

## Decisions

- Theme is a setting (`src/settings/theme.ts`), stored in localStorage; other windows follow through the `storage` event, and the window that changes it applies it itself.
- Search stays at the top of the list column, not in the top bar as the sketch shows, because it only means something on Prices.
- A trend needs at least 3 days with listings; otherwise the row says "too few days", with the reason in its title.
- Scan panel layout is a separate later piece of work.
