---
version: 1
slug: "src-app-tsx"
primary_target: "src/App.tsx"
related_targets: ["src/LookupView.tsx","src/App.css"]
---

# Main window (Lookup, item detail, Sessions, Scanner dev tab)

Mode: Operate. Used beside the windowed game, mostly evenings in a dim room. Job: "what does this item go for?" in a few seconds, with the evidence beside every number. MapleStory-flavoured but subtle; must not read as a fan-made game skin. Less serious than a trading terminal. Sample data only until real scans exist.

## Direction contract

THESIS: Meso Drops. Every price carries a meso drop sized by what it is worth (copper coin, gold coin, pile, bag), the way mesos drop in the game. Refuses the category default of a neutral charcoal table with one blue accent.

OWN-WORLD: warm cocoa ground (#1b1512), raised panels (#2a201a), hairlines (#3b2e25), cream ink (#f7eedf), muted latte (#bfae9c). Meso gold (#f2b544) is for price text and the primary Scan action only; its chart step is #b8862a. Colour variation comes from the world's materials, each with one job: the drop tiers (copper coin under 1k, gold coin under 100k, green bills under 10m, burlap sack above), jade (#5fb8a6) for selection and focus, violet (#9a7be0) for sold (validated against gold on the card surface). System UI sans, tabular figures for every price. Soft 10–18px radii, no glows.

STORY: The player glances over from the game, types or picks an item, sees the lowest price with its drop glyph, how many listings and shops back it, and the week's price line; low data says "Low data" plainly, with the counts it rests on.

FIRST VIEWPORT: top bar (name, Lookup / Sessions / Scanner tabs, gold ▶ Scan right; it reads "Open scanner" until the scan panel can start a scan itself, because a control must name what it does). Left column: wide search, "Recent" rows of name, drop glyph, gold price, listings, age; selected row raised. Right card: item name, evidence line, big glyph + lowest price, gold area chart with sold coins. Data bar at the foot.

FORM: My top-ranked grounded candidate (Impeccable's pick, position 1 of 7), chosen by the user in round 3 (steers: warmer, less serious, keep the chart). seed:a7f404c7311ddfd6

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
