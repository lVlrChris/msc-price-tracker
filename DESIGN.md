---
name: MapleStory Price Tracker
description: Market Graphite. A trusted market tracker in tinted graphite, where every item carries its own 7-day trend line and every number shows its evidence.
colors:
  ground: '#141a18'
  ground-deep: '#0f1412'
  panel: '#1c2421'
  panel-hi: '#26302c'
  panel-hover: '#2f3b36'
  line: '#35443e'
  line-strong: '#455a52'
  ink: '#eef5f1'
  muted: '#b2c6bc'
  well: '#2f3b36'
  price: '#dcf36b'
  price-chart: '#8a9e33'
  band: '#2f4a3e'
  accent: '#2fc7a8'
  accent-tint: '#1b3a34'
  accent-wash: 'rgba(47, 199, 168, 0.15)'
  selection: 'rgba(47, 199, 168, 0.35)'
  action: '#2fc7a8'
  action-hover: '#4fd6ba'
  action-ink: '#03201a'
  sold: '#9a7fe0'
  sold-ring: '#e4dcff'
  sold-text: '#c9b6ff'
  up: '#3a9bd6'
  down: '#e25a78'
  cheap: '#5fd38d'
  warn: '#ffb347'
  error: '#ff8f7a'
  window-close: '#c42b1c'
  ink-wash: 'rgba(238, 245, 241, 0.12)'
  overlay-disc: 'rgba(15, 20, 18, 0.92)'
  ground-perion: '#1a1716'
  ground-deep-perion: '#141110'
  panel-perion: '#231f1d'
  panel-hi-perion: '#2e2926'
  panel-hover-perion: '#383230'
  line-perion: '#3d3632'
  line-strong-perion: '#4f4741'
  well-perion: '#383230'
  ink-perion: '#f2ece6'
  muted-perion: '#c2b8ae'
  price-perion: '#ffc27a'
  price-chart-perion: '#bd8038'
  band-perion: '#4a3d33'
  accent-perion: '#ff7a3d'
  accent-tint-perion: '#43271a'
  accent-wash-perion: 'rgba(255, 122, 61, 0.15)'
  selection-perion: 'rgba(255, 122, 61, 0.35)'
  action-perion: '#ff7a3d'
  action-hover-perion: '#ff9159'
  action-ink-perion: '#2a1000'
  sold-perion: '#a875e0'
  sold-ring-perion: '#e6d6fa'
  sold-text-perion: '#e0a6ff'
  up-perion: '#3d9cd4'
  down-perion: '#df4f8e'
  cheap-perion: '#b7d36a'
  ink-wash-perion: 'rgba(242, 236, 230, 0.12)'
  overlay-disc-perion: 'rgba(20, 17, 16, 0.92)'
  drop-copper: '#c97b3a'
  drop-gold: '#f2b544'
  drop-bills: '#5bb36c'
  drop-sack: '#c49a5c'
typography:
  display:
    fontFamily: "'Segoe UI Variable Display', 'Segoe UI', system-ui, sans-serif"
    fontSize: '2.35rem'
    fontWeight: 700
    lineHeight: 1.05
    letterSpacing: '-0.01em'
    fontFeature: 'tnum'
  headline:
    fontFamily: "'Segoe UI Variable Display', 'Segoe UI', system-ui, sans-serif"
    fontSize: '1.45rem'
    fontWeight: 650
    lineHeight: 1.2
    letterSpacing: '-0.01em'
  title:
    fontFamily: "'Segoe UI Variable Text', 'Segoe UI', system-ui, sans-serif"
    fontSize: '1rem'
    fontWeight: 650
    lineHeight: 1.45
  body:
    fontFamily: "'Segoe UI Variable Text', 'Segoe UI', system-ui, sans-serif"
    fontSize: '15px'
    fontWeight: 400
    lineHeight: 1.45
  label:
    fontFamily: "'Segoe UI Variable Text', 'Segoe UI', system-ui, sans-serif"
    fontSize: '0.85rem'
    fontWeight: 400
    lineHeight: 1.45
  mono:
    fontFamily: "'Cascadia Mono', Consolas, monospace"
    fontSize: '0.9em'
rounded:
  control: '6px'
  panel: '8px'
spacing:
  hairline-gap: '2px'
  xs: '0.35rem'
  sm: '0.5rem'
  md: '0.8rem'
  lg: '1rem'
  xl: '1.25rem'
  gutter: '1.5rem'
components:
  button-primary:
    backgroundColor: '{colors.action}'
    textColor: '{colors.action-ink}'
    rounded: '{rounded.control}'
    padding: '0.5rem 1rem'
  button-primary-hover:
    backgroundColor: '{colors.action-hover}'
  button-secondary:
    backgroundColor: '{colors.panel-hi}'
    textColor: '{colors.ink}'
    rounded: '{rounded.control}'
    padding: '0.5rem 1rem'
  button-secondary-hover:
    backgroundColor: '{colors.panel-hover}'
  button-active:
    backgroundColor: '{colors.accent-tint}'
    textColor: '{colors.ink}'
  button-link:
    textColor: '{colors.accent}'
  button-filter:
    backgroundColor: '{colors.panel-hi}'
    textColor: '{colors.ink}'
    rounded: '{rounded.control}'
    padding: '0.35rem 0.8rem'
  button-range:
    backgroundColor: '{colors.panel-hi}'
    textColor: '{colors.ink}'
    rounded: '{rounded.control}'
    padding: '0.25rem 0.7rem'
  tab:
    textColor: '{colors.muted}'
    rounded: '{rounded.control}'
    padding: '0.5rem 0.9rem'
  tab-active:
    textColor: '{colors.ink}'
  input-search:
    backgroundColor: '{colors.panel}'
    textColor: '{colors.ink}'
    rounded: '{rounded.panel}'
    height: '46px'
    padding: '0 0.9rem'
  input-field:
    backgroundColor: '{colors.ground-deep}'
    textColor: '{colors.ink}'
    rounded: '{rounded.control}'
    padding: '0.5rem 0.75rem'
  list-frame:
    backgroundColor: '{colors.panel}'
    textColor: '{colors.ink}'
    rounded: '{rounded.panel}'
  list-head:
    backgroundColor: '{colors.panel-hi}'
    textColor: '{colors.muted}'
    padding: '0.45rem 0.8rem'
  item-row:
    textColor: '{colors.ink}'
    height: '64px'
    padding: '0.35rem 0.8rem'
  item-row-hover:
    backgroundColor: '{colors.panel-hi}'
  item-row-selected:
    backgroundColor: '{colors.accent-tint}'
  item-icon:
    backgroundColor: '{colors.well}'
    rounded: '{rounded.control}'
    size: '38px'
  item-icon-large:
    backgroundColor: '{colors.well}'
    rounded: '{rounded.control}'
    size: '72px'
  item-card:
    backgroundColor: '{colors.panel}'
    textColor: '{colors.ink}'
    rounded: '{rounded.panel}'
    padding: '1rem 1.2rem'
  panel:
    backgroundColor: '{colors.panel}'
    textColor: '{colors.ink}'
    rounded: '{rounded.panel}'
    padding: '1.25rem 1.4rem'
  listing-drawer:
    backgroundColor: '{colors.panel}'
    textColor: '{colors.ink}'
    padding: '1.1rem 1.4rem 1.4rem'
    width: '380px'
  chart-tooltip:
    backgroundColor: '{colors.ground-deep}'
    textColor: '{colors.ink}'
    rounded: '{rounded.control}'
    padding: '0.6rem 0.75rem'
    width: '190px'
  notice:
    backgroundColor: '{colors.panel}'
    textColor: '{colors.ink}'
    rounded: '{rounded.control}'
    padding: '0.9rem 1rem'
---

# Design System: MapleStory Price Tracker

## Overview

**Creative North Star: "Market Graphite"**

The window is a trusted market tracker beside the game: slightly tinted graphite in clear tonal steps, a list where every row carries its own 7-day trend line, and one roomy item panel beside it. The look comes from precise, trustworthy data screens. The game shows through in two places only: the item icons on their graphite tiles and the meso drop beside a price. It refuses both the muddy single-colour room it replaced and the costume of game chrome.

Colour tokens are named by job, not by hue, and a theme is only a set of values for those jobs. The user picks a theme in Settings. Ellinia is green graphite with lime prices and a teal accent. Perion is warm graphite with sand prices and a burnt orange accent. In either one, each colour keeps its one job: price, accent, sold, up, down, cheap, warning, error. A glance from the game lands on the price first, the trend line second, and the evidence (listings, age) third.

An item with too little data says so rather than drawing a trend, because a wrong price that looks authoritative is worse than none. Depth is flat layers with hairline edges. Corners are 6px on controls and 8px on panels. Type is the Windows system sans with tabular figures on numbers.

**Key Characteristics:**

- Tinted graphite in clear steps (deep ground, ground, panel, raised, hover), never one muddy tone.
- Job-named colour tokens, with values per theme: Ellinia (the default) and Perion.
- A trend line on every list row, with its 7-day change written in ink beside it.
- List and item panel side by side, scrolling separately, so neither is lost.
- The four-tier meso drop beside a price, and item icons on graphite tiles.
- System UI sans, tabular figures for prices and table numbers.
- 6px controls, 8px panels; flat layers, two soft floats, no glows and no blur.

## Colors

Tinted graphite neutrals with a small set of saturated job colours. Every job below has a value in each theme; where one value is given, both themes share it. `src/index.css` is the source: `:root` holds Ellinia and `[data-theme='perion']` holds Perion.

### Primary

- **Price** (`--price`; Ellinia #dcf36b lime, Perion #ffc27a sand): the text of the price a screen answers with, asking or sold: list prices, the headline price, listing and scan rows, the Watchlist's cheapest price.
- **Chart Price** (`--price-chart`; Ellinia #8a9e33, Perion #bd8038): the same hue, deeper, for chart marks only: the median line, its dots and its legend key.

### Secondary

- **Accent** (`--accent`; Ellinia #2fc7a8 teal, Perion #ff7a3d burnt orange): selection, focus and "live". The focus outline, the caret, the search field's focused border, the selected row's ring, the active tab's underline, the scan panel's live dot, the checkbox and slider, link-style buttons, and the shop box in calibration.
- **Accent Tint** (`--accent-tint`; Ellinia #1b3a34, Perion #43271a): the fill of an active toggle, a selected list row and a selected window tile.
- **Accent Wash** (`--accent-wash`, 15% accent): the fill of the shop box in calibration. **Selection** (`--selection`, 35% accent): selected text.
- **Action** (`--action`, with `--action-hover` and `--action-ink`; Ellinia #2fc7a8, #4fd6ba, #03201a; Perion #ff7a3d, #ff9159, #2a1000): the window's one primary button. Its own job, even though it shares the accent's hue in both themes today.

### Tertiary

- **Sold** (`--sold`; Ellinia #9a7fe0, Perion #a875e0) and **Sold Ring** (`--sold-ring`; Ellinia #e4dcff, Perion #e6d6fa): sold listings, drawn as a violet coin with a pale inner ring in the chart, its legend key, tooltip rows, the listings table and the scan panel.
- **Sold Text** (`--sold-text`; Ellinia #c9b6ff, Perion #e0a6ff): the word "sold" after a name or price.

### Trend

- **Up** (`--up`; Ellinia #3a9bd6, Perion #3d9cd4) and **Down** (`--down`; Ellinia #e25a78, Perion #df4f8e): the trend line of a price going up or down. They describe direction, not good or bad. A flat line is Muted.

### Status

- **Warning** (`--warn`, #ffb347 in both themes): data not to trust yet. The warning mark of Low data (on the panel's evidence line and before the count in a list row), and in the scan panel the mark on an unsure reading, the glyph on problem notes, the wash and edge of the place warning (its one filled use: shops are being saved without where they were) and a refused input's border. Said plainly, in ink, with this one coloured mark.
- **Error** (`--error`, #ff8f7a in both themes): error text and the error notice icon.
- **Cheap** (`--cheap`; Ellinia #5fd38d, Perion #b7d36a): a price well under the item's usual one, or under what an NPC pays for it. Only the scan panel's and overlay's down arrows: the plain one, and the one through a floor for an NPC price.
- Success has no colour of its own: it is Ink at 600 with a plain tick (the setup's "Shop found" line). A good read in the scan panel is a Muted tick.

### Training

- **EXP** (`--exp`, #f3d34a in both themes): experience points, in the yellow of the game's own EXP bar. Only in the training panel: the EXP chart (its line, its hover dot and the 14% fill under the line), and what the last hour gained, on the level bar and in the line under it. The bar's part from before that is **EXP Old** (`--exp-old`, #8a7b35), the same yellow dimmed. About 11:1 on Ground and Panel in both themes. It never shares a chart with a price, so it can be near Price and Warning in hue. The mesos chart below it is in Chart Price, deeper than EXP in both themes, and each is named in words.

### Meso Drop Materials

- **Copper** (drop-copper), **Gold Coin** (drop-gold), **Green Bills** (drop-bills), **Burlap Sack** (drop-sack, with a gold coin badge): the fills of the four drop glyphs. They live only inside the glyph, are not UI colours, and stay the same in every theme.

### Neutral

- **Ground** (`--ground`; Ellinia #141a18, Perion #1a1716): the window background and the scan panel.
- **Deep Ground** (`--ground-deep`; Ellinia #0f1412, Perion #141110): text inputs, code chips, the chart tooltip, window preview wells and the scan panel's foot. One step below the ground, for things that sit "in" rather than "on".
- **Panel** (`--panel`; Ellinia #1c2421, Perion #231f1d): the top bar, the list frame, the item panel, panels, the search field and the listing drawer.
- **Raised** (`--panel-hi`; Ellinia #26302c, Perion #2e2926): default buttons, the list's head, list row hover and the scan panel's at-target row. Loading placeholders have their own job, **Ghost** (see Loading under Components). Hover on a default button deepens to **Raised Hover** (`--panel-hover`; Ellinia #2f3b36, Perion #383230).
- **Hairline** (`--line`; Ellinia #35443e, Perion #3d3632) and **Strong Hairline** (`--line-strong`; Ellinia #455a52, Perion #4f4741): dividers, panel borders and chart gridlines; the strong step for control borders, notices and the tooltip edge.
- **Ink** (`--ink`; Ellinia #eef5f1, Perion #f2ece6): all primary text, including the 7-day change. **Ink Wash** (`--ink-wash`, 12% ink): the fill of the anchor box in calibration.
- **Muted** (`--muted`; Ellinia #b2c6bc, Perion #c2b8ae): secondary text: evidence lines, ages, axis labels, table headers, inactive tabs, placeholders.
- **Well** (`--well`; Ellinia #2f3b36, Perion #383230, the same values as Panel Hover): the tile behind an item icon. A Raised step, one above a hovered row (Panel Hi), so the tile keeps its edge on hover. It was a pale #e9ebee until 2026-11-14; the user chose graphite over a dimmed pale tile and a traced light edge because the bright square in every row outshone the data. The cost, accepted: very dark items (black shoes, dark hats) lose some of their outline.
- **Overlay Disc** (`--overlay-disc`, Deep Ground at 92%): the overlay badge.
- **Window Close** (`--window-close`, #c42b1c in every theme): the close button's hover fill, with a white glyph. It is Windows' own close red, kept because people look for it there; it means "close this window" and nothing else, and is never an error or a warning.

### Themes

A theme is a set of values for the variables above, and nothing else: no component knows which theme it is in. `src/settings/theme.ts` puts the chosen theme's id in `data-theme` on `<html>`.

**Adding a theme** means supplying values for the same variables in a `[data-theme='…']` block in `src/index.css`, and registering it in `THEMES` in `src/settings/theme.ts` (and its `Theme` type), with the label and one-line help Settings shows. Perion leaves `--warn` and `--error` to the `:root` values; a new theme may do the same. Run its chart and trend colours through the checks below before shipping it.

**How windows follow it.** The choice lives in localStorage under `theme`, which every window shares, and anything unknown falls back to Ellinia. Every window (main, scan panel, overlay) calls `followTheme()` as it starts, reads the choice and applies it. Open windows hear a change through the `storage` event. That event never fires in the window that made the change, so `saveTheme()` applies the theme there itself.

### Validated Chart and Trend Colours

The chart and trend colours were checked per theme against the panel surface, for colour-blind separation (protan, deutan and tritan) and for contrast. Up against Down separates under all three in both themes. Chart Price against Sold separates under protan and deutan in both themes and is weakest under tritan in Ellinia, where the shapes carry it: a line and dots against a ringed coin. Up, Down, Chart Price and Sold all hold at least 4.3:1 on Panel, and Up and Down at least 3.5:1 on Accent Tint, where a selected row puts them. Figures are in `.impeccable/design.json` under `dataviz`.

Band is not one of the validated marks. It sits about 1.6:1 from Panel on purpose as quiet context behind the median line, so a range must never be readable only from the bar: the tooltip and the table give the numbers.

### Named Rules

**The Job Names Rule.** A colour token is named for what it does, never for its hue or its theme. New colour needs start from a job. If the job exists, use its token; if it doesn't, add the job to every theme.

**The One Job Rule.** Each saturated colour has one meaning. Price is price, accent is selection, focus and "live", action is the one primary button, sold is sold, up and down are a trend's direction, cheap is a price well under the usual (or under what an NPC pays), EXP is experience points, warning is data not to trust yet, error is an error. Never borrow one for decoration or for a second meaning.

**The Price Colour Rule.** Price appears only as the text of a price the row or panel is answering with. Supporting figures (the facts beside the headline, targets, tooltip rows) are Ink, and chart marks use Chart Price. Price is never a border, a background tint, a heading colour or an icon colour.

**The Revalidate Rule.** Up, Down, Chart Price and Sold were validated together, per theme. Change any one, or add a theme, and run all of them through contrast and colour-blind separation again before it ships.

## Typography

**Display Font:** Segoe UI Variable Display (with Segoe UI, system-ui)
**Body Font:** Segoe UI Variable Text (with Segoe UI, system-ui, sans-serif)
**Label/Mono Font:** Cascadia Mono (with Consolas), for inline code only

**Character:** The Windows system sans, as the direction contract chose for a data tool, set at a 15px base so the window reads comfortably from beside the game. Segoe's display optical cut is used for only the two lines that answer the question: the item name and its headline price.

### Hierarchy

- **Display** (700, 2.35rem, 1.05, -0.01em, tabular): the item panel's headline price, in Price. When nothing was seen this week it shows the last known price in Muted.
- **Headline** (650, 1.45rem, 1.2, -0.01em): the item name at the top of the item panel.
- **Title** (650, 1rem to 1.3rem): page headings at 1.3rem, panel titles at 1.1rem, the wordmark at 1.05rem, group headings at 1rem. Weight, not size, separates them from body.
- **Body** (400, 15px, 1.45): all running text; list row names at 600 weight; key facts at 1.1rem/600. The search field sets its input at 1.05rem.
- **Label** (400, 0.8rem to 0.92rem): evidence lines, ages, legend, fact labels, tooltip text and the foot line, in Muted. The list's head and table headers are this size at 600.

### Named Rules

**The Tabular Figures Rule.** Every price, count and table number is set with tabular figures, so columns of prices align by digit and a changing number does not jitter.

**The Two Answers Rule.** The display cut is reserved for the item name and the headline price. Everything else is the text cut, separated by weight (400 / 600 / 650) rather than by more sizes.

## Layout

A fixed top bar (60px, Panel, Hairline below) holds the wordmark, the tabs, Scan and the window buttons; it is also the window's title bar. Below it only the content area scrolls, with 1rem 1.5rem 0.5rem padding, so the bar never shifts between tabs. Watchlist (1120px), Settings (1000px) and Scan Setup (1280px) cap their own width; Prices takes the whole window.

The Prices page exactly fills the window below the top bar and is a two-column grid with a 1rem gap: the list takes what's left, and the item panel takes `clamp(440px, 44vw, 640px)`, which is what its chart and listings need. **The two scroll separately**, so reading the listings never takes the list or the search away. The list column stacks the search field, the filter buttons and the list's frame (0.6rem apart); only the frame scrolls, and its head stays put while the rows move under it. A quiet foot line sits below both columns, with no rule and no fill.

List rows are a five-column grid (item, price, trend, 7d, evidence: `minmax(0, 1fr) 7.5rem 96px 3.5rem 6.75rem`, 0.8rem apart), divided by Hairlines. The age sits under the name, not in a column of its own. Prices sit right-aligned with their drop immediately to the left: the drop belongs to the price, not the item.

Spacing is rem-based on the 15px root: 0.35rem to 0.5rem inside small controls, 0.8rem inside rows, 1rem between columns, 1.25rem between groups, 1.5rem at the window edge.

Responsive behaviour targets desktop window widths. The window minimum is 1100px (the scan panel's is 320px). **At 1280px and below**, names need the room, so:

- The list drops to four columns (`minmax(0, 1fr) 6.5rem 72px 6.4rem`, 0.6rem apart). The 7d head goes, and the change stacks under a smaller trend line at 0.8rem. "too few days" stands alone there, without its dash.
- The item panel tightens so it reaches its first listing without scrolling: the large icon tile drops to 56px, the chart's legend to 0.8rem on one line, and the listings head stays on one line with smaller filter buttons (0.2rem 0.5rem, 0.8rem).
- Unidentified rows and the Watchlist shrink the age to the short form ("3h") and narrow their columns. A list row's age stays in its long form, since it has the name's line to itself.

Only below 1000px (a window snapped narrower than its minimum) does the item panel stack under the list; the two then stop scrolling on their own, and the page scrolls.

## Elevation & Depth

Depth is tonal and flat: Deep Ground for wells, Ground for the page, Panel for surfaces, Raised for things that are pressable or lifted. Hairlines draw the edges. The list's frame and the item panel have no shadow. Shadows are reserved for the two things that genuinely float over the page: the listing drawer and the chart tooltip. Both are soft and dark; neither is coloured.

### Shadow Vocabulary

- **Drawer float** (`box-shadow: 0 14px 34px rgba(0, 0, 0, 0.35)`): the listing drawer.
- **Tooltip float** (`box-shadow: 0 8px 24px rgba(0, 0, 0, 0.45)`): the chart tooltip.
- **Selection ring** (`box-shadow: inset 0 0 0 1px var(--accent)`): the selected list row. An inset stroke, not a lift. A selected window tile takes the same ring at 2px.
- **Tab underline** (`box-shadow: inset 0 -2px 0 var(--accent)`): the active top-bar tab.

### Named Rules

**The No Glow Rule.** No coloured shadows, halos, washes or blurs on controls, text, cards or data. The chart is drawn in opaque flat marks, and nothing in the system is blurred. One exception, the user's pick (2026-11-30): the training panel's EXP and mesos, where the chart sits behind the words. There the words take a Ground halo (`0 0 2px`, `3px`, `6px`, `10px`, `14px`, all Ground) so the line stops short of the letters, the line has a flat fill at 14% under it, and the chart's oldest part, under the words, fades to 28% (a mask, 2026-12-16). Neither goes anywhere else.

**The Flat Panels Rule.** A panel is a tone and a Hairline. If it doesn't float over other content, it doesn't get a shadow.

## Shapes

Precise, gently eased corners in two steps. 6px for controls and things inside panels: buttons, tabs, inputs, the item icon tile, notices, the tooltip, placeholder tiles and blocks, the Watchlist's rows (a placeholder's text line is 3px). 8px for panels: the list's frame, the item panel, developer panels, the search field, window tiles and previews. List rows sit square inside their frame, divided by Hairlines, and the listing drawer is square against the window's edge. Borders are 1px Hairlines. Discs and dots (the live dot, the overlay badge, the window tick) are full circles.

Icons are line icons on a 20px grid with a 1.75 stroke and round caps; the meso drops are the only filled, multi-colour illustrations we draw. Game item icons are content, not illustration: the item's own picture, shown as the game draws it.

## Components

### Buttons

Quiet and exact; only one stands out.

- **Shape:** gently rounded (6px), 1px border.
- **Primary:** Action fill and border with Action Ink label at 650 weight, 0.5rem 1rem padding, an optional 16px line icon before the label. One per window: the top bar's Scan action. While scan setup is showing, Scan steps down to a default button and setup's "Save & start" is the window's one primary action.
- **Default:** Raised fill, Strong Hairline border, Ink label.
- **Hover / Focus:** background shifts over 120ms ease-out (default to Raised Hover, primary to Action Hover). Focus is a 2px Accent outline at 2px offset on every focusable element; a list row draws it inside the row (-2px), since the scrolling frame would clip it.
- **Active toggle:** Accent border on Accent Tint.
- **Filter buttons:** default buttons with 0.35rem 0.8rem padding at 0.9rem, in a row 0.5rem apart, with the active toggle for on and `aria-pressed`.
- **Link:** no chrome, Accent text, underlined at a 3px offset.
- **Disabled:** 50% opacity, default cursor.

### Navigation

- **Top-bar tabs:** Prices, Watchlist, Inventory, Crafting, Sessions, Settings. Transparent, Muted text, 6px radius. Hover turns the text Ink. The current tab has Ink text and a 2px inset Accent underline. Setup opened from Settings keeps the Settings tab current.
- **Wordmark and app icon:** the app icon at 24px, 0.6rem before "MapleStory Price Tracker" at Title. The icon is the calibration box's Accent corners around a gold meso coin on a Panel tile with a Hairline edge (`build/icon.svg`; `build/icon-small.svg` is its redraw for 16-24px, with bolder corners and a one-ring coin). `npm run icon` makes the Windows icon (`build/icon.ico`) and the favicon from those two.
- **Title bar:** the main window has no Windows frame; the top bar is its title bar. Windows drags the window by any empty part of it, double-clicking it maximises, and every button in it opts out of the drag. Minimise, maximise (restore while maximised) and close sit after Scan, 46px wide, the bar's full height and flush with the top-right corner, so a maximised window closes from the corner. Their glyphs are 10px with a 1px line, the size and weight of Windows' own, in Ink, turning Muted while another window is in front. Hover fills Raised (pressed, Raised Hover); close fills Window Close with a white glyph. Windows still draws the resize edge, the shadow and a hairline around the window. The scan panel has no frame either: its header is its title bar, and End is its close, so it has no window buttons.
- **Restart to update:** only in the installed app, once a new version has downloaded (it installs on quit anyway). A default button at the filter buttons' size (0.35rem 0.8rem, 0.9rem) with a 16px refresh icon, at the right end of the bar's free space, 0.75rem before Game panel, so nothing moves when it appears and Game panel stays the one primary action. Below a 1280px window it is the icon alone, with the version and what happens in its title. Pressed, it reads "Restarting…" and is disabled.

### Inputs / Fields

- **Search:** at the top of the list column, not the top bar, because it only means something on Prices. 46px tall, 8px radius, Panel with a Hairline border, a 20px search icon in Muted, input text at 1.05rem. On focus-within the whole field's border turns Accent. Once anything is typed, a Muted close icon button (the default 36px icon button, hovering to Raised) sits at the right; it clears the search and puts the focus back in the input.
- **Plain inputs:** Deep Ground well, Strong Hairline border, 6px radius, Muted placeholders.

### Prices List

The hot path: every recent item with its price and how it's moving.

- **Filters:** three filter buttons below the search: **All**, **Watched** and **Hide low data**. Watched and Hide low data are toggles that combine. All is on when neither is, and pressing it clears both. They filter only the item rows: the selected item stays in the panel, and Unidentified is left alone. Filters that hide everything say "No items match these filters." in Muted.
- **Frame:** the list scrolls in its own frame: Panel, a Hairline border, 8px radius.
- **Head:** sticky at the top of the frame on Raised, a Hairline below, Muted at 0.85rem/600. Its columns are "Recent" (or "Results for “…”" while searching), Price, Trend, 7d and Evidence; the figures are right-aligned, and Trend is left-aligned over its line.
- **Limit:** the list holds at most the 200 most recent items. When it is full, a Muted note below the rows says "Showing the 200 most recent. Search to find others."
- **Outliers:** one rule, in one place (`electron/prices/outliers.ts`, SQL every price query builds on), decides which listings are too far off the rest to set a price: 4 times off the usual price either way, from 3 listings of a kind, and with 8 or more also outside Tukey's fence on the middle half's spread (1.5 times it, in ratios), so gear whose prices run wide keeps its range. A placeholder (100 times the usual) always is one. Outliers still count as listings and stay in the listings table, but every figure leaves them out: the list's and the panel's prices, the chart, Range, the Watchlist's cheapest, the scan panel's arrows and the Inventory's suggestions. The renderer has no rule of its own: it gets prices with them already left out.
- **Watched note:** because of that limit, some watched items may not be in the list. With Watched on and no search, a Muted note counts them: "3 more watched items aren’t in this list. The Watchlist has them all."
- **Empty:** Muted text says which case it is: nothing scanned, nothing identified, or no item with that name.

### Item Rows

- **Style:** at least 64px tall, transparent, a Hairline below, square inside the frame. The item icon, then the name in Ink at 600, ellipsised, with its age under it in Muted at 0.85rem; the drop and the price in Price at 650; the trend line; the 7-day change; the evidence right-aligned in Muted at 0.85rem.
- **State:** hover fills Raised. **Selected fills Accent Tint with a 1px inset Accent ring**, hovered or not.
- **Headline figure:** the row shows the same figure as the item panel (`headline()` in src/prices/headline.ts): the median sold price once sales are enough, otherwise the cheapest asking price. The evidence column says what it rests on: "6 sales" or "20 listings".
- **Low data:** when `dataStrength` (src/prices/data-strength.ts) says low (fewer than 5 in 7 days, or fewer than 3 sellers), a Warning 14px mark sits before the count; screen readers hear "Low data:" first, and the row's title gives the sellers. Hide low data removes these rows.
- **Stacks:** every price is each (`price / bundle`). An item sold in stacks shows "/ea" after its list price in Muted at 400 (0.85em), and its headline reads "cheapest asking price each". Below 10 mesos a price each keeps two decimals ("0.45").
- **Nothing this week:** the last known price goes out of live colour (Muted price, greyed drop) and the evidence reads "none this week".
- **Loading:** placeholder rows in the rows' shape (see Loading under Components).
- **Watched:** a 14px filled bell in Muted right after the name, outside its ellipsis so it stays visible on a cut-off name; screen readers hear "Watched". It has no colour of its own (every colour already has a job): the bell's shape carries the meaning.

### Trend Line (signature)

Every list row says how its price is moving (`src/prices/Sparkline.tsx`, `src/prices/trend.ts`), from the item's typical asking price on each of the last 7 days.

- **Line:** a 96×26 SVG, a 1.8 stroke with round joins and a 2.6px dot on the latest day. Up, Down or (a change under 0.5%) Muted for flat. Days with no listings are skipped, so the line joins the days it knows about. Decorative (`aria-hidden`); its title says what it plots.
- **7d change:** first day with listings to the last, written beside the line as "+1.1%", "-4.2%" or "0%" at 0.92rem with tabular figures. Screen readers hear "Last 7 days:" first.
- **Too few days:** a trend needs listings on at least 3 days. Under that, no line is drawn: "too few days" in Muted at 0.8rem with the reason in its title, and a Muted dash in the 7d column.

**The Line Carries Direction Rule.** The change is read, not coloured: it stays in Ink, and the line beside it carries the direction. Direction never rests on colour alone: the slope and the written sign say it too.

### Unidentified Names

Listings whose name resolves to no item. They aren't items, so they stay out of the item rows and carry no price: a cut-off name's listings can be several different items, and a median across them would be a wrong number that looks right.

- **Section:** a closed disclosure in the list's frame, below the rows ("Unidentified 7": 650 Ink, the count in Muted), opening by itself while searching or when there are no items. A Muted line says what these are.
- **Rows:** quieter than item rows on purpose: no icon tile, no price, the name at 400 in Ink, then "4 possible" (or "no match") and the age in Muted, in their own three columns. Selected fills Accent Tint with the 1px Accent ring, as item rows do.
- **Item panel:** the name without an icon, the Low data style mark reading "Not identified", one Muted line saying why and how it gets settled, then "Could be": the items it fits, each a row with its icon that opens that item. No headline price, no facts, no chart, no Watch. The listings table stays: each listing's own price is a real reading.

### Item Icon

The item's own pixel-art icon from the game (maplestory.io), beside its name: the icon belongs to the item as the drop belongs to the price. It sits on a graphite tile (Well), one step above the row: 38px with a 6px radius in rows, and 72px beside the panel title (56px at 1280px and below), where the icon is drawn enlarged, all with `image-rendering: pixelated`. No frame, bevel or border: the picture is content, not game-skin chrome. Decorative (`aria-hidden`), since the name is always written beside it. A name not matched to an item keeps the empty tile, so names stay aligned and the missing picture quietly says "not matched yet".

### Cards / Containers

- **Item panel:** 8px radius, Panel, Hairline border, no shadow, 1rem 1.2rem padding, at least the column's full height, and it scrolls on its own. Everything about one item on one screen beside the list (there is no separate item page, and no detail view inside the table). Order: icon, item name and Watch; evidence line; headline (drop + headline price, key facts, Range); chart with its ranges; listings. With no scans yet, the same surface holds the first-run steps with a 48px drop.
- **Watch toggle:** at the right of the panel heading, a default button with a 16px bell: an outline in Muted and "Watch" when off, filled in Ink and "Watching" when on (`aria-pressed`). Only for items; a cut-off name that fits several items has none, since a watch needs an item. Once watched, the target sits just before it, the same control as the Watchlist's (`src/prices/TargetEditor.tsx`, see Target panel under Watchlist), offering Cheapest now, Typical asking, Sold for, 10% under cheapest and What an NPC pays from the card's figures. Pressing Watch watches at once and opens that panel by itself, so a target is one more click in the same place; Esc or a click elsewhere keeps the watch without one. Unwatching drops the target with the watch.
- **Evidence line:** what the headline rests on, in Muted: "5 listings · 1 seller · seen on 1 of the last 7 days". On low data it starts with the Low data mark: the Warning mark and "Low data" in Ink at 600. When the week had outliers, it ends "· 1 outlier left out", with what that means in its title (see Outliers under Prices List).
- **Headline:** the price says which figure it is: "sold for · median of 5 sales" or "cheapest asking price" (asking, never passed off as sold). Facts beside it give the other figures: Typical asking and Sold for (with its sale count in Muted), or Cheapest asking when sales lead, then Range and **NPC pays** (what an NPC shop pays for one, from maplestory.io; none when it pays nothing). With all four, the facts take their own line under the price. Nothing this week: "Not seen in the last 7 days." and the last known price in Muted with a greyed drop, "cheapest asking price, last seen 22 Oct". NPC pays still shows there, as the one live figure left, beside that price or alone when the item was never listed.
- **Panels (developer tabs):** 8px radius, Panel, Hairline border, no shadow, 1.25rem 1.4rem padding; Muted paragraphs.
- **Notices:** 6px radius, Panel, Strong Hairline border, a coloured line icon (Error for errors) beside Ink text.
- **Tables:** full width, collapsed, Hairline row dividers, Muted headers at 0.85rem/600. Sold-out rows go Muted.
- **Foot line:** below the Prices columns, Muted at 0.82rem with the counts in Ink at 600: listings, shops, last scan. No rule and no fill; it does not compete with the list.

### Item Panel: Range, Chart Ranges, Listings, Drawer

What the item panel adds below the figures (`src/prices/ItemCard.tsx`):

- **Range:** a fact beside the others, cheapest to dearest asking price this week, each.
- **Listing drawer:** clicking a listing row (or its price, which is the row's button) opens a 380px drawer at the right, below the top bar: Panel, a Hairline left edge, the drawer float, sliding in 24px over 180ms on cubic-bezier(0.16, 1, 0.3, 1) and back out over 120ms ease-in when closed, inert while it leaves; opening another listing cuts the slide-out short, so only one drawer shows. Under reduced motion it fades in and out over 120ms with no slide. "Listing" at 1rem/650 and a close icon button; the listing's price at 1.25rem; then Hairline-ruled facts, a Muted label column and the value with a Muted note under it: Price line (what OCR read, its confidence, Warning with "worth checking" below 70), Name (what OCR read, and how it became the item: tooltip, exact, cut-off name completed, misread corrected), Shop and seller, Where (map and channel, "Not recorded" in Muted for older shops), Seen (time, age, scan session), Visit (rows read there, when). Below the facts, two default buttons fix a bad reading: **Correct the price** opens an inline form (the bundle's price, typed the way players write prices, and how many it's for, with a Muted line saying it's the whole bundle's price; Save and Cancel, Escape cancels), and **Leave out of prices** (or **Count it again**) excludes the reading from every figure, the chart and the scan panel's arrows. A corrected price says "price corrected by you" under OCR's reading, which always stays. An excluded reading says "Left out of the prices." at 600 under its price, and its price is struck through in Muted with a greyed drop, in the drawer and the table, where it stays listed. After a fix the panel loads again and the drawer stays on the reading. The open row fills Raised and keeps a 1px Accent ring; Escape closes the drawer.
- **Chart ranges:** 24h, 7d and 30d as small toggle buttons (active toggle, 0.25rem 0.7rem, 0.85rem) on the legend's line at the right, 7d first shown, so the chart costs less height and the listings come sooner. The legend keeps room for them. They change only the chart; the figures stay on the week. 24h has a column per hour, labelled every third hour and "Now" (never two labels side by side); 30d labels every fifth day and "Today". Bands narrow with the columns (at most 45% of one, and never over 10px). A range with nothing in it says "No listings in the last 24 hours." in Muted.
- **Listings:** the panel's last section, ruled off from the chart with a Hairline; a table, not a card in a card. "Listings · last 7 days" at 1rem/650 with three toggle buttons at the right (For sale, Sold, Low confidence, each with its count in Muted; on is the active toggle, Accent border on Accent Tint). All on by default, since every listing counts in the figures. The table has a fixed layout so it fits the panel's column: price each (a 16px drop or the sold coin, Price or Muted when sold, "/ea" for stacks, the "sold" word in Sold Text), shop (the seller, then the map and channel in Muted, or the shop title when no place was recorded, cut off with an ellipsis: that's how you find the shop in the game), seen (short age, the full time on hover), and OCR confidence, Warning below 70. An outlier's price is Muted with a greyed drop, not struck through (that's for readings you left out), with the reason in its title; its drawer says it under the price at 600. The drawer shows a stack in full, "5 for 300,000 · 60k/ea". At 500 listings a Muted line says only the newest are shown.

### Scan Setup (main window)

Not a modal: a page in the content area, shown only when something is missing. A heading at 1.3rem/650 in the text cut, "Step N of 2" in Muted beside it (only when both steps are needed), and a Muted close icon button at the right.

- **Window picker:** like choosing a window to share on a call. A grid of tiles (240px minimum, 8px radius) with a 16:9 preview in a Deep Ground well (8px radius) and the window title below, ellipsised. Hover fills Panel; the selected tile fills Accent Tint with a 2px inset Accent ring and a round Accent tick on the preview's corner.
- **Calibration:** instructions (340px) beside the full capture, which gets the room. Each instruction has a Muted circle that becomes an Ink tick when done. Drawn boxes: the shop in Accent with Accent Wash, the anchor in Ink with Ink Wash; both carry a 1px Deep Ground outline so they show on the game's pale windows. Below a hairline, the test line says what a fresh capture found.

### Scan Panel (its own window)

**Partly redesigned.** The shop rows were rebuilt on 2026-11-08 as a ledger (chosen over a price-first row and a session finds list), and the whole panel was then made to hold still: data fills in after a row is drawn (names, icons, notes, arrows), and none of it may move anything else. The header, counts, problem notes and empty states keep the earlier look with Market Graphite tokens and are due for their own visual pass.

**Stability rule.** Nothing above the rows changes height while scanning, every row is the same height, and notes appear at the foot, under the rows. Measured on a scripted session (staged data, a scroll, a tooltip, a shop closing and another opening), no layout shift moves a row; what remains is in the foot.

A narrow (520px default, 480px minimum) ordinary window on Ground, beside the game; the main window stays open behind it. It can be **attached** to the game window: then it sits flush against the side of the game it was on, as tall as the game, and follows it when the game moves (the other side if there's no room on the game's screen, over the game's edge if neither side has room). Dragging the panel away detaches it. Top to bottom:

- **Header:** a 10px Accent live dot that breathes in opacity (2.4s, static under reduced motion; Muted and still whenever the panel isn't reading the game), the status in Ink at 650 ("Scanning", "Waiting for a shop", "Paused", "Waiting for the game", "Stopped"), the elapsed time in Muted tabular figures, the attach toggle, and End as a default button with a stop icon. The attach toggle is a 32px icon button (a window with a narrow one against its side), Muted and borderless when off, the active toggle (Accent icon and border on Accent Tint) when on, with `aria-pressed` and a title saying how to detach. The status takes the free width, so the time and End stay put whatever it says.
- **Place:** above the counts, on their indent, at 0.9rem: where a shop opened now would be saved, "Free Market <7> · Ch. 18" in Ink, or whichever half is known. The line is always there: before anything is read it says "Map and channel not read yet" in Muted. The place and the counts share one fixed-height block (3.6rem, hairline below). A missing half takes that whole block as the **place warning**, because a shop saved now won't say where it was, and that data is the thing to avoid: a band (6px radius, a 14% wash of Warning over Panel, a 55% Warning edge) with the 18px Warning glyph, "Shops are saved without a channel" (or "a map", or "a location" for both) in Ink at 600, and under it the fix then the known half in Ink at 82%, "Open the channel list · Free Market <7>", so an ellipsis cuts the map name before the fix. Each line ends in an ellipsis rather than wrapping, with the whole text in the title. The counts come back with the place. The band and the place lines share the block's one grid cell and cross-fade, so neither takes or gives back room: the band fades in over 160ms on cubic-bezier(0.16, 1, 0.3, 1), dropping 4px into place; it leaves over 120ms ease-in, keeping its last text while it fades. The cue that catches the eye from the game is a flash: a layer of 34% Warning with a full Warning edge over the band, which pulses twice in 1.2s (ease-out, opacity only) and goes, when the band arrives and again each time a shop visit is saved while it shows (the layer is keyed by the visit). It never loops. Under reduced motion there is no drop, and the flash is one 600ms pulse. The band stays away while the game is paused or lost. After a fade the last place stays up in Muted, and no warning shows for 3 seconds after a fade or the scan's start, so walking between rooms never flashes one.
- **Counts:** "N shops · N rows saved" in Muted, hairline below.
- **Problem note:** a Notice (6px radius, Panel, Strong Hairline) at the top of the foot, under the rows, so one coming or going never moves them. It names the problem in Ink at 600 and the way out in Muted, with an Accent link when the way out is an action. Warning glyph for problems, Error for errors. No shop open gets no note: the header's "Waiting for a shop" says it, the last shop stays in place, muted, and with no shop yet the body says "Open a player shop and scroll through it." in Muted.
- **Shop:** title at 1.1rem/650, "by seller" and "N rows · N new" in Muted. Rows in shop order, hairline-divided, as **ledger lines**: the item icon on its tile beside both lines, the name at 600 on the left (wrapping between words, never cut off), and the price in a right-hand column at 1.05rem/650 (drop, then the price in Price, then one fixed 16px slot), so a glance runs straight down the prices. Every row is 4.6rem: room for a name of up to two lines (line height 1.3; cut with an ellipsis past that, the whole name in the tooltip) and one detail line, like the game's fixed rows. Content sits at the top, the icon centred, and the price column is at least 8.5rem for every row, so a price arriving never rewraps a name. The detail line says only what needs saying, in Muted at 0.82rem, on one line joined by " · " and cut with an ellipsis, its full text in the tooltip: "At your target (4,500)" in Ink at 600, an unsure reading's reason in Ink with the 14px Warning mark ("Price unsure · 41", "Couldn't read the price “1O,5?9”", "Name cut off: hover it in the game", "Item not recognised"), "Maybe watched: hover it to check", "sold" in Sold Text, and where the name came from when it isn't what OCR read ("Full name from the tooltip", "OCR read “…”"). A good plain reading has no second line and no mark: no tick, no confidence number (the confidence stays in screen-reader text). A stack shows its bundle price in the column and "100 × 4,200" in Muted under it, on the price's edge. A price that couldn't be read shows "no price" in Muted in the column. A row is unsure when its price line is, or when no item is known for its name (`isUnsure()` in src/scan/ocr-confidence.ts), so a name a tooltip or the item list settled loses its mark, and a cut-off name that fits several items keeps it until you hover it. A row under a tooltip stays as it was, from its last reading: its name and price go Muted and the Muted dashed covered square takes the slot after the price, so the list holds still as the mouse moves. The memory goes when the shop scrolls (`src/slot-memory.ts`), because the hidden row is then another listing: a covered row nothing is known about shows an empty tile (Panel with a dashed Strong Hairline, as any row with no known item does, so blank tiles never outshine real icons), "Row N is under the tooltip", the covered square in the slot, and how to uncover it. Each covered row keeps its own line, so a tooltip moving over the shop never changes how many lines there are. A row the scan has just saved gets a wash of 16% Accent behind its content (over the at-target lift) that fades out over 700ms ease-out, once, the same under reduced motion: you see the tracker caught it. Rows it already had in the visit get none, however often they scroll past, since the wash follows the save's slots, not the rows on screen.
- **Open in Prices:** the item's name is the way to Prices: a plain-text button that underlines in Muted on hover and takes the focus ring, titled "Open (name) in Prices". It brings the main window forward on Prices with that item searched and its panel open. No icon column, so long names keep the width.
- **Verdict:** in the slot after a for-sale price, a 16px drawn arrow (2.25 stroke) says how it compares with the item's for-sale listings this week in other shops (`verdict()` in src/prices/verdict.ts): down in Cheap at 80% of the median or less, up in Ink at 125% or more. Typical, low data (`dataStrength`) and sold rows leave the slot empty. No word on screen: the arrow's title and screen-reader text give it ("Cheap: 31% below the usual 1,300 (5 listings this week)").
- **Below what an NPC pays:** a for-sale price each under the item's NPC price (`belowNpcPrice()` in src/prices/verdict.ts, the price from maplestory.io) is money on the table: buy it, sell it to an NPC. It wins the slot over the verdict, with no need for other listings: the Cheap down arrow through a floor line. The detail line says it in Ink at 600, "An NPC pays 20 · 2 more" ("An NPC pays 1,000 each · 100 more each" for a stack), and the row lifts to Raised as at-target does, so it shows from the game. An NPC price of 0 never counts, and sold rows get nothing.
- **Watched:** a 14px bell after the name, as in the Prices list: filled in Muted for a watched item, an outline when a cut-off name only might be one; it is glued to the name's last word, so a wrapped name never leaves it behind. Above its target, the detail line gives the target in Muted, "Target 900" ("Target 380 each" for a stack, since targets are per item), after anything that needs you (an NPC price, an unsure reading, "sold"), so a cut-off line keeps what matters; a watch with no target says nothing. At or below the target, the bell turns Ink, the detail line says "At your target (900)" ("(380 each)" for a stack), and the whole row lifts to Raised with a 6px radius (the hairlines beside it give way), so it shows at a glance from the game. No colour: none has that job. When the scan announces it, with the alert sound, the bell swings once from the top of its handle (22°, −16°, 10°, −4°, still, over 650ms ease-in-out); it swings only then, not when the row scrolls to another slot. Under reduced motion it fades up from 20% over 600ms instead. The log says it once per listing per shop visit ("Watched: Elixir, 5,200 each at Calbiin's shop", "At your target: …", "Maybe watched: …"); at or below the target also raises a silent Windows notification.
- **Sold rows:** "sold" in Sold Text on the detail line, the sold coin in place of the drop, and the price in Muted: sold, not on offer.
- **Stale shop:** when the shop is no longer on screen, the block stays for reference with names, prices, bells, detail lines and arrows in Muted, drops and item icons greyed and their tiles dimmed, and "no longer open" in place of the counts.
- **Selling:** while your own shop is open (docs/selling-plan.md), the header says "Selling" and the shop block becomes "Your shop": "N of 18 on your list" and what it earns if everything sells in Muted, then the hovered item, then your list. **The hovered item** (picked from three mockups, 2027-01-01) is one Panel block with a Hairline edge and an 8px radius, a fixed 9rem tall whatever it holds, so hovering never moves the list: the icon tile, the name at 1.05rem/650 on one line (the Prices link, as on a row), "140 carrying · 60 in storage" in Muted at 0.82rem, and on the right the suggested price each at 1.3rem/650 (drop, then Price; the answer) or "no price yet" in Muted, then an Add default button. Add's title says how it comes in ("412 at 179 each"); it's dimmed with its reason in the title when the list is full or you have less than a bundle. An item on your list has the Inventory tab's price control there instead (it takes the width it needs and never wraps), and the line under the name says "On your list: 2 × 100 · suggested 2,970" (the suggestion only when your price is another one), after "NPC pays more: 30k" in Ink at 600 when it does. A tooltip that was seen but not told takes that line, in Ink after the Warning mark, saying why; the scan log says each miss once, in the same words. **The price line** (`src/inventory/PriceLine.tsx`) runs across the block: a 2px Strong Hairline with an 8px Chart Price dot per listing this week, cheap to dear, equal prices stacked up to four, and your price (your list's, or the suggested one) as a 3px Price mark with "yours 2,970" in Price under it. At the other end, "8 listings, up to 4,400" in Muted. The line ends at twice the typical price, so dear listings don't squash the cheap end; its title counts those past it. Under it on one line at 0.82rem, this week's figures with Muted labels and Ink figures (cheapest, typical, sold, NPC pays), after the Warning mark and "Low data" in Ink when there's too little. With nothing hovered yet, a dashed tile, "Hover an item to price it", "You'll see where the other shops' prices sit" in Muted, and the line dashed from "cheap" to "expensive"; an item nobody listed gets the same dashed line. **The list** is ledger lines, 3.6rem tall with a one-line name: what to type in the To sell box ("2 × 100", "20 items") in Muted, and a line gone from your inventory with the Warning mark; the price per bundle in the price column with "per 100" under it, and no slot after it, since nothing is judged here. The hovered item's line fills Accent Tint (selection) and scrolls into view.
- **For sale** (docs/own-shop-plan.md): once your own shop holds something, the meta line says "11 for sale" and what that earns, and its rows come first in shop order, as 3.6rem ledger lines. Their detail line gives the cheapest price in other shops this week in Muted, "Cheapest elsewhere 4,500", or "Not seen in other shops this week". When someone asks less, it says "Cheaper elsewhere: 350,000" in Ink at 600 and the row lifts to Raised. Until the whole list was seen, one Muted line under it says "Scroll through your shop to read the rest." Your list follows under its own heading, and they scroll as one.
- **Sold** (docs/own-shop-plan.md): listings that sold leave the for-sale rows for their own heading under them, "Sold" with "3,880 received" in Muted (after the fee), and the meta line says "10 for sale · 1 sold". Same ledger lines: the sold coin and the price in Muted, "3,880 after the fee" under it, and "to Along123" in the detail line once Sold Items was open in the game, "sold" in Sold Text until then. A listing with some left stays for sale, its detail line starting "2 sold" in Sold Text. A sale that fits no row shows the name as the game cuts it, on an empty tile, with how many and to whom.
- **Foot:** on Deep Ground with a hairline above: any problem notes, then the four latest events (time in Muted, newest in Ink, warnings in Warning, errors in Error), with room for all four from the start.

### Training Panel (the game panel outside the market)

Added 2026-11-28 (`src/training/TrainingPanel.tsx`, docs/training-plan.md). The scan panel's window, header, place block and foot, holding training instead of a shop. The **Stability rule** holds: every line is there from the start with a Muted dash, so numbers arriving never move anything.

- **No modes to pick:** the game panel shows the scan in the Free Market or while a shop is open, and this anywhere else, swapping by itself on the map it reads (`src/game/GamePanel.tsx`). No toggle in either header. The main window's gold top-bar button opens it and says **Game panel** (titled "Shops in the Free Market, training anywhere else"). The status gives way with an ellipsis on a narrow panel, never the clock or End.
- **Redesigned 2026-12-16** with the user, from mockups, after "I don't like the design and layout": what the panel has to say, in order, is how fast it's going, how far the level is, and what you have from it. Turned down on the way: a tidier version of the old layout, and a big countdown to the next level ("too much emphasis on the time till level").
- **Layout:** sections from edge to edge with Hairlines between them, 1rem in. Only the loot scrolls, with Earlier this run under it; the figures above and the log below stay put, so a glance from the game finds each where it was. The scrollbar's room is always kept.
- **Header:** the map is the title (1rem/650), under it in Muted "12 min here". Away from the session's map: "In Henesys · back within 3:50 to keep this session", where the map's name gives way first. "No EXP bar", "Paused", "Waiting for the game", "Starting…", "Ending…" and "Stopped" go in front of the time, with the dot in Muted. No map read: the scan's place warning band takes the title's place, "Sessions are saved without a map" / "Show the minimap" (or "Press + on the minimap: this size hides the map"); after a fade with no map read since, "Can't see which map you're in" with the same fix.
- **EXP an hour:** 88px. The label in Muted, the last 5 minutes' rate under it at 1.75rem/650 in Ink, and at the right how that compares with your earlier sessions here: "+9% on your average here", "your first session here", or what it's waiting for.
- **Graphs:** behind the words, standing on the section's foot from edge to edge, so they take no room of their own: EXP 64px, mesos 52px in Chart Price. One 2px line with a flat 14% fill, from zero, its highest point at the top; no baseline, gridlines, axis, labels, legend or average. "Gap plus fade", the user's pick: the halo round the letters, and the oldest part faded (EXP 24% to 42% of the width, mesos 46% to 78%). As wide as the window from the start, and the last two hours at most (the user, 2026-12-16: a graph that goes on and on squashes what's happening now). On hover a dashed Muted crosshair, a dot ringed in Ground and the chart tooltip under it: the rate, the time, how far in, and your average here. The words let the pointer through. A screen-reader table holds the points, in a clipped div (a table can't clip itself).
- **Level bar:** 8px, square, edge to edge under the graph, like the game's own EXP bar: what the last hour gained in EXP, what came before in EXP Old, the rest in Raised Panel. Under it "Level **44.78%**" and, at the right, "**+6.80%** last hour · next in **7 h 27 min**", with "in 12 min" before there's an hour to go by, "1 death" when there was one, and "levelled up **5 min ago**" after a level-up. An hour on the clock, across map changes.
- **Mesos and net gain:** side by side with a Hairline between, each a Muted label, a figure at 1.45rem/650 in Ink and a Muted line. Mesos have their drop beside them and their graph behind: they're certain. "Net gain, about" is mesos and loot less what you used, an estimate, with "with 3,159 in loot" under it (the user's pick, 2026-12-22, over a loot total that was never added up). A dash until the messages and the quick slots were both read.
- **Used:** one line of 48px between those and the loot, which never scrolls: "Used" in Muted, then up to three items by what they cost, each a 28px tile and its count, "+2" in Muted for the rest, and the cost at the right at 600 with a minus. Pointing at an item shows its name and the sum. "nothing yet", or "waiting for the quick slots", in Muted in their place.
- **Loot:** ledger lines of 48px: the item tile, the name at 600, the count in Muted, what they're worth at 600, or "no price" in Muted. Pointing at one shows the sum in the count's place: "16 × 60 · shop price". The most valuable first. A row passes another only once it's worth 10% more, and slides there in 260ms so you can see which one moved (no slide under reduced motion).
- **Earlier this run:** under the loot, once there is one: the map at 600 (ellipsised), then time and EXP in Muted and the rate at 600.
- **Foot:** the scan's: four lines of log, which also say what was read of your inventory. Warnings sit above it, and "**Not saved.** Trying again every 10 seconds." stays until saving works.

### Watchlist

A page in the main window (1120px max): "Watchlist" at 1.3rem/650 with the item count in Muted beside it, then rows in seven columns: icon and name at 600, the target ("target 10k" in Muted and Ink, or "no target") with "NPC pays 400" under it in Muted at 0.8rem when an NPC pays anything, so the two compare at a glance, the drop and the cheapest price per unit this week in Price (with "/ea" in Muted for a bundle), the evidence (the listing count, with the Warning Low data mark when it's too little), the seller and the map and channel in Muted, or the shop title when no place was recorded (ellipsised), the age, and a remove button. Target and price sit side by side, both right-aligned, so they compare at a glance.

- **At or below target:** those rows come first, under their own heading "At or below your target" at 1rem/650, above "Watching" for the rest. Said in words, as structure: no colour has that job.
- **Row:** hover fills Panel with a 6px radius; the name is the row's button, stretched over the whole row, so a click anywhere opens the item in Prices (other controls in the row sit above it).
- **Target panel:** the target reads as text until pointed at, then lifts like a default button (Raised, Strong Hairline, 6px radius), and stays lifted while its panel is open. A click opens a native popover anchored under it at its right edge (above it when there's no room below): 16rem, Raised, Strong Hairline, 8px radius, the tooltip float. Buttons first, since picking beats typing: "Target price, each" in Muted at 0.8rem, then this week's prices as rows (the name, the exact price at the right in Ink, never Price; a 14px tick and 600 weight on the current target; hover Raised Hover). On the Watchlist only Cheapest now, 10% under cheapest and What an NPC pays, since the row knows only the cheapest. What an NPC pays comes last everywhere: a target there waits for a listing an NPC would pay more for. Below a Strong Hairline, a plain input that has the focus on opening ("Or type one: 800, 1.5m"), "Enter saves · Esc closes" in Muted at 0.75rem; a price it can't read gets the Warning border of a refused input and says so in Ink ("Not a price: try 800 or 1.5m"). Last, "Clear target" in Muted when a target is set. A pick saves and closes; Esc or a click elsewhere closes without saving, and the focus goes back to the target.
- **Remove:** the last column is My shop's Muted close icon button (36px, hovering to Raised), above the row's name button, titled "Stop watching" and labelled "Stop watching Elixir". It takes the watch off at once, target and all, with no confirm. Instead, the heading's spare width at the right says "Stopped watching **Elixir**" in Muted with the name in Ink at 600, then an Accent "Undo" link, which watches it again with the same target and note. It stays until another remove replaces it or you leave the page, never on a timer, and it never pushes the rows down. The focus moves to Undo, since the pressed button went with its row, and Undo hands it back to that row's remove button. The line is a `role="status"` region that is always there, so screen readers hear it.
- **Not seen:** "none this week" or "never seen" as the evidence, with no price.
- **Empty:** "Nothing on your watchlist yet.", one Muted line saying how to watch an item (62ch max), and an Accent "Go to Prices" link.

### Inventory

What you have, best earners first, and the shop you mean to set up from it (`src/inventory/InventoryView.tsx`; the figures come from `src/inventory/sell-list.ts` and `src/inventory/shop-list.ts`, see docs/inventory-plan.md). You type the shop into the game yourself: the app only watches it.

- **Page:** the Prices page's shape. "Inventory" at 1.3rem/650 with the item count in Muted, and under it at 0.85rem how fresh each part is ("Equip just now · Use 2m ago · Set Up not read yet · Storage 3m ago"): a part never read says "not read yet" in Ink at 600, so it isn't missed. Below, the list and the shop panel fill the window and scroll on their own, the panel at `clamp(380px, 34vw, 520px)`.
- **Filters:** the Prices filter buttons, by type: **All**, **Equip**, **Use**, **Set Up** and **Etc** (one at a time; pressing the current one again goes back to All). They filter only the item rows, as the Prices filters do: the shop panel and Needs a look stay. **Show captured** sits apart at the right, since it changes the view rather than filtering. A type with none of your items says "None of your items are this type." in Muted.
- **Can sell:** the list in the Prices frame with its sticky head (Can sell, Have, This week, Suggested, Earns, Evidence). Rows are an eight-column grid: an 18px Accent checkbox, the icon tile, the name at 600 (a button that opens the item in Prices, underlined on hover) with where it is under it in Muted ("carrying", "in storage · fetch it first", "91 carrying · 9 in storage"), the quantity, this week's prices each at 0.8rem as the Prices item panel gives them (cheapest, typical asking and sold for, a Muted label and the figure in Ink, only those known), the suggested price each (drop and Price, "/ea" and "100 for 44" in Muted for things sold in bundles), what the stack earns in Ink, and the evidence as the Prices view says it. Best earners first; items with no price come last, with "no price yet". At 1280px and below the number columns narrow and the shop panel takes `clamp(340px, 30vw, 520px)`, so names keep their room.
- **On your shop list:** the row fills Accent Tint and its box is ticked. A box that can't be ticked (no price, less than one bundle, a full shop) is dimmed and says why in its title.
- **Odd price:** when a listing was left out as an outlier below the rest (see Outliers under Prices List), a line under the name with the Warning mark says so, and the suggestion goes by the cheapest of the rest, as every figure does.
- **NPC price:** the suggestion never goes under what an NPC pays. When undercutting would, it stops at the NPC price and a line under the name says "Sell to an NPC: it pays 20" in Muted, the price in Ink at 600. No mark: nothing is wrong, the market is just below an NPC.
- **Show captured:** each item's slot as the scan saw it, number and all, on a second tile beside the matched icon, so a wrong match shows at a glance. The pictures' column widens for every row at once.
- **Needs a look:** Unidentified's disclosure at the foot of the frame, open, with the count in Muted and one Muted line saying what these are. Rows: the captured picture on its tile, "One of 52 items with this icon" or "Not recognised", where it is and the quantity in Muted, and the age.
- **My shop:** a panel like the Prices item panel. "My shop" at 1.1rem/650 and "3 of 18" in Muted, one Muted line on how to type it into the game, then a line per item: the icon, the name at 600 across the line's width, a Muted close icon button that takes it out, and under the name the two fields with their labels in Muted at 0.75rem. **Items** is a plain input that saves on Enter or when you leave it, Escape puts it back, and a number the game wouldn't take gets the Warning border and says so in Ink ("Whole bundles of 100"). **Price each** (or **Price per 100**) is set the way a watch target is, with the same control (`src/prices/PriceEditor.tsx`, which `TargetEditor` wraps): a field-looking button that opens the target panel with this week's prices as buttons, per bundle, a seller's set: Suggested (just under the cheapest, under the next one when the cheapest stands alone, or what an NPC pays when that is more), Cheapest now, Typical asking and Sold for. Then the box to type one. There's no Clear: a shop line needs a price. Under the price, "NPC pays 40k" (for the bundle, like the price) in Muted with the figure in Ink at 600; once the price is under it, "NPC pays more: 30k" all in Ink at 600, with no mark, as the scan panel says it. The fields align to their top, so that line never stretches the Items box. A line that no longer matches what you have says so with the Warning mark ("No longer in your inventory", "You have 91"); one still in storage says so in Muted. At the foot, "If everything sells" with the total as a drop and Price at 1.25rem: the answer this panel gives.
- **Empty:** "Nothing read from your inventory yet." and a Muted line on how to get it read (62ch max).

### Crafting

Recipes from the game's Crafting Journal, the ones you mean to craft, and what they need against what the scan read from your inventory and storage (`src/crafting/CraftingView.tsx`; the figures come from `src/crafting/craft-needs.ts`, the list's changes from the reducer in `src/crafting/craft-plan.ts`; see docs/crafting-plan.md).

- **Page:** the Inventory page's shape. "Crafting" at 1.3rem/650 with the recipe count in Muted, Inventory's freshness line under it (`src/ui/Freshness.tsx`), then the recipes and the craft list side by side, scrolling on their own, the panel at `clamp(440px, 40vw, 600px)` (`clamp(440px, 44vw, 560px)` at 1280px and below, where the profession buttons also shrink to 0.85rem).
- **Recipes:** the Prices search ("Search a recipe or an ingredient…": recipes that make it first, then those that use it), the filter buttons for All and the six professions (one at a time; at 1280px and below they shrink to 0.8rem with 0.25rem 0.42rem padding, 0.3rem apart, so all seven fit one line at the window's minimum), and the list frame with its sticky head (Recipes, Uses, Mesos). Rows are a five-column grid at least 64px tall: the result's icon tile; the name at 600 (a button that opens it in Prices) with "×500" in Muted when a craft makes more than one, and "Woodcrafting · Level 6" under it in Muted at 0.85rem; what one craft uses, as 26px icon tiles each followed by its count at 0.8rem, wrapping to a second line for six (the one exception to Item Icon's pixelated rendering: a 32px icon shrunk to 22px by a fraction tears under nearest-neighbour scaling, so these are smoothed); the meso cost each craft in tabular Ink ("none" in Muted); and a default **Add** button with a 16px plus. A recipe on the list fills Accent Tint, and "· on your list, 2 times" joins its second line in Ink. At 1280px and below the Uses column moves under the profession line as the row's third line, beside the icon, the cost and Add, which span the row; the head loses its Uses label.
- **Craft list:** a panel like My shop: "Craft list" at 1.1rem/650 and the recipe count in Muted. Each entry: icon, name at 600 (a button that opens it in Prices, as in the recipe list) and its profession line in Muted, then − and + as 30px icon buttons (the default icon button, smaller to sit beside the input) around a 3.5rem centred input (buttons first, the box for a number they'd take long to reach: Enter or leaving it saves, Escape puts it back), and the Muted close icon button that takes it off. A recipe with an Additive has a third line: a 16px Accent checkbox, "Use the additive" and the catalyst's name in Muted (cut off with an ellipsis), off when the recipe is added, since the game makes it optional; ticked, the catalyst joins What you need. In the recipe list the additive's tile sits at 55% opacity, titled "(additive, optional)". Empty: one Muted line saying what the list does.
- **What you need:** a heading at 1rem/650 with "7 to get · 2 to fetch from storage" at its right in Muted, or a plain tick and "You have everything". Then a head (Ingredient, Need, Have, To get) and ledger rows: the icon tile beside both lines, the name at 600 (a button that opens it in Prices, wrapping, never cut off), the three counts right-aligned in tabular figures, To get at 650 in Ink, or a plain Ink tick when you have enough, or "crafting" in Muted, then the row's **Watch toggle** in a last 30px column, so the watched ones read straight down: the Muted icon button at 30px with a 16px bell, an outline when not watched and filled in Ink when watched (`aria-pressed`, labelled "Watch Iron Ore"). A click watches it without a target, or stops watching it, target and all, as the item panel's Watch does; it waits for the answer, disabled, and the foot's button follows. A detail line under the name and the numbers says, in Muted at 0.85rem: "Additive" for the journal's catalyst (only there when a recipe's box is ticked; a recipe crafting an ingredient never uses one); **Craft it yourself** as an Accent link on anything with a recipe; for one you craft, "You craft it 2 times · Smithing Level 3", then "Other recipe" (when several make it) and "Get it instead" as Accent links. "+30 stored" sits under Have on that same line's row, in Muted, so the first line stays one line high. A crafted ingredient's own ingredients follow it, stepped in 1.4rem per level. A circle (the arrow conversions) is said in a Muted line under the rows.
- **Recipe picker:** when several recipes make an ingredient, its link carries a 12px chevron (`aria-haspopup`), since it opens a list where a plain link acts at once, and opens the target panel's popover, opening to the right of the link: "Craft Processed Wood from" in Muted, then each recipe as a row ("10 Tree Branch", and "Woodcrafting · Level 1" under it in Muted at 0.8rem), a tick on the one in use. A pick saves and closes.
- **Foot:** a default **Watch the 7 missing** button with a 16px outline bell ("Watch the other 3" when some are watched already). Once they all are, the button gives way to "Watching all 7" in Muted with the bell filled: done, said as the Watch toggle says Watching, not a dimmed button, which watches each without a target so the scan marks them in shops. At the right, "Mesos for all crafts" in Muted, the drop and the total at 1.1rem/650 in Ink: a cost, not a market price, so not in Price.
- **Screen readers:** the heads are presentation, so each figure carries its own label in sr-only text ("Need", "Have", "To get:", "Mesos each craft:").
- **Narrow:** below 1000px the craft list stacks under the recipes and the page scrolls, as Inventory does.
- **No recipes:** "No recipes yet." and a Muted line saying the app downloads them when it starts.

### Overlay (on the game window)

A transparent, click-through window over the game's client area while you scan (`src/Overlay.tsx`, docs/overlay-plan.md). It draws nothing of its own, only marks on the rows that need a look; rows read fine, sold rows without a deal, and rows covered by a tooltip or the cursor get nothing, so a clean shop means everything was read. It hides while another app's window is in front of the game or the game is minimised.

- **Badge:** a 20px disc in Overlay Disc with a 1px Strong Hairline edge, at the right end of the row's price line (where "1 for 2,999 mesos" leaves room), so it reads on MapleStory's pale shop window without a colour of its own. Several marks on one row sit side by side, 3px apart.
- **Marks:** the scan panel's, at 14px, except that an unsure reading is a Warning question mark, since the app is asking what it read: the Cheap down arrow for a cheap price, the arrow through a floor on a Raised disc with a Muted edge for one below what an NPC pays (in place of the cheap arrow), a filled bell in Muted for a watched item, and for one at or below its target the bell in Ink on a Raised disc with a Muted edge (as the scan panel lifts that row; no colour has the job).

### Settings

A page in the main window (1000px max): a menu of topics at the left (13rem) and the open topic's page beside it, with a Hairline between them. Picked by the user on 2026-12-29 over one long scroll, where test tools sat between everyday settings.

- **Menu:** "Settings" at 1.3rem/650, then a borderless button per page: Game, Alerts, Appearance, Sync, About, and Developer. Each has its name at 600 and, under it in Muted at 0.85rem, how it's doing now ("Ready to scan", "Confirmation 1 · 60%", "Up to date"; `src/settings/settings-menu.ts`), cut with an ellipsis. Hover fills Raised; the open page has `aria-current` and fills Accent Tint with a 1px inset Accent ring. Developer sits 1.25rem below the rest with its name in Muted. The menu stays put while a long page scrolls.
- **Page:** its name at 1.1rem/650 over a hairline-ruled list. Each row is a three-column grid: the setting's name in Muted (11rem), its value in Ink at 600 with a sentence or two of Muted help, and a default button for its action (Change, Recalibrate). Settings opens on Game, and so does coming back from setup.
- **Game:** the game window, the shop calibration, what happens when the game comes to the front, in a list well (Deep Ground, Strong Hairline, 6px radius, 14rem), and "Overlay on game", a checkbox as on Developer, on by default: off clears the marks at once, also during a scan.
- **Alerts:** "Alert sound", the same list well with Off and the bundled sounds, and a default "Play" button; picking a sound plays it. "Volume", a 14rem slider whose filled track is Accent (the chosen amount, like the checkbox's tick) with the percentage in Ink at 600; letting go plays the sound at that volume. Both go quiet (disabled) when the sound is off.
- **Appearance:** a tile per theme in `THEMES`, as toggle buttons in a labelled group: a sample of two list rows, the first one selected, then the label at 600 and the one line of help. The sample carries its own `data-theme`, so its colours are that theme's tokens. Hover fills Panel; the chosen tile takes the window tile's look, Accent Tint with a 2px inset Accent ring. Picking one applies it at once, here and in every open window (see Themes under Colors).
- **Sync:** while off, "Off" with two default buttons under each other, "Set up first device" and "Join with a code". Either opens its form in the same row, under the help: plain inputs with their labels above them (24rem), then a default button and an Accent "Cancel" link. Never a primary button: the window has its one. While on, a Status row ("Up to date", "Sending…", "The server can't be reached") whose help says when it last synced and what waits. Being offline is normal, so it's in Ink like any other value, never Warning or Error. A kind that stopped syncing gets a row of its own, "On hold". Devices lists each device at 600 with "This device" or when it was last seen in Muted, and a "Remove" link. The pairing code sits in a plain input's well at 1.3rem/650 in tabular figures, to be read here and typed on the other device. Turn off and Remove ask once more in their own place ("Laptop stops syncing and keeps its data."), not in a dialog.
- **About:** the version with Check for updates, and the credit for the sounds.
- **Developer:** "Collect test frames", an 18px Accent checkbox with On or Off at 600, how much is kept in Muted ("Kept now: 1.9 GB."), and two default buttons under each other: "Open folder" and "Clear", which asks once more in its own place as Turn off does and is disabled when nothing is kept. A folder it can't open or count says so in Warning. "Measure scan speed", the same checkbox. "Versions": Electron, Chrome, Node and the platform.

### Loading

Added 2026-11-28 (`src/ui/Skeleton.tsx`, the Loading block in `src/App.css`). Whatever is still loading shows as a placeholder in the shape and height of what's coming, so nothing moves when it arrives.

- **Ghost** (`--ghost`, Ink at 14% over whatever is below, so it holds on Panel and Ground and follows every theme): the fill of every placeholder shape. Text lines are 0.8rem bars with a 3px radius (half a control's, so they read as lines, not pills), icon tiles are the 38px tile, and a chart is its plot on a half-strength well with Hairline gridlines.
- **Shapes:** list rows (tile, a name of varying length, a shorter line under it, a figure at the right; 64px like item rows) in Prices, Watchlist, Inventory, Crafting (those two in the list frame), Sessions (no tile) and an unidentified name's "Could be"; the item panel below its heading (evidence line, drop and headline price, facts, chart, listings); a line in the listing drawer and in training's "Before here"; window tiles in setup. Calibration's capture well breathes while it captures.
- **Motion:** nothing for the first 300ms, so a quick load never flashes one; then it fades in over 200ms and its shapes breathe in opacity (1 to 0.5, 1.6s ease-in-out), each row 120ms after the one above, so the wait runs down the list. Not a shimmer: a bright sweep is a glow. Under reduced motion they breathe together, slower and shallower (2.4s, to 0.65).
- **Game panel:** a 2px **busy bar** along the header's foot while it starts (not while waiting for a game that isn't there) and while a shop you just opened is being read: a 40% Accent stroke ("live": the tracker is reading the game) running across in 1.4s, transform only, out of the layout. Under reduced motion it's the whole width, breathing. A shop that takes over 300ms to read also swaps the shop block for a placeholder of its head and six ledger lines at the rows' 4.6rem; rows read while you scroll update in place, with neither. While the scan starts, the body already says "Open a player shop and scroll through it."

### Meso Drop Glyph (signature)

A 24px decorative SVG (44px in the panel headline, 48px on the first-run card, 16px in the listings table and drawer) chosen by price tier: copper coin under 1k, gold coin under 100k, green bills under 10m, burlap sack with a gold coin badge at 10m and above. Each is drawn with a fill, a darker outline in the same hue and a single highlight stroke. It is `aria-hidden`: the price is always written beside it.

### Price Chart (signature)

A week of days on the x axis, price on y, 184px tall at the panel's real width, with Hairline gridlines and Muted axis labels at 12px. There is no wash, gradient or blur under the line: every mark is flat. The cheapest-to-dearest band is a rounded, opaque Band bar. The median is a 3px Chart Price line, broken where a day has no scan, with Chart Price dots ringed in the panel colour (larger on a day with no neighbour), drawn in over 700ms on cubic-bezier(0.16, 1, 0.3, 1) (static under reduced motion). Sold listings are sold coins with a Sold Ring inner ring. A dashed Muted crosshair and a Deep Ground tooltip (key, label, tabular figures) follow the pointer or keyboard; a "Show as table" disclosure gives the same data as a table. The legend (Typical for sale, Cheapest to dearest, Sold) shares its line with the range buttons. **Reference lines** (`src/prices/chart-references.ts`): your watch target and what an NPC pays, as 1.25px dashed lines across the plot behind the prices, labelled in 11.5px with the panel colour knocked out behind the letters: "Target 4,000" in Ink on a long dash at 75% at the right end, by the newest prices, and "NPC pays 400" in Muted on a short dash at the left end, so the two labels never meet. No colour has their job, so the dash and the label tell them apart, and they stay out of the full legend. A line stretches the axis only while the prices keep enough of it: half for your target, the line you act on, and two thirds for what an NPC pays. Past that (Iron Ore at 299 to 666 with an NPC paying 20) it isn't drawn and its label sits at the edge it's past, "NPC pays 20, below". A label moves under its line when a line would run through it, or, at the bottom where the day labels are, up past the line above. The chart's prices leave outliers out, so one troll listing never stretches it. The chart's name for screen readers and the table under "Show as table" give both values. The chart appears when the chosen range has anything in it; otherwise the panel says so in Muted.

### New Year's Fireworks (seasonal, main window)

From 22 December to 11 January, small fireworks go off now and then in the main window's title bar, behind its tabs and buttons: one to three bursts, a few quiet seconds, and again (`src/season/`). They are the game's own, at half size so a burst fits the bar, and dimmed so the labels stay readable. All of it stops while another window is in front, reduced motion leaves it out, and the game panel and the overlay never show it.

- **Subtle and around the date**, the user's pick (2026-12-29). Turned down: a countdown, pixel art drawn for the app ("scuffed"), a strip of the game's snowy town with monsters along the window's foot ("a little much"), and one big show at midnight.
- **Little surprises at the mouse**, the user's idea (2026-12-29): a click on an empty spot sets off a mini firework, and for a second tiny pixel sparks fly off the mouse, cooling from white through yellow to red, moving or not, and resting on a price gives a tiny burst beside its figures, at most once every ten seconds. Controls and text selection never trigger one, and clicks go through.
- **Never over the prices:** by itself, only the title bar moves. It has room to spare on every tab.
- Downloaded from maplestory.io once and kept in the app's data folder, as the item icons are; none of it is in the repo.

## Do's and Don'ts

### Do:

- **Do** name a new colour for its job, and give it a value in every theme.
- **Do** add a theme by supplying the same variables in `src/index.css` and registering it in `src/settings/theme.ts`.
- **Do** re-validate Up, Down, Chart Price and Sold for contrast and colour-blind separation whenever one changes or a theme is added.
- **Do** write the prices a screen answers with in Price with tabular figures, and put the meso drop immediately to the left.
- **Do** pick the drop by tier: copper under 1,000, gold coin under 100,000, bills under 10,000,000, sack above.
- **Do** use Chart Price for the chart's median line, dots and key, Band for its bars, and Sold for sold coins.
- **Do** write the 7-day change in Ink and let the trend line carry the direction.
- **Do** say "too few days" under 3 days of listings rather than drawing a trend.
- **Do** use Accent for every selection and focus state, including a 2px outline at 2px offset on focus-visible.
- **Do** say low data plainly in words ("Low data", with the counts it rests on) with the Warning mark.
- **Do** put item icons on the Well tile (graphite, not pale).
- **Do** keep the list and the item panel scrolling separately.
- **Do** build depth from the graphite tonal steps and Hairlines; keep shadows for the listing drawer and the chart tooltip.
- **Do** use 6px on controls and 8px on panels.

### Don't:

- **Don't** name a token for its hue or its theme, or write a raw colour in a component; the meso drops are the only fixed colours.
- **Don't** use Price as a chart line, dot, band or key; it is for price text only.
- **Don't** colour the 7-day change, or let colour alone carry a trend's direction.
- **Don't** give a job colour a second meaning, or use one as a decorative border, tint or heading colour.
- **Don't** let the meso drop stand in for the number; it is decorative and always accompanies a written price.
- **Don't** add a second primary button to a window.
- **Don't** keep showing a shop the game no longer shows as if it were current; take it out of live colour.
- **Don't** collapse the layers into one muddy tone; each step must stay visibly apart from the next.
- **Don't** put a wash, gradient or blur in the chart, or add coloured glows or halos to controls, text or cards.
- **Don't** open item detail inside the list; the item panel beside it is the one place for it.
- **Don't** push the MapleStory flavour beyond the item icons and drops into game-skin chrome (pixel frames, bevelled game panels, fantasy display type). The New Year's Fireworks are the one exception, for three weeks a year.
