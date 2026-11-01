# Wireframes

Low-fidelity wireframes from the UI brainstorm on 2026-10-31. They decide **what each screen shows and how the screens connect**, not how anything looks: no colours, type or spacing yet. The product decisions behind them are in [PRODUCT.md](../PRODUCT.md).

Item names, prices, sellers and shop titles below are **made-up sample data** for layout only.

## Layout

The app has two shapes:

- **Main window** (full size): lookup, item detail, session summary. Used when not scanning.
- **Scan panel** (~320px wide, as tall as the game window): used for setup _and_ scanning. It sits beside MapleStory, which runs windowed.

Clicking **▶ Scan** in the main window turns it into the scan panel. **End** turns it back into the main window and opens the session summary.

```
┌────────────────────────────────────┐┌──────────────────┐
│                                    ││  SCAN PANEL      │
│        MapleStory (windowed)       ││  ~320px wide,    │
│                                    ││  as tall as the  │
│   ┌──────────────┐                 ││  game window     │
│   │ player shop  │ ← overlay marks ││                  │
│   │ ✓ ✓ ⚠ ░      │   rows in place ││                  │
│   └──────────────┘                 ││                  │
└────────────────────────────────────┘└──────────────────┘
```

A **transparent overlay** covers the game window. While scanning, it marks each row in place: ✓ read, ⚠ unsure, ░ not read (covered). During calibration, it takes the user's drags (see Setup step 2).

Row markers used everywhere:

| Mark | Meaning                                                                   |
| ---- | ------------------------------------------------------------------------- |
| ✓    | Read with good confidence                                                 |
| ⚠    | Needs fixing: low confidence, unparsed price, or unmatched truncated name |
| ░    | Covered by a tooltip or the cursor, not read this time                    |
| ✎    | Value corrected by hand                                                   |
| SOLD | Greyed-out row: the item sold at this price                               |

---

## Scan panel

### Setup step 1: pick the game window

Skipped when the last used window is still open.

```
┌──────────────────────────────────┐
│ Start scan            1 of 2   ✕ │
├──────────────────────────────────┤
│ Which window is MapleStory?      │
│ ┌──────────────────────────────┐ │
│ │ [thumb]  MapleStory        ● │ │
│ ├──────────────────────────────┤ │
│ │ [thumb]  Discord             │ │
│ │ [thumb]  Chrome              │ │
│ └──────────────────────────────┘ │
│ [↻ Refresh]             [Next →] │
└──────────────────────────────────┘
```

### Setup step 2: teach it the shop window

First run only, or after **Recalibrate**. The panel gives instructions; the user drags the boxes **on the game window**, through the overlay. A frame shrunk to panel width would be too small to draw on accurately.

```
Panel                                 Game window (overlay active)
┌──────────────────────────────────┐  ┌──────────────────────────┐
│ Start scan            2 of 2   ✕ │  │   ┌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌┐     │
├──────────────────────────────────┤  │   ╎┌──────┐        ╎     │
│ Teach it the shop window         │  │   ╎│anchor│ shop   ╎     │
│                                  │  │   ╎└──────┘        ╎     │
│ ✓ 1  Open any player shop        │  │   ╎   ...rows...   ╎     │
│ ✓ 2  Drag a box around the whole │  │   └╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌┘     │
│      shop, on the game           │  │                          │
│ ◻ 3  Drag a small box around     │  └──────────────────────────┘
│      something that never        │
│      changes (the title bar)     │
│                                  │
│ Test: ✓ Shop found (match 0.97)  │
│                                  │
│ [Redo]          [Save & start ▶] │
└──────────────────────────────────┘
```

The **Test** line shows that detection works _before_ the user starts scrolling.

### A. Scanning

Lists the current shop visit only, in **shop order**.

```
┌──────────────────────────────────┐
│ ● Scanning        34:12  [■ End] │
│ 18 shops · 212 rows · 3 to fix   │
├──────────────────────────────────┤
│ cheap stars                      │
│ by Calbin        14 rows · 9 new │
├──────────────────────────────────┤
│ ✓ Steely Throwing-Knives         │
│   1,200,000                  94  │
│ ✓ Ilbi Throwing-Stars            │
│   18,000,000 · 1/ea          91  │
│ ⚠ Dark Scroll for Cl...          │
│   ?,450,00                   41  │
│ ░ Row 4 hidden by tooltip.       │
│   Move the mouse away.           │
│ ✓ Elixir (SOLD)                  │
│   200 for 1,000,000 · 5k/ea  97  │
│              ...                 │
├──────────────────────────────────┤
│ ⚠ To fix (3)                   ▸ │
├──────────────────────────────────┤
│ 14:05 Window lost → found again  │
│ 14:02 New shop: cheap stars      │
└──────────────────────────────────┘
```

Per-unit price (`5k/ea`) appears only for stackable items.

### B. Fix a reading

Opened by clicking a ⚠ row, live in the panel or later from the **To fix** list. The row crop is stored only for flagged rows.

```
┌──────────────────────────────────┐
│ ← Fix reading                    │
├──────────────────────────────────┤
│ ┌──────────────────────────────┐ │
│ │ [crop of the row from game]  │ │
│ └──────────────────────────────┘ │
│ OCR read:  "1 for ?,450,00"   41 │
│                                  │
│ Price  [ 1,450,000        ]      │
│ Bundle [ 1 ]                     │
│ Name   [ Dark Scroll for Cl... ] │
│        ⓘ Truncated, pick item ▾ │
│                                  │
│ [Skip]  [Discard row]   [Save ✓] │
└──────────────────────────────────┘
```

### C. Confirm a truncated name

Asked once per truncated name; the answer is remembered. The candidate list will probably come from a MapleStory Classic wiki item list (not designed yet).

```
┌──────────────────────────────────┐
│ Which item is                    │
│ "Dark Scroll for Cl..."?         │
│                                  │
│ ○ Dark Scroll for Claw for ATT…  │
│ ○ Dark Scroll for Cloak for DEX  │
│ ○ Something else: [________]     │
│                                  │
│ ☑ Remember this                  │
│                       [Confirm]  │
└──────────────────────────────────┘
```

### D. Problems

Failures are shown, never silently skipped.

```
┌──────────────────────────────────┐
│ ⏸ Paused: no shop visible        │
│ Open a player shop to continue.  │
├──────────────────────────────────┤
│ ⚠ No shop matched for 2 min.     │
│   Open a shop, or [Recalibrate]  │
├──────────────────────────────────┤
│ ⚠ Can't find the MapleStory      │
│   window. Was it minimised?      │
│   [Pick window again]            │
└──────────────────────────────────┘
```

---

## Main window

### Lookup (home)

The main path: "what does this item go for?" in a few seconds. The bottom bar shows how much data there is before the user searches. ⚠ marks thin data.

```
┌────────────────────────────────────────────────────────────────────┐
│ MapleStory Price Tracker             Lookup   Sessions   [▶ Scan]  │
├────────────────────────────────────────────────────────────────────┤
│                                                                    │
│    🔍 [ Search an item…                                     ]      │
│                                                                    │
│    Recent                                                          │
│    Steely Throwing-Knives   1.2m – 1.5m   42 listings   2h ago     │
│    Elixir                   5k/ea         118 listings  1d ago     │
│    Dark Scroll for Claw…    1.4m          3 listings ⚠  6d ago     │
│                                                                    │
├────────────────────────────────────────────────────────────────────┤
│  Data: 1,204 listings · 96 shops · last scan 2h ago · 7 to fix ▸   │
└────────────────────────────────────────────────────────────────────┘
```

### Item detail

Covers all three jobs: the headline numbers (selling), "Is this a good price?" (buying), and the chart (trends). Low-confidence readings are excluded by default and can be shown.

```
┌────────────────────────────────────────────────────────────────────┐
│ ← Steely Throwing-Knives                                 [▶ Scan]  │
├────────────────────────────────────────────────────────────────────┤
│  LOWEST NOW     MEDIAN · 7d     RANGE · 7d        BASED ON         │
│  1,200,000      1,450,000       1.1m – 2.0m       42 listings      │
│                                                   9 shops · 3 days │
├────────────────────────────────────────────────────────────────────┤
│  Is this a good price?  [ 1,300,000 ]  → cheaper than 70% of       │
│                                          listings this week        │
├────────────────────────────────────────────────────────────────────┤
│  [24h] [7d] [30d]                                                  │
│   2.0m ┤            ┆                                              │
│   1.5m ┤ ━━━━━━━━━━━━━━━━━━━━  ━ median   ┆ min–max   ✕ sold       │
│   1.0m ┤      ✕          ✕                                         │
├────────────────────────────────────────────────────────────────────┤
│  ☐ Low confidence (5)   ☑ Sold   ☑ For sale                        │
│  Price       Seller   Shop           Seen      Conf                │
│  1,200,000   Calbin   cheap stars    2h ago    94                  │
│  1,300,000   jjjj     ALL 1m         1d ago    88   SOLD           │
│  1,450,000✎  Bob      stars 4 u      1d ago    41→fixed            │
└────────────────────────────────────────────────────────────────────┘
```

### Listing provenance

A drawer opened by clicking any listing. Every price traces back to its shop, session and raw OCR reading.

```
                          ┌────────────────────────────────────────┐
                          │ Listing                              ✕ │
                          │ 1,450,000 ✎   (OCR read "1,45O,00O" 41)│
                          │ Shop     stars 4 u · by Bob            │
                          │ Seen     Oct 30, 21:14 · session #11   │
                          │ Visit    12 rows read in this shop     │
                          │ [row crop]                             │
                          │ [Edit]  [Exclude from prices]          │
                          └────────────────────────────────────────┘
```

### Session summary

Shown after **End**, and from the Sessions list.

```
┌────────────────────────────────────────────────────────────────────┐
│ Session #12 · Oct 31 · 34 min                                      │
│ 18 shops · 212 rows (164 new, 48 already seen) · 3 to fix ▸        │
├────────────────────────────────────────────────────────────────────┤
│ Shop            Seller    Rows   Low conf                          │
│ cheap stars     Calbin    14     1                                 │
│ ALL 1m          jjjj      22     0                                 │
│ …                                                                  │
└────────────────────────────────────────────────────────────────────┘
```

---

## Open questions

- **Sold-out rows:** a tag on each listing (as drawn) or their own "SOLD AT · 7d" headline figure. Suggestion: start with tags, and decide once real data shows how common sold rows are.
- **Item name list:** where the names for truncated-name matching come from (probably a MapleStory Classic wiki).
- **Overlay positioning:** the overlay has to map capture-image pixels to screen positions to draw row marks and take calibration drags, so it needs the game window's screen bounds.
