---
version: 1
slug: "src-scanpanel-tsx"
primary_target: "src/ScanPanel.tsx"
related_targets: ["src/ScanSetup.tsx"]
---

# Scan panel (its own window) and Scan setup (main window)

Mode: Operate. A narrow ordinary window beside the windowed game (raised above it when you switch to the game, never taking focus) while the user browses shops by hand; glanced at, rarely touched. Setup (pick window, calibrate) happens occasionally in the main window. Extends Market Graphite in DESIGN.md (Ellinia and Perion themes): no new identity, same job-named tokens, the meso drop on every price.

## Direction contract

THESIS: The scan as a quiet companion strip, per docs/wireframes.md "Scan panel A/D": what the tracker sees right now, in shop order, and whether anything needs you. Refuses the developer capture screen (raw frame, buttons, tables) it replaces.

OWN-WORLD: Market Graphite as DESIGN.md records it: graphite ground and panels, Ink and Muted text, Price only on prices, Accent for the live/selection state, Sold for sold, Warning for problems, Cheap only on the cheap arrow. Row marks are drawn SVG, not glyph characters.

STORY: Press Scan; the panel opens beside the game and starts by itself. While you scroll a shop it lists that shop's rows with their prices and drops, marks rows hidden by a tooltip, and counts what was saved. Problems (no shop, lost window, nothing matched for a while) say what to do. End closes it and the main window shows the scan in Sessions.

FIRST VIEWPORT: Panel ~440 px wide: header with live dot, "Scanning", elapsed time, End. Session counts line. Current shop block (title, seller, new rows this visit). Rows list in shop order as ledger lines (item icon, name, a right-hand price column with drop and verdict slot, a second line only for what needs saying). Interval and event log at the foot. Setup in the main window: step 1 window picker, step 2 calibration on the full frame with a live "shop found" test, then Save & start.

FORM: Extension of the established world, structure fixed by the wireframes, so the roll was recorded but not dealt (no concept round). seed:fe11d1c8e18d52af

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance

## Decisions

- 2026-11-08, rows: Ledger, picked on the decision page over Price first (price as the headline, names muted under it) and Shop and finds (one-line rows plus a session list of finds, which needs new scan state). Good readings carry no mark and no confidence number; only rows that need you get a second line. Review ran on a fake game feed (scratchpad harness: a canvas window with fixture images, stubbed readings).
- The name is the Prices link, replacing the hover magnifier: its column made long names wrap early.
- 2026-11-08, stability (the user: "the layout is bouncing around too much because data gets filled in or changes"): fixed-height rows (two-line name plus one detail line), a fixed-width price column, notes moved to the foot, the place line always present, the timer pinned beside End, one line per covered row, no "No shop open" note. Measured with a layout-shift recorder on a scripted session: total shift 0.262 before, 0.056 after, and no shift moves a row.
- 2026-11-08, place warning (the user: "I want to avoid poor data without locations"): moved from a foot note to a two-line Warning-washed band that takes the place and counts block, picked over a one-line band that left the fix in the foot. The block is a fixed 3.6rem either way; checked offscreen at 440 and 320 px in both themes, shop top identical in every state.
- 2026-11-08, below what an NPC pays: the user picked "floor arrow, words, and lift the row" over the same without the lift and over words only. The Cheap arrow through a floor line takes the verdict slot (it wins over cheap and pricey), the detail line says "An NPC pays 20 · 2 more" in Ink at 600, and the row lifts to Raised like at-target; the overlay puts the same arrow on a Raised disc. Cheap's job widened to cover it rather than adding a colour. Checked offscreen on sample data at 440 and 320 px in both themes: rows keep their height; at 320 the line is cut with an ellipsis, the whole text in the tooltip.
- 2026-11-08, motion (the user wants animation, starting with the place warning; the rest is docs/motion-plan.md): the band cross-fades with the place lines in one grid cell, fades in 160ms with a 4px drop and a one-time wash flare (30% to 14% over 700ms), and leaves in 120ms. Rejected: shaking the glyph, pulsing while shown, View Transitions. Checked offscreen (a harness page on the real stylesheets, slowed playback): the shop's top holds at the same pixel through every frame at 440 and 320 px, in both themes and with reduced motion. Same day, the user: "I don't see the animations", and asked for it to play again when a shop opens "so I keep getting notified". The 30%-to-14% wash flare became a two-pulse flash layer (34% Warning, 1.2s, opacity only) that replays per shop visit saved, keyed by the visit id.
- 2026-11-08, target on watched rows (the user: "I want to see my watchlist target price in the scanner view"): a watched row above its target says "Target 4,500" in Muted on the detail line ("each" for a stack, also added to "At your target"), placed after the notes that need you so a cut line keeps them. Picked over a figure in the price column (it would crowd the stack's "100 × 420" under the price) and over the bell's tooltip only (hidden from a glance). Checked offscreen on sample rows at 440 and 320 px in both themes: rows hold at 69px, the plain target line fits at 320, and an unsure watched row is cut after its doubt, with the whole line in the tooltip.
- 2026-11-28, selling (the user: a selling mode when they set up their own shop, showing the hovered item with prices and the list to sell): the user was away, so built from this brief without a choice round. The view replaces the shop block: a fixed-height focus block (Panel, the one 8px panel in the strip, since it is the answer) over the My shop list as shorter ledger lines, the hovered line in Accent Tint. Checked on sample data in a harness page at 520 and 440 px in both themes, in six states (listed, not listed, no price, low data, nothing hovered, empty list): the block holds its height in all of them and the list never moves. Not yet seen on real data or a live scan.
- Next: a visual pass on the header, counts, notes and empty states (the waiting screens are still mostly blank).
