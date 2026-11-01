# Plan: record the map a shop is in

Written 2026-11-01. Not built yet.

## The idea

Each shop visit remembers the map it was in, read from the minimap, so you can go back to the
seller. "Calbiin, Free Market <7>" is something you can walk to; "Calbiin" alone isn't.

## What the game shows

From a screenshot, 2026-11-01: the minimap's title bar ("MINI MAP" with −, + and WORLD
buttons), a map icon, two lines of white bold text with a dark outline (the street,
"Hidden Street", then the map, "Over the Wall"), and below that the map picture with dots:
yellow for portals, red for other players, blue-ringed for you.

The minimap can be **hidden** and comes in **different sizes** (the − and + buttons).

## The map list

maplestory.io has every Classic map: `https://maplestory.io/api/MCW/1/map`, 347 maps with
`name`, `streetName` and `id`, e.g. `{ name: 'Over the Wall', streetName: 'Hidden Street',
id: 10004042 }`. The Free Market rooms are `Free Market <1>` to `Free Market <N>` (ids
80002001 and up), with `Free Market Entrance` at 80002000. Import it once into a `maps`
table, like `items`.

## Reading the name

1. **Find the minimap.** Its title bar looks the same at every size, so it's the anchor
   (template matching, like the shop's buttons). The name sits at a fixed offset from it.
   Check this with fixtures of each size; a size that hides the name gives no map.
2. **OCR both lines** with white-text isolation (`isolateWhiteText` in `electron/ocr.ts`,
   already used for the seller name). A long name may wrap onto a third line: check one.
3. **Match against the map list,** street and name together, the way OCR'd item names are
   matched (exact, then a small edit distance). Never a guess between two maps.
4. **Free Market rooms need care.** "Free Market <12>" and "Free Market <2>" differ by one
   character, and `<` `>` are easy to misread. Read the number separately and require it
   to be certain; otherwise store "Free Market, room unknown".

## When the minimap isn't visible

The map is read whenever the minimap is on screen and remembered as the **current map**.
A shop visit takes the current map when it starts.

The risk is a stale map: you hide the minimap, walk to another map and open a shop. A map
change goes through a short **fade to black**, which is cheap to spot (the whole frame dark).
On a fade, forget the current map. A visit that starts with no current map stores "map
unknown", and the scan panel says "Show the minimap to record where shops are".

## The channel

The seller is in a channel as well as a map, and the game doesn't show the channel anywhere
on screen (checked 2026-11-01). So you enter it yourself: a channel field in the scan panel,
remembered between scans. A channel change also fades to black, which could prompt "Still
channel 3?". A visit stores the channel the field held when the visit started.

Not planned: your own dot's position on the minimap as the shop's spot. You don't always
stand on the shop when you open it, so the position would mislead.

## Storage

On `shop_visits`: `map_id` (null when unknown), `map_name_raw` (what OCR read, for fixing),
and `channel` (null when you haven't entered one). Visits are one per seller now. If the same seller shows
up in a different map, that's a new visit: the shop moved.

## Steps

1. Fixtures: the minimap at each size, hidden, a Free Market room with a one- and a
   two-digit number, a long map name.
2. Import the map list into `maps`.
3. Minimap detection and name reading in the scan loop, with tests on the fixtures.
4. Current map, the fade check, and `map_id` on visits.
5. The channel field in the scan panel, and `channel` on visits.
6. Show the map and channel wherever a seller is shown: the scan panel, listing
   provenance, the Watchlist ([watchlist-plan.md](watchlist-plan.md)).
