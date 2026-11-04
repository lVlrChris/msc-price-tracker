---
name: MapleStory Price Tracker
description: Meso Drops. A warm cocoa price-lookup window where every price carries the meso drop it is worth.
colors:
  cocoa-ground: '#1b1512'
  cocoa-deep: '#15100d'
  roasted-panel: '#2a201a'
  roasted-panel-raised: '#34281f'
  roasted-panel-hover: '#3e3026'
  hairline: '#3b2e25'
  hairline-strong: '#4d3c30'
  cream-ink: '#f7eedf'
  latte-muted: '#bfae9c'
  meso-gold: '#f2b544'
  meso-gold-hover: '#f6c262'
  meso-gold-ink: '#2b1c05'
  meso-gold-chart: '#b8862a'
  jade: '#5fb8a6'
  jade-tint: '#23352f'
  sold-violet: '#9a7be0'
  sold-violet-ring: '#d9ccf7'
  warn-apricot: '#e39b6b'
  cheap-green: '#74c784'
  error-coral: '#f19584'
  drop-copper: '#c97b3a'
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
  xs: '6px'
  control: '10px'
  row: '12px'
  search: '14px'
  panel: '16px'
  card: '18px'
spacing:
  hairline-gap: '2px'
  xs: '0.5rem'
  sm: '0.75rem'
  md: '1.25rem'
  lg: '1.5rem'
  xl: '2rem'
  gutter: '2.5rem'
components:
  button-primary:
    backgroundColor: '{colors.meso-gold}'
    textColor: '{colors.meso-gold-ink}'
    rounded: '{rounded.control}'
    padding: '0.5rem 1rem'
  button-primary-hover:
    backgroundColor: '{colors.meso-gold-hover}'
  button-secondary:
    backgroundColor: '{colors.roasted-panel-raised}'
    textColor: '{colors.cream-ink}'
    rounded: '{rounded.control}'
    padding: '0.5rem 1rem'
  button-secondary-hover:
    backgroundColor: '{colors.roasted-panel-hover}'
  button-active:
    backgroundColor: '{colors.jade-tint}'
    textColor: '{colors.cream-ink}'
  button-link:
    textColor: '{colors.jade}'
  tab:
    textColor: '{colors.latte-muted}'
    rounded: '{rounded.control}'
    padding: '0.5rem 0.9rem'
  tab-active:
    backgroundColor: '{colors.roasted-panel}'
    textColor: '{colors.cream-ink}'
  input-search:
    backgroundColor: '{colors.roasted-panel}'
    textColor: '{colors.cream-ink}'
    rounded: '{rounded.search}'
    height: '56px'
    padding: '0 1.1rem'
  input-field:
    backgroundColor: '{colors.cocoa-deep}'
    textColor: '{colors.cream-ink}'
    rounded: '{rounded.control}'
    padding: '0.5rem 0.75rem'
  item-row:
    textColor: '{colors.cream-ink}'
    rounded: '{rounded.row}'
    padding: '0.4rem 0.8rem 0.4rem 0.4rem'
  item-icon:
    backgroundColor: '{colors.cocoa-deep}'
    rounded: '{rounded.xs}'
    size: '36px'
  item-icon-large:
    backgroundColor: '{colors.cocoa-deep}'
    rounded: '{rounded.control}'
    size: '76px'
  item-row-hover:
    backgroundColor: '{colors.roasted-panel}'
  item-row-selected:
    backgroundColor: '{colors.roasted-panel-raised}'
  item-card:
    backgroundColor: '{colors.roasted-panel}'
    textColor: '{colors.cream-ink}'
    rounded: '{rounded.card}'
    padding: '1.5rem 1.6rem 1.25rem'
  panel:
    backgroundColor: '{colors.roasted-panel}'
    textColor: '{colors.cream-ink}'
    rounded: '{rounded.panel}'
    padding: '1.25rem 1.4rem'
  chart-tooltip:
    backgroundColor: '{colors.cocoa-deep}'
    textColor: '{colors.cream-ink}'
    rounded: '{rounded.control}'
    padding: '0.6rem 0.75rem'
    width: '190px'
  notice:
    backgroundColor: '{colors.roasted-panel}'
    textColor: '{colors.cream-ink}'
    rounded: '{rounded.row}'
    padding: '0.9rem 1rem'
---

# Design System: MapleStory Price Tracker

## Overview

**Creative North Star: "Meso Drops"**

The window is a warm, dim room beside the game: a cocoa ground, roasted-brown panels, cream ink. Every price is written in meso gold and carries a small drop beside it, sized by what it is worth, the way bigger amounts drop as bigger loot in MapleStory: a copper coin, a gold coin, a bundle of green bills, a burlap sack. That ladder is the one place the game shows through. The rest stays a calm, dense lookup tool, MapleStory-flavoured but never a fan-made game skin, and less stern than a trading terminal.

Colour variation comes from the world's own materials, and each has one job. Gold means price (and the single primary action). Jade means "selected" or "focused". Violet means "sold". Apricot means "too little data to trust". Nothing else is coloured, so a glance from the game lands on the gold number first, the drop beside it second, and the evidence (listings, shops, age) in latte third.

The system deliberately refuses the category default of a neutral charcoal table with one blue accent. Depth is tonal (ground, panel, raised panel) with one soft float under the answer card. Corners are soft and nest by size. Type is the Windows system sans with tabular figures on every number.

**Key Characteristics:**

- Warm cocoa ground with roasted-brown tonal layers; no neutral greys.
- Meso gold reserved for price text and the one primary action.
- The four-tier meso drop glyph beside every price, decorative, never replacing the number.
- Jade for selection and focus, violet for sold, apricot for thin data.
- System UI sans, tabular figures for every price and count.
- Soft nested radii (6–18px); depth by tone, one soft float, no glows.

## Colors

A warm, low-light palette of cocoa and cream where four saturated materials (gold, jade, violet, the drop tiers) each carry exactly one meaning.

### Primary

- **Meso Gold** (meso-gold): every price in text (list prices, the headline lowest price) and the fill of the primary action button. On the button it takes the dark Meso Gold Ink (meso-gold-ink) label and lightens to Meso Gold Hover (meso-gold-hover) on hover. In the chart it appears only as the blurred wash beneath the median line, never as a mark.
- **Chart Gold** (meso-gold-chart): the same gold one step deeper, for chart marks only: the median line, its dots, the cheapest-to-dearest band, and their legend keys. Validated against the card surface (roasted-panel) in dark mode for lightness band, chroma floor, CVD and normal-vision separation from Sold Violet, and contrast.

### Secondary

- **Jade** (jade): selection and focus. The focus-visible outline, the caret, the text selection tint, the search field's focused border, the selected list row's inset ring, the active tab's underline, and link-style buttons. Jade Tint (jade-tint) fills an active toggle button or a selected window thumbnail.

### Tertiary

- **Sold Violet** (sold-violet): sold listings, drawn as a violet coin with a pale lilac inner ring (sold-violet-ring) in the chart, its legend key and its tooltip rows. Validated against Chart Gold on the card surface.

### Status

- **Apricot** (warn-apricot): data not to trust yet. The warning glyph of the Low data mark (on the card's evidence line and before the count in a list row), and in the scan panel the ⚠ mark on an unsure reading, the glyph on problem notes and a refused input's border. Said plainly, in ink, with this one coloured mark.
- **Coral** (error-coral): error text and the error notice glyph.
- **Cheap Green** (cheap-green): a price well under the item's usual one. Only the scan panel's down arrow; a lighter step of the bills drop's green, kept clear of Jade by hue and of Meso Gold under colour-blind vision by lightness.
- Success has no colour of its own: it is Cream Ink at 600 with a plain tick (the setup's "Shop found" line, the DB check). A good read in the scan panel is a Latte tick.

### Meso Drop Materials

- **Copper** (drop-copper), **Gold Coin** (meso-gold), **Green Bills** (drop-bills), **Burlap Sack** (drop-sack, with a gold coin badge): the fills of the four drop glyphs. They live only inside the glyph; they are not UI colours.

### Neutral

- **Cocoa Ground** (cocoa-ground): the window background and the sticky data bar.
- **Cocoa Deep** (cocoa-deep): the top bar, text inputs, code chips, the chart tooltip, thumbnail wells. One step below the ground, for things that sit "in" rather than "on".
- **Roasted Panel** (roasted-panel): cards, panels, the search field, row hover, the active tab.
- **Roasted Panel Raised** (roasted-panel-raised): default buttons and the selected list row. Hover on a default button deepens to roasted-panel-hover.
- **Hairline** (hairline) and **Hairline Strong** (hairline-strong): dividers, card borders and chart gridlines; the strong step for control borders, notices and the tooltip edge.
- **Cream Ink** (cream-ink): all primary text.
- **Latte** (latte-muted): secondary text: evidence lines, ages, axis labels, table headers, inactive tabs, placeholders.

### Named Rules

**The One Job Rule.** Each saturated colour has one meaning. Gold is price, jade is selection, focus and "live", violet is sold, apricot is data not to trust yet, cheap green is a price well under the usual, coral is an error. Never borrow one for decoration or for a second meaning.

**The Price Gold Rule.** Bright Meso Gold appears only as price text, the primary action's fill, and the chart's blurred wash. Chart marks use Chart Gold. Gold is never a border, a background tint, a heading colour or an icon colour elsewhere.

## Typography

**Display Font:** Segoe UI Variable Display (with Segoe UI, system-ui)
**Body Font:** Segoe UI Variable Text (with Segoe UI, system-ui, sans-serif)
**Label/Mono Font:** Cascadia Mono (with Consolas), for inline code only

**Character:** The Windows system sans, set at a 15px base so the window reads comfortably from beside the game. Segoe's display optical cut is used for only the two lines that answer the question: the item name and its lowest price.

### Hierarchy

- **Display** (700, 2.35rem, 1.05, -0.01em, tabular): the item card's headline price, in Meso Gold. When nothing was seen this week it shows the last known price in Latte.
- **Headline** (650, 1.45rem, 1.2, -0.01em): the item name at the top of the card.
- **Title** (650, 1rem to 1.1rem): section headings ("Recent", panel titles) and the wordmark (1.05rem). Weight, not size, separates them from body.
- **Body** (400, 15px, 1.45): all running text; list row names at 600 weight; key facts at 1.1rem/600. The search field sets its input at 1.15rem.
- **Label** (400, 0.85rem to 0.92rem): evidence lines, ages, legend, fact labels, table headers, tooltip text, the data bar, all in Latte.

### Named Rules

**The Tabular Figures Rule.** Every price, count and table number is set with tabular figures, so columns of prices align by digit and a changing number does not jitter.

**The Two Answers Rule.** The display cut is reserved for the item name and the headline price. Everything else is the text cut, separated by weight (400 / 600 / 650) rather than by more sizes.

## Layout

A fixed top bar (60px, Cocoa Deep, hairline below) over a centred content area capped at 1480px with a 2.5rem side gutter. Lookup is a two-column grid: the list column takes 1.15fr and the answer card at least 380px of 1fr, with a 2rem column gap. The card holds everything about the item, its listings included, so it is usually the taller column; it is not sticky, since a sticky card taller than the window would hide its own bottom. A sticky data bar (listings, shops, last scan) sits at the foot of the window with a hairline above.

List rows are a four-column grid (name, drop + price, evidence, age) with 2px between rows, so hover and selection read as raised tiles rather than striped lines. Prices sit right-aligned with their drop immediately to the left: the drop belongs to the price, not the item.

Spacing is rem-based on the 15px root: 0.5rem and 0.75rem inside controls and rows, 1.25–1.5rem between groups, 2rem between columns, 2.5rem at the window edge.

Responsive behaviour targets desktop window widths. The window minimum is 1100px. At 1280px and below, the age column shrinks to the short form ("3h") so names keep their room. Only below 1000px (a window snapped narrower than its minimum) does the card stack under the list and lose its stickiness.

## Elevation & Depth

Depth is tonal first: Cocoa Deep for wells and chrome, Cocoa Ground for the page, Roasted Panel for surfaces, Roasted Panel Raised for things that are selected or pressable. Shadows are reserved for the two things that genuinely float: the answer card and the chart tooltip. Both are soft and dark; neither is coloured.

### Shadow Vocabulary

- **Card float** (`box-shadow: 0 14px 34px rgba(0, 0, 0, 0.35)`): the item card, the first-run card and the listing drawer.
- **Tooltip float** (`box-shadow: 0 8px 24px rgba(0, 0, 0, 0.45)`): the chart tooltip.
- **Selection ring** (`box-shadow: inset 0 0 0 1px #5fb8a6`): the selected list row. An inset stroke, not a lift.
- **Tab underline** (`box-shadow: inset 0 -2px 0 #5fb8a6`): the active top-bar tab.

### Named Rules

**The No Glow Rule.** No coloured shadows or halos around controls, text or cards. The chart's blurred gold wash is a data fill under the median line, clipped below it, and is the only blur in the system.

## Shapes

Soft, friendly corners that grow with the container: 6px for small wells (code chips, thumbnails, the chart's focus outline), 10px for controls (buttons, tabs, inputs, tooltip), 12px for list rows, notices and skeletons, 14px for the search field, 16px for developer panels, 18px for the answer card. Borders are 1px hairlines in the warm brown steps; there are no hard edges or zero radii in the UI. Icons are line icons on a 20px grid with a 1.75 stroke and round caps; the meso drops are the only filled, multi-colour illustrations we draw. Game item icons are content, not illustration: the item's own picture, shown as the game draws it.

## Components

### Buttons

Quiet, warm and tactile; only one shouts.

- **Shape:** gently rounded (10px), 1px border.
- **Primary:** Meso Gold fill and border with dark Meso Gold Ink label at 650 weight, 0.5rem 1rem padding, an optional 16px line icon before the label. One per window: the top bar's Scan action. While scan setup is showing, Scan steps down to a default button and setup's "Save & start" is the window's one gold action.
- **Default:** Roasted Panel Raised fill, Hairline Strong border, Cream Ink label.
- **Hover / Focus:** background shifts over 120ms ease-out (default to roasted-panel-hover, primary to meso-gold-hover). Focus is a 2px Jade outline at 2px offset on every focusable element.
- **Active toggle:** Jade border on Jade Tint.
- **Link:** no chrome, Jade text, underlined at a 3px offset.
- **Disabled:** 50% opacity, default cursor.

### Navigation

- **Top-bar tabs:** transparent, Latte text, 10px radius. Hover raises to Roasted Panel with Cream Ink. The current tab keeps the Roasted Panel fill and gains a 2px inset Jade underline.

### Inputs / Fields

- **Search:** the hero control. 56px tall, 14px radius, Roasted Panel with a Hairline border, a 20px search icon in Latte, input text at 1.15rem. On focus-within the whole field's border turns Jade. Once anything is typed, a Latte close icon button (the default 36px icon button, hovering to Roasted Panel Raised) sits at the right with 10px around it; it clears the search and puts the focus back in the input.
- **Plain inputs:** Cocoa Deep well, Hairline Strong border, 10px radius, Latte placeholders.

### Item Rows

- **Style:** transparent four-column rows, 12px radius, 2px apart. The item icon, then the name in Cream Ink at 600, ellipsised; price in Meso Gold at 650 with its drop; evidence and age in Latte at 0.9rem.
- **State:** hover fills Roasted Panel; selected fills Roasted Panel Raised with a 1px inset Jade ring.
- **Headline figure:** the row shows the same figure as the card (`headline()` in src/headline.ts): the median sold price once sales are enough, otherwise the cheapest asking price. The evidence column says what it rests on: "6 sales" or "20 listings".
- **Low data:** when `dataStrength` (src/data-strength.ts) says low (fewer than 5 in 7 days, or fewer than 3 sellers), an apricot 14px warning glyph sits before the count ("⚠ 5 listings"); screen readers hear "Low data:" first, and the row's title gives the sellers.
- **Stacks:** every price is each (`price / bundle`). An item sold in stacks shows "/ea" after its list price in Latte at 400 (0.85em), and its headline reads "cheapest asking price each". Below 10 mesos a price each keeps two decimals ("0.45").
- **Nothing this week:** the last known price goes out of live colour (Latte price, greyed drop) and the evidence reads "none this week".
- **Loading:** 48px Roasted Panel skeleton tiles at 60% opacity.
- **Watched:** a 14px filled bell in Latte right after the name, outside its ellipsis so it stays visible on a cut-off name; screen readers hear "Watched". It has no colour of its own (every colour already has a job): the bell's shape carries the meaning.

### Unidentified Names

Listings whose name resolves to no item. They aren't items, so they stay out of the item rows and carry no price: a cut-off name's listings can be several different items, and a median across them would be a wrong number that looks right.

- **Section:** a closed disclosure below the list ("Unidentified 7": 650 Cream Ink, the count in Latte), opening by itself while searching. A Latte line says what these are.
- **Rows:** quieter than item rows on purpose: no icon well, no price, the name at 400 in Cream Ink, then "4 possible" (or "no match") and the age in Latte, lined up with the item rows' evidence and age columns. Hover and selection as for item rows.
- **Card:** the name without an icon, the Low data style mark reading "Not identified", one Latte line saying why and how it gets settled, then "Could be": the items it fits, each a row with its icon that opens that item. No headline price, no facts, no chart, no Watch. The listings table stays: each listing's own price is a real reading.

### Item Icon

The item's own pixel-art icon from the game (maplestory.io), beside its name: the icon belongs to the item as the drop belongs to the price. It sits in a Cocoa Deep well, 36px with a 6px radius in list rows, and 76px with a 10px radius beside the card title, where the icon is drawn at 2× with `image-rendering: pixelated`. No frame, bevel or border: the picture is content, not game-skin chrome. Decorative (`aria-hidden`), since the name is always written beside it. A name not matched to an item keeps the empty well, so names stay aligned and the missing picture quietly says "not matched yet".

### Cards / Containers

- **Answer card:** 18px radius, Roasted Panel, Hairline border, card float shadow, 1.5rem 1.6rem 1.25rem padding. Everything about one item on one screen beside the list (there is no separate item page). Order: item name, evidence line, headline (drop + headline price, key facts, Range), chart with its ranges, listings.
- **Watch toggle:** at the right of the card heading, a default button with a 16px bell: an outline in Latte and "Watch" when off, filled in Cream Ink and "Watching" when on (`aria-pressed`). Only for items; a cut-off name that fits several items has none, since a watch needs an item.
- **Evidence line:** what the headline rests on, in Latte: "5 listings · 1 seller · seen on 1 of the last 7 days". On low data it starts with the Low data mark: the apricot glyph and "Low data" in Cream Ink at 600.
- **Headline:** the price says which figure it is: "sold for · median of 5 sales" or "cheapest asking price" (asking, never passed off as sold). Facts beside it give the other figures: Typical asking and Sold for (with its sale count in Latte), or Cheapest asking when sales lead. Nothing this week: "Not seen in the last 7 days." and the last known price in Latte with a greyed drop, "cheapest asking price, last seen 22 Oct".
- **Panels (developer tabs):** 16px radius, Roasted Panel, Hairline border, no shadow, 1.25rem 1.4rem padding; Latte paragraphs.
- **Notices:** 12px radius, Roasted Panel, Hairline Strong border, a coloured line icon (Coral for errors) beside Cream Ink text.
- **Tables:** full width, collapsed, Hairline row dividers, Latte headers at 0.85rem/600. Sold-out rows go Latte.

### Answer Card: Range, Chart Ranges, Listings, Drawer

What the answer card adds below the figures (`src/ItemCard.tsx`):

- **Range:** a fact beside the others, cheapest to dearest asking price this week, each.
- **Listing drawer:** clicking a listing row (or its price, which is the row's button) opens a 380px drawer at the right, below the top bar: Roasted Panel, a Hairline left edge, the card float, sliding in over 180ms (not at all with reduced motion). "Listing" at 1rem/650 and a close icon button; the listing's price at 1.25rem; then Hairline-ruled facts, a Latte label column and the value with a Latte note under it: Price line (what OCR read, its confidence, Apricot with "worth checking" below 70), Name (what OCR read, and how it became the item: tooltip, exact, cut-off name completed, misread corrected), Shop and seller, Where (map and channel, "Not recorded" in Latte for older shops), Seen (time, age, scan session), Visit (rows read there, when). Below the facts, two default buttons fix a bad reading: **Correct the price** opens an inline form (the bundle's price, typed the way players write prices, and how many it's for, with a Latte line saying it's the whole bundle's price; Save and Cancel, Escape cancels), and **Leave out of prices** (or **Count it again**) excludes the reading from every figure, the chart and the scan panel's arrows. A corrected price says "price corrected by you" under OCR's reading, which always stays. An excluded reading says "Left out of the prices." at 600 under its price, and its price is struck through in Latte with a greyed drop, in the drawer and the table, where it stays listed. After a fix the card loads again and the drawer stays on the reading. The open row keeps the Jade selection ring; Escape closes the drawer.
- **Chart ranges:** 24h, 7d and 30d as small toggle buttons (active toggle) at the right above the chart, 7d first shown. They change only the chart; the figures stay on the week. 24h has a column per hour, labelled every third hour and "Now" (never two labels side by side); 30d labels every fifth day and "Today". Bands narrow with the columns (at most 45% of one). A range with nothing in it says "No listings in the last 24 hours." in Latte.
- **Listings:** the card's last section, ruled off from the chart with a Hairline; a table, not a card in a card. "Listings · last 7 days" at 1rem/650 with three toggle buttons at the right (For sale, Sold, Low confidence, each with its count in Latte; on is the active toggle, Jade border on Jade Tint). All on by default, since every listing counts in the figures. The table has a fixed layout so it fits the card's column: price each (drop or violet sold coin, Meso Gold or Latte when sold, "/ea" for stacks, a lilac "sold" word), shop (the seller, then the map and channel in Latte, or the shop title when no place was recorded, cut off with an ellipsis: that's how you find the shop in the game), seen (short age, the full time on hover), and OCR confidence, Apricot below 70. The drawer shows a stack in full, "5 for 300,000 · 60k/ea".

### Scan Setup (main window)

Not a modal: a page in the content area, shown only when something is missing. A heading at 1.3rem/650 in the text cut, "Step N of 2" in Latte beside it (only when both steps are needed), and a Latte close icon button at the right.

- **Window picker:** like choosing a window to share on a call. A grid of tiles (240px minimum) with a 16:9 preview in a Cocoa Deep well (8px radius) and the window title below, ellipsised. Hover fills Roasted Panel; the selected tile fills Jade Tint with a 2px inset Jade ring and a round Jade tick on the preview's corner.
- **Calibration:** instructions (340px) beside the full capture, which gets the room. Each instruction has a Latte circle that becomes a Cream Ink tick when done. Drawn boxes: the shop in Jade with a 15% Jade fill, the anchor in Cream Ink; both carry a 1px Cocoa Deep outline so they show on the game's pale windows. Below a hairline, the test line says what a fresh capture found.

### Scan Panel (its own window)

A narrow (440px default, 320px minimum) ordinary window on Cocoa Ground, beside the game; the main window stays open behind it. Top to bottom:

- **Header:** a 10px Jade live dot that breathes in opacity (2.4s, static under reduced motion; Latte and still whenever the panel isn't reading the game), the status in Cream Ink at 650 ("Scanning", "Waiting for a shop", "Paused", "Waiting for the game", "Stopped"), the elapsed time in Latte tabular figures, and End as a default button with a stop icon.
- **Place:** above the counts, on their indent, at 0.9rem: where a shop opened now would be saved, "Free Market <7> · Ch. 18" in Cream Ink, or whichever half is known. A missing half is a problem note with the Apricot glyph, since a shop saved now won't say where it is: "Channel not known. Shops are saved without it. Open the channel list." It sits below any other problem note, and stays away while the game is paused or lost. After a fade the last place stays up in Latte, and no warning shows for 3 seconds after a fade or the scan's start, so walking between rooms never flashes one.
- **Counts:** "N shops · N rows saved" in Latte, hairline below.
- **Problem note:** a Notice (12px radius, Roasted Panel, Hairline Strong) that names the problem in Cream Ink at 600 and the way out in Latte, with a Jade link when the way out is an action. Apricot glyph for problems, Coral for errors, none for "no shop open".
- **Shop:** title at 1.1rem/650, "by seller" and "N rows · N new" in Latte. Rows in shop order, hairline-divided, two lines each: a 16px drawn mark (Latte tick, Apricot ⚠, Latte dashed covered square), the item icon in its 36px well beside both lines, the name at 600, wrapping rather than cut off; under it, in Latte at 0.8rem, where the name came from when it isn't what OCR read ("Full name from the tooltip", "OCR read “…”"); then the drop and the Meso Gold price, "N for" and "/ea" in Latte, and the OCR confidence right-aligned in Latte (Apricot when unsure). A row is unsure when its price line is, or when no item is known for its name (`isUnsure()` in src/ocr-confidence.ts), so a name a tooltip or the item list settled loses its mark, and a cut-off name that fits several items keeps it until you hover it. A row under a tooltip stays as it was, from its last reading, and only its mark changes to the covered square, so the list holds still as the mouse moves. The memory goes when the shop scrolls (`src/slot-memory.ts`), because the hidden row is then another listing: a covered row nothing is known about shows an empty well and says how to uncover it, and neighbouring ones collapse into one line.
- **Look up:** a 28px Latte magnifier (the default icon button) at the end of a row's name line, shown on row hover or keyboard focus (always on touch screens). It brings the main window forward on Lookup with that item searched and its card open. It stays out of sight otherwise, so a glance at the panel sees prices, not a column of icons.
- **Verdict:** after a for-sale price, a 16px drawn arrow (2.25 stroke) says how it compares with the item's for-sale listings this week in other shops (`verdict()` in src/verdict.ts): down in Cheap Green at 80% of the median or less, up in Cream Ink at 125% or more. Typical, low data (`dataStrength`) and sold rows draw nothing. No word on screen: the arrow's title and screen-reader text give it ("Cheap: 31% below the usual 1,300 (5 listings this week)").
- **Watched:** a 14px bell after the name, as in Lookup's list: filled in Latte for a watched item, an outline when a cut-off name only might be one (with "maybe watched: hover to check" in Latte at 0.85rem below the name). At or below the target, the bell turns Cream Ink, "at your target (900)" sits below the name in Cream Ink at 600, and the whole row lifts to Roasted Panel Raised with a 12px radius (the hairlines beside it give way), so it shows at a glance from the game. No colour: none has that job. The log says it once per listing per shop visit ("Watched: Elixir, 5,200 each at Calbiin's shop", "At your target: …", "Maybe watched: …"); at or below the target also raises a silent Windows notification.
- **Sold rows:** a lilac "sold" word after the name, the violet sold coin in place of the drop, and the price in Latte: sold, not on offer.
- **Stale shop:** when the shop is no longer on screen, the block stays for reference with names and prices in Latte, drops and item icons greyed, and "no longer open" in place of the counts.
- **Foot:** on Cocoa Deep with a hairline above: the four latest events (time in Latte, newest in Cream Ink, warnings Apricot, errors Coral).

### Watchlist

A page in the main window (1120px max): "Watchlist" at 1.3rem/650 with the item count in Latte beside it, then Lookup's rows, wider, in six columns: icon and name at 600, the target ("target 10k" in Latte and ink, or "no target"), the drop and the cheapest price per unit this week in Meso Gold (with "/ea" in Latte for a bundle), the evidence (the listing count, with the apricot Low data mark when it's too little), the seller and the map and channel in Latte, or the shop title when no place was recorded (ellipsised), and the age. Target and price sit side by side, both right-aligned, so they compare at a glance.

- **At or below target:** those rows come first, under their own heading "At or below your target" at 1rem/650, above "Watching" for the rest. Said in words, as structure: no colour has that job.
- **Row:** hover fills Roasted Panel; the name is the row's button, stretched over the whole row, so a click anywhere opens the item in Lookup (other controls in the row sit above it).
- **Target, edited in place:** the target reads as text until pointed at, then lifts like a default button (Roasted Panel Raised, Hairline Strong, 6px radius). A click turns it into a small right-aligned plain input (6px radius) with "Enter saves · Esc cancels" in Latte at 0.75rem below. Players' shorthand works ("10k", "1.5m"); an empty input clears the target. A price it can't read gets the apricot border of a refused input and says so in Cream Ink ("Not a price: try 800 or 1.5m"). Enter or Esc gives the focus back to the target; clicking away saves a valid price and drops anything else.
- **Not seen:** "none this week" or "never seen" as the evidence, with no price.
- **Empty:** "Nothing on your watchlist yet.", one Latte line saying how to watch an item (62ch max), and a Jade "Go to Lookup" link.

### Overlay (on the game window)

A transparent, click-through window over the game's client area while you scan (`src/Overlay.tsx`, docs/overlay-plan.md). It draws nothing of its own, only marks on the rows that need a look; rows read fine, sold rows without a deal, and rows covered by a tooltip or the cursor get nothing, so a clean shop means everything was read. It hides while another app's window is in front of the game or the game is minimised.

- **Badge:** a 20px disc in Cocoa Deep at 92% with a 1px Hairline Strong edge, at the right end of the row's price line (where "1 for 2,999 mesos" leaves room), so it reads on MapleStory's pale shop window without a colour of its own. Several marks on one row sit side by side, 3px apart.
- **Marks:** the scan panel's, at 14px, except that an unsure reading is an Apricot question mark, since the app is asking what it read: the Cheap Green down arrow for a cheap price, a filled bell in Latte for a watched item, and for one at or below its target the bell in Cream Ink on a Roasted Panel Raised disc with a Latte edge (as the scan panel lifts that row; no colour has the job).

### Settings

A page in the main window (880px max): "Settings" at 1.3rem/650, a "Scanning" group heading at 1rem/650, then a hairline-ruled list. Each row is a three-column grid: the setting's name in Latte (11rem), its value in Cream Ink at 600 with one line of Latte help, and a default button for its action (Change, Recalibrate). Developer checks sit collapsed below.

- **Watchlist group:** "Alert sound", a list in a plain input's well (Cocoa Deep, Hairline Strong, 10px radius, 14rem) with Off and the bundled sounds, and a default "Play" button; picking a sound plays it. "Volume", a 14rem slider whose filled track is Jade (the chosen amount, like the checkbox's tick) with the percentage in Cream Ink at 600; letting go plays the sound at that volume. Both go quiet (disabled) when the sound is off.

### Meso Drop Glyph (signature)

A 24px decorative SVG (44px in the card headline, 48px on the first-run card) chosen by price tier: copper coin under 1k, gold coin under 100k, green bills under 10m, burlap sack with a gold coin badge at 10m and above. Each is drawn with a fill, a darker outline in the same hue and a single highlight stroke. It is `aria-hidden`: the price is always written beside it.

### Price Chart (signature)

A week of days on the x axis, price on y, three Hairline gridlines with Latte axis labels at 12px. The cheapest-to-dearest band is a rounded Chart Gold bar at 45% opacity; the median is a 3px Chart Gold line with Chart Gold dots ringed in the card colour, drawn in over 700ms on cubic-bezier(0.16, 1, 0.3, 1) (static under reduced motion). Beneath it a wide Meso Gold stroke, blurred and clipped below the line, makes the warm wash. Sold listings are violet coins with a lilac inner ring. A dashed Latte crosshair and a Cocoa Deep tooltip (key, label, tabular figures) follow the pointer or keyboard; a "Show as table" disclosure gives the same data as a table. The chart appears only once an item has been seen on two days; before that the card says so in Latte.

### Data Bar

Sticky at the foot on Cocoa Ground with a hairline above; Latte labels with the counts in Cream Ink at 600.

## Do's and Don'ts

### Do:

- **Do** write every price in Meso Gold with tabular figures, and put its meso drop immediately to its left.
- **Do** pick the drop by tier: copper under 1,000, gold coin under 100,000, bills under 10,000,000, sack above.
- **Do** use Chart Gold (meso-gold-chart) for every chart mark and Sold Violet for sold coins; these two were validated together on the card surface.
- **Do** use Jade for every selection and focus state, including a 2px outline at 2px offset on focus-visible.
- **Do** say low data plainly in words ("Low data", with the counts it rests on) with the apricot warning glyph.
- **Do** build depth from the cocoa tonal steps; keep shadows for the answer card and tooltip.
- **Do** nest radii by container size (10px controls inside 18px cards).

### Don't:

- **Don't** use bright Meso Gold (meso-gold) as a chart line, dot, band or key; it is for price text, the primary action and the chart wash only.
- **Don't** give gold, jade or violet a second meaning, or use them as decorative borders, tints or heading colours.
- **Don't** let the meso drop stand in for the number; it is decorative and always accompanies a written price.
- **Don't** add a second gold primary button to a window.
- **Don't** keep showing a shop the game no longer shows as if it were current; take it out of live colour.
- **Don't** fall back to a neutral charcoal ground with a single blue accent; the ground is warm cocoa.
- **Don't** add coloured glows or halos to controls, text or cards.
- **Don't** push the MapleStory flavour beyond the drops into game-skin chrome (pixel frames, bevelled game panels, fantasy display type).
