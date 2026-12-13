# Plan: watchlist

Written 2026-11-01. All five steps built.

## The idea

You put items you're looking for on a watchlist. When a scan reads a shop row with a watched
item, the scan panel says so right away, more strongly when the price is at or below what you
want to pay. Later a sound plays too, so you notice without watching the panel.

## What a watched item holds

`watchlist` table: the item (`items.id`), an optional **target price** per unit, an optional
note, and when it was added. Watching by item, not by raw name, means misread and truncated
names still count once they're matched.

- **Truncated names that fit several items** ("Overall Armor DEF Scroll..."): if a watched item
  is among them, it's a "maybe" until a tooltip settles it ([tooltip-plan.md](tooltip-plan.md)).
- **Per unit,** so "100 for 500,000" is compared as 5,000 each, as in
  [price-verdict-plan.md](price-verdict-plan.md).

## Adding and removing

- A watch toggle on Item detail and in the Prices results. Once watched, the card's heading also
  sets the target (added 2026-11-07). Both use one panel: this week's prices as buttons
  (`src/prices/target-presets.ts`), a box to type a price, and Clear.
- From the scan panel: a row you see while scanning can be watched with one click.
- A Watchlist screen: each item with its target, lowest asking price now, where it was last
  seen (seller, shop title, when), sold median, and the Low data mark
  ([low-data-plan.md](low-data-plan.md)).

"Where" is the seller, the shop title and the map from the minimap
([map-plan.md](map-plan.md)). An hour later the seller may be gone: show the age prominently.

## In the scan panel

- A watched row is marked, and the event log says "Watched: Red Bandana, 899 at Calbiin's shop".
- **At or below target:** a stronger mark and a Windows notification, so it's noticed even
  when the panel is covered.
- Once per listing per visit. The duplicate check that already skips rows within a visit
  decides what counts as "already told you".

## Sound

Built 2026-11-03: Kenney's Interface Sounds (CC0, licence in src/assets/sounds), chosen in
Settings with a volume slider (squared, so its steps sound even). Picked from the folder by
`import.meta.glob`, so a sound is added or removed by adding or removing its file.

- A short sound bundled with the app, played by the scan panel.
- Only for at-or-below-target matches by default; a plain "watched item seen" sound would
  go off constantly for common items.
- On/off and volume in Settings.

## Design

DESIGN.md gives each colour one job (gold price, jade selection, violet sold, apricot thin
data), and "watched" isn't one of them. Decided in the design pass (2026-11-01): a **bell**,
with no colour of its own. Off is an outline in Latte, on is filled in Cream Ink. A bell says
what a watch does (you get told), and the scan panel can make it "ring" for below-target finds.
The card has a Watch / Watching button; a watched list line has a small bell after the name.

## Steps

1. The `watchlist` table and main-process functions to add, remove and list (Drizzle).
2. Watch toggle on the item card and a mark on the Prices list lines (done), and the Watchlist
   screen (done: at-or-below-target first, cheapest per unit with seller and shop, the target
   edited inline with players' shorthand like "1.5m").
3. A pure function `watchMatch(row, item, watchlist)` → none, maybe, seen or below target, with
   tests (truncated names, bundles, no target set). Done, in electron/scan/watch-match.ts: it reuses
   the tooltip code's `nameFitsTitle`, so the scan panel gets its answers over IPC. Sold rows
   are none; a whole name without an item is none, not a guess.
4. Scan panel marks, log lines and the notification. Done: the panel asks `watchlist:match` for
   rows it hasn't asked about (or whose item a tooltip settled since), shows a bell after the
   name, lifts at-target rows with "at your target (900)", logs once per listing, visit and
   kind, and raises a silent notification at or below target. The watchlist is read on each
   ask, so watching an item mid-scan counts from the next shop or newly read row.
5. Sound and its settings. Done (src/watchlist/watch-sound.ts, Settings → Watchlist).

## Later, with the inventory

Watched items are what you're _looking for_; the inventory ([inventory-plan.md](inventory-plan.md))
is what you _have_. The sell list is the other direction: things you have, priced, and maybe
"watched to sell", to follow the price of something before you list it.
