# Plan: record the map a shop is in

Written 2026-11-01, built 2026-11-03. Works in play: a real scan saved a shop's map and
channel, and changing channel from the list was picked up without opening it again (confirmed
2026-11-03). A few cases are still open: see "Still to check".

## The idea

Each shop visit remembers the map it was in, read from the minimap, so you can go back to the
seller. "Calbiin, Free Market <7>" is something you can walk to; "Calbiin" alone isn't.

## What the game shows

From a screenshot, 2026-11-01: the minimap's title bar ("MINI MAP" with −, + and WORLD
buttons), a map icon, two lines of white bold text with a dark outline (the street,
"Hidden Street", then the map, "Over the Wall"), and below that the map picture with dots:
yellow for portals, red for other players, blue-ringed for you.

The minimap can be **hidden** and comes in **three sizes** (the − and + buttons), seen in kept
frames 2026-11-28:

- **Full:** the title bar ("MINI MAP" and the buttons), the street and map on a panel, then the
  map picture. What this plan was first built for.
- **Small:** the title bar and the map picture, **no name**. The map can't be read: the panels
  warn "Press + on the minimap: this size hides the map" while the map isn't known. A map read
  before stays known until a fade.
- **Bar (minimized):** only a bar, "Hidden Street : Free Market <18>" in black on grey, with −
  (greyed out), + and WORLD at its right end. Found by those buttons
  (`src/assets/minimap-bar.png`), only when the title label isn't on screen, since the other
  sizes have buttons much like them. The bar grows to fit the name, so its left end is found by
  walking its flat grey. Read with OCR at twice the size (four times read "<18>" as "<18="),
  split at the colon, and matched like the full name.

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
2. **OCR both lines** with white-text isolation (`isolateWhiteText` in `electron/reading/ocr.ts`,
   already used for the seller name). The panel grows to fit the name, so its right edge is
   found by walking along its flat colour. A long name may wrap onto a third line: check one.
3. **Match against the map list,** street and name together, the way OCR'd item names are
   matched (exact, then a small edit distance). Never a guess between two maps.
4. **Numbered maps need care.** "Free Market <12>" and "Free Market <2>" differ by one
   character, so a fuzzy match must keep the name's numbers exactly. The name is also read
   twice, from two cuts of the same pixels. If the reads disagree on a numbered map the number
   is left out: "Free Market <?>".

## When the minimap isn't visible

The map is read whenever the minimap is on screen and remembered as the **current map**.
A shop visit takes the current map when it starts.

The risk is a stale map: you hide the minimap, walk to another map and open a shop. A map
change goes through a short **fade to black**, which is cheap to spot (the whole frame dark).
On a fade, forget the current map. A visit that starts with no current map stores "map
unknown", and the scan panel warns "Shops are saved without a map" until the minimap is back.

## The channel

The seller is in a channel as well as a map. The game doesn't show the channel on the main
screen (checked 2026-11-01), but the channel list does: you open it, and the tracker reads
which channel is marked as yours. No typing (decided 2026-11-03, replacing a channel field in
the scan panel).

The list is 8 × 5 flat cells, so a cell's place is its channel and nothing is read as text.
Your channel is the dark cell with an arrow. Right after opening there's none: your channel is
then the one selected, the only blue cell, until you select another. The list is found by its
rows of grey cells, wherever it was dragged, which is far cheaper than a template search.

What it read is remembered as the **current channel**, and a visit takes the current channel
when it starts, like the map. With no current channel a visit is saved right away and waits for
one: the scan panel says "Shops wait for their channel" until the list has been opened.

A map change and a channel change both fade to black, and you walk between rooms all the time,
so a fade alone mustn't forget the channel. Compare the map on each side of the fade instead:
a different map means you walked, so the channel stays. The same map means you changed channel,
and you're now on the one last selected in the list before it closed (the blue cell). A pick
counts for 10 seconds after the list was last seen, so a cancelled one can't leak into a later
fade. A pick of the channel you were on means the real pick went by unseen. In that case, with
no pick, or with no minimap to compare, the channel is forgotten: asking again is better than a
wrong channel.

### Shops that wait

Once a channel is read, the visits of the same stretch get it too (2026-12-29). A stretch starts at
the last moment you may have changed channel, and also when the panel opens or loses the game.
Walking to another map doesn't end it. A shop waits at most 15 minutes after you last saw it,
because a channel change nobody saw gets likelier with time; after that it stays "channel unknown".
In the scans until then, half of the shops followed by a known channel waited under 3.5 minutes, and
9 in 10 under 11.

The panel writes what it sees to `place_log`, which is only ever added to: a start, another map, a
channel, or "you may have changed channel here". The stretch is worked out from that log. Keeping it
in memory would have done for this alone, but what isn't written down can't be used later. The log
stays on this device.

Not planned: your own dot's position on the minimap as the shop's spot. You don't always
stand on the shop when you open it, so the position would mislead.

## Storage

On `shop_visits`: `map_id` (null when unknown), `map_name_raw` (what OCR read, for fixing),
and `channel` (null when unknown). Visits are one per seller now. If the same seller shows
up in a different map, that's a new visit: the shop moved.

What wasn't known when a visit started is filled in when the same shop is saved again, and the
channel also from the place log (see "Shops that wait").

## Still to check

The fixtures in `test/fixtures/location` can't show these, so they need a real scan:

1. **The other minimap sizes:** checked on kept frames 2026-11-28 (one bar, one small), not yet
   in a real scan, and the bar only with "Free Market <18>".
2. **Other room numbers.** Only <3> and <10> were read. If digits get mixed up, the two reads
   may not catch it when both misread the same way.
3. **A cell under the cursor** in the channel list: hovering may change its colour.
4. **A long map name,** in case it wraps.
