---
version: 1
slug: "src-scanpanel-tsx"
primary_target: "src/ScanPanel.tsx"
related_targets: ["src/ScanSetup.tsx"]
---

# Scan panel (its own window) and Scan setup (main window)

Mode: Operate. A narrow always-on-top window beside the windowed game while the user browses shops by hand; glanced at, rarely touched. Setup (pick window, calibrate) happens occasionally in the main window. Extends the established Meso Drops world in DESIGN.md: no new identity, same tokens, the meso drop on every price.

## Direction contract

THESIS: The scan as a quiet companion strip, per docs/wireframes.md "Scan panel A/D": what the tracker sees right now, in shop order, and whether anything needs you. Refuses the developer capture screen (raw frame, buttons, tables) it replaces.

OWN-WORLD: DESIGN.md unchanged: cocoa ground, roasted panels, cream ink, gold only on prices, jade for the live/selection state, violet for sold, apricot (warn) for problems. Row marks are drawn SVG, not glyph characters.

STORY: Press Scan; the panel opens beside the game and starts by itself. While you scroll a shop it lists that shop's rows with their prices and drops, marks rows hidden by a tooltip, and counts what was saved. Problems (no shop, lost window, nothing matched for a while) say what to do. End closes it and the main window shows the scan in Sessions.

FIRST VIEWPORT: Panel ~440 px wide: header with live dot, "Scanning", elapsed time, End. Session counts line. Current shop block (title, seller, new rows this visit). Rows list in shop order (mark, item icon, name, drop + gold price, sold tag). Interval and event log at the foot. Setup in the main window: step 1 window picker, step 2 calibration on the full frame with a live "shop found" test, then Save & start.

FORM: Extension of the established world, structure fixed by the wireframes, so the roll was recorded but not dealt (no concept round). seed:fe11d1c8e18d52af

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
