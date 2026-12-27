# Plan: training mode

Written and built 2026-11-28. Not yet tried on a real training run.

## The idea

While you train, the game panel tracks your EXP, the map you're in and how long you've been
there, and shows EXP an hour now, with a graph of it over time. Each map is a session of its
own (decided 2026-11-28: "use the map I'm in as the session"), so maps can be compared, also
with your earlier sessions in the same map.

## Where it shows

In the game panel, the window the scan uses (decided 2026-11-28: training replaces the scanning
window rather than getting one of its own). The panel picks what it shows from the map you're in,
with no buttons (decided 2026-11-28, replacing a Scan / Train toggle built first): the shop scan
in the Free Market, training anywhere else (`src/game/GamePanel.tsx`). Whichever view is up reads the
minimap and reports each map; a map of the other kind swaps the view. A map it can't read changes
nothing, and until one is read the panel shows the view it had last.

A shop open outside the market brings the scan up too (decided 2026-11-28: players open shops in
training maps as well). Whether a shop is open, whose and where is the shop watcher's job
(`src/scan/shop-watcher.ts`), with the scan's calibration: where the last one opened on every look, the
whole frame every 3 seconds while training shows and every second while the scan does. The panel
is told after every look for one, and 2 seconds after it closes goes back to training. Your own
shop counts too, and shows the selling view.

Each view reads the map again every 10 seconds and reports it, even when nothing changed, so a
failed read or a missed change catches up by itself (seen 2026-11-28: a switch back that wasn't
noticed). After a fade with no map read since, training warns "Can't see which map you're in".

What the panel knows about the game lives in one place for as long as it's open (`src/game/game.ts`,
decided 2026-11-28: "it shouldn't unload things"): one capture of the game window, one place
watcher (the map and channel), one shop watcher, one screen watcher, training, and the scan's
session with its counts. A view is only a way of looking at it, so swapping keeps the channel, and
the scan carries on in the same session. The screen watcher (`src/game/screen-watcher.ts`, built
2026-11-29, see [game-panel-architecture.html](game-panel-architecture.html)) is the only thing
that grabs frames: as fast as the game draws while the scan shows, once a second otherwise.
Training looks at nothing itself: it's told the EXP line once a second, each fade and the map,
also while a shop shows. One shared capture matters beyond tidiness: every capture opened costs
explorer a little it never gives back (electron/game/capture-helper.ts).

The main window has one button for it, **Game panel**. Switching to the game opens it too, as it
did the scan.

## Reading the EXP

The status bar shows "EXP. 1,638 [2.24%]": the EXP into the current level and the percentage.
It's one small fixed font (7 px tall, 1 px strokes, no outline), so each glyph is matched
exactly, like the stack counts in `electron/reading/digits.ts`, not read with OCR
(`src/training/exp-reading.ts`). The bar is found by its "EXP." label (`src/assets/exp-label.png`),
searched in the whole frame every 5 seconds until found, then only around where it was.

Measured on every kept frame (2026-11-28): the bar behind the text is at most 89 bright, the
dimmest glyph (the green brackets, on stream frames) 110, most over 160; the cut is at 105.
The fixtures in `test/fixtures/training` cover all ten digits on both exact and stream frames.

The level number isn't read: it's a second font (white on orange) and the kept frames only show
2, 3 and 8. Nothing needs it.

## Reading the loot messages

Added 2026-12-15, to find out whether the messages at the bottom right ("You received EXP (+6)",
"Mushroom Spore x1 earned. (Etc)") can be read well enough to use. `npm run check:messages` reads
them while you play, and checks itself: the EXP in them should add up to what the EXP bar rose by.

They're Arial, 12 px, drawn by Windows without smoothing, on a black shadow and mixed with the game
behind as they fade. Your own EXP, mesos and items are white; EXP from a party member's kill and
"Bonus EXP for PARTY (+4)" are yellow. Names wider than about 97 px are cut off ("Arrows for
Cros..."). At most six lines show. `scripts/make-message-font.ps1` draws the same pixels, and
`src/training/message-reading.ts` scores whole sentences against them: fixed words, a number, and a
name from the item list. Not OCR, which has to guess at shapes we know exactly, and not letter by
letter, which got about half the lines wrong over bright scenery.

`message-log.ts` works out which lines are new since the last look. In a party the same two lines
come again and again, so the text can't tell. All lines fade by the same amount at once, though, so
the stack has moved by however many rows makes that true.

How well it does (2026-12-16, real play in a party), the EXP in the messages against what the bar
rose by:

| Run                      | EXP read | Bursts of kills that add up exactly |
| ------------------------ | -------- | ----------------------------------- |
| 10 min, before the fixes | 78%      | not measured                        |
| 8 min, after them        | 98.4%    | 113 of 125                          |
| 4 min                    | 100%     | 25 of 25                            |

What the first run missed: yellow text, the party bonus, cut-off names, and guesses at lines almost
faded. What's left is mostly several kills at once, with the same lines stacked up.

In the app since 2026-12-16, for mesos and items only: EXP still comes from the bar, which is exact.

- The screen watcher looks at the messages' corner every 200 ms, beside its other looks, and not
  while a shop is open: you pick nothing up then, and the scan needs the time.
- What's on screen at the first look isn't counted: after a reload it was counted already.
- A line the reader isn't sure of isn't counted: a wrong digit can make 60 mesos into millions.
- While you're away from the session's map, loot counts only for the map you're in, unlike EXP: in
  town it's what you buy and sell. Come back in time and it's forgotten.
- "Has been lost" isn't taken off: dropping an item doesn't undo having found it.

Still to see: equipment's sentence and tab name, other kinds of bonus EXP, and whether buying and
selling write these messages too. Positions are for 1920x1080; at another size nothing may be read,
and the panel keeps its dashes.

## Reading what you use up

Built 2026-12-20: "keep track of my usage of these consumables". The quick slots show how many you
have left of each potion and food, so each time a number goes down, that many were used, by you or by
your pet.

| How to notice it                      | Why, or why not                                                                             |
| ------------------------------------- | ------------------------------------------------------------------------------------------- |
| **The quick slots' numbers** (picked) | Always on screen while you train, and exact. Only sees what you put in a quick slot         |
| The inventory, before and after       | Sees everything, arrows too, but only when you open it, and loot and use are mixed together |
| HP and MP going up                    | Can't tell which potion, and resting and levelling up raise them too                        |

- **Where** (`src/vision/quick-slot-grid.ts`): next to the "EXP." label. 2 or 3 rows, as set in the
  game; counted from the bottom, since more rows go on top.
- **What's in a slot** (`electron/reading/quick-slots.ts`, in the icon thread): the numbers are the
  inventory's font. The icon is compared without the part under the key's name and the number. On 95
  kept frames and a training run the right icon scored 5.2 at most, the next best one 20.7 at least.
- **When it's read** (`src/training/quick-slot-reader.ts`): looked at every 200 ms, like the messages,
  and only a slot that changed and then stayed the same for two looks is read.
- **What counts as used** (`src/training/used-items.ts`): a drop of 3 at once at most, plus 2 for each
  second since the last look. More is a sale, or the cursor hiding a digit. After 5 seconds without
  seeing an item (a shop was open) it starts afresh.
- While you're away from the session's map it counts for the map you're in, as loot does.

Checked by replaying 5 minutes of real play: 8 Meat and 4 Lemons used, all 12 found, nothing else.

What it can't see: an item that isn't in a quick slot (arrows, say), and one that isn't on the item
list, like an event's food. The panel's log says so for the second. Dropping or selling up to 3 at a
time counts as used.

**Where it shows** (2026-12-22, picked from five mockups): one fixed line above the loot, with the
icons, the counts and what it all cost, and a net gain in the loot total's place: mesos and loot,
less what you used. A list under the loot was out of sight in any longer session. Net gain an hour
with the whole sum beside it would have cost the mesos graph.

**What it cost** (`usedPrice` in `src/training/loot-worth.ts`): the app doesn't know what you paid, so
it's the shop price when more than one seller backs it, else what an NPC pays. Loot's rule
wouldn't do: one seller's 12,999 for a Lemon would make 3 of them cost 38,997.

## Working out EXP gained

- **Within a level:** the difference between readings.
- **What a level needs:** EXP / percentage, give or take the percentage's last digit. Every
  reading at the level narrows it: 19,248 at 56.08% and 25,583 at 74.54% both say 34,321.
  So no EXP table is needed.
- **Level-up:** the percentage drops by 40 points or more. EXP gained is what was left of the
  old level plus the new reading. Only a kill worth more than 40% of a level could pass for a
  death, which happens at the lowest levels only.
- **Death:** a smaller drop. Counted as a death and the EXP lost, never as negative EXP.
- A reading where EXP and percentage move opposite ways is a misreading and is skipped.

## The rate

EXP an hour over the last 5 minutes ("now"). Nothing in the first minute. The graph has a point every
30 seconds, each the 5 minutes before it, and shows the last 2 hours at most (decided 2026-12-16).
Mesos have the same rate and graph. Time to the next level uses the rate now. The rate is compared
with your average in the map: all your earlier sessions there of 5 minutes or longer, together.

## The last hour

What the level bar gained in the last hour (`src/training/last-hour.ts`, decided 2026-12-16), across
map changes, so it's kept beside the sessions rather than in one. An hour on the clock: a break
makes it show less. It remembers where the bar was every 10 seconds. A level-up starts the bar
again, so for an hour after one the panel says when it was instead. After a reload it's worked out
again from the saved readings, also those of the maps before.

## What loot is worth

`src/training/loot-worth.ts`, built 2026-12-16. Each item's price is the one the Prices view leads with
(`headline`), so the two never disagree, or what an NPC pays when that's more. The main process sends
the figures (`training:loot-figures`) and the panel picks, so the rule is tested without a database.
An item's price is asked for once, when it first drops.

A lone listing decides a lot here, since it's multiplied by how many you found. On the user's own loot
one arrow listed at 227,273 made 109 of them worth 24.8 million. So a price that rests on one listing,
or an old one, doesn't count when it's over 1,000 times what an NPC pays, and nor does a thinly backed
one for arrows, which an NPC pays nothing for. Scrolls are left alone: the game gives every one an NPC
price of 1. With this, the same loot came to 18,856.

A name cut off in the messages ("Orange Mushro...") can fit several items. The message also names
the inventory tab it went to, and an item's id says its tab, so that settles most that drop: only
the cap goes to Etc. A quest item (id 403xxxx) gives way to one that isn't: "Glowing Mushr..." is
Glowing Mushroom Spore, not the quest's Glowing Mushroom. What still fits several keeps its cut-off
name and has no price.

A space before the dots is dropped: "Sap of Ancient Tree" shows as "Sap of Ancient...". A cut-off name
with nothing in the message's tab isn't matched: it's an item the list doesn't have, like the event
item "Delicious Snow...".

## Map sessions

The map comes from the minimap (`src/vision/place-watcher.ts`, as in the scan), at any of its three
sizes (see [map-plan.md](map-plan.md)). A fade to black starts a possible map change; the next
map read decides it. The same map (a channel change) keeps the session. A session that started
before the minimap was read takes the first map read.

A different map doesn't end the session at once (decided 2026-11-28: "a grace period"). For
**5 minutes** you're only away: a trip to buy potions or to sell in the market. Come back in time
and the session goes on as if you'd stayed, with what you gained on the way. Stay away and the
session ends where you left, and the map you're in becomes the session from when you got there.
The panel says so in the place block: "In Henesys · back within 3:50 to keep this session".
Leaving a map where you gained nothing (town) has no grace: the next map is the session at once.

While you're away the session isn't saved: its last save, from just before you left, is where it
ends if you don't come back. Stopping while you're away ends the trip at once: the session is saved
up to where you left, and the map you're in as one of its own if it gained EXP.

Sessions that gained nothing (walking through town) aren't saved or listed. A session with no
map is saved without one, and the panel warns "Sessions are saved without a map" with the place
warning band, as the scan does.

## Storage

`training_sessions`: map (id and the name read), start, end, EXP gained, levels, deaths, EXP
lost. `exp_readings`: every reading that changed something, so the numbers can be worked out
again later. `training_sessions.mesos_gained` and `training_loot`, a row per item: what the messages
said you picked up (null mesos: none were read). `exp_readings.mesos` is the mesos picked up by each
reading, so the mesos graph survives a reload too: a column there rather than a table of its own,
since a reading comes with nearly every kill anyway. `training_used`: a row per item used up;
`training_sessions.used_read` tells a session that used nothing from one where the quick slots weren't
read, as all before 2026-12-20. A session is created once it gains EXP and saved every 10 seconds and when it
ends; `ended_at` is always the last save, so a crash leaves a closed session.

A reload carries the session on (built 2026-11-30, after reloads split stays in two): when the
panel starts, the session saved last is rebuilt from its readings if it ended less than 5 minutes
ago, the away grace, and saving goes on into the same row. Its end counts as a fade, so the first
map read decides: the same map carries on, with what was gained in between; another map is a trip
away from when it ended. Closing the panel with End and opening it within 5 minutes does the same.
After stopping on a trip, the session saved last is the trip's map if it gained EXP, else the one
you left.
"Earlier this run" still starts empty.

When a save fails the panel says so until one works again. A session that ended in the meantime is
kept, and saved before the next one.

## Still to check

On a real training run:

1. The EXP bar at other game resolutions and with the chat box resized.
2. A real level-up and a death, to check the 40-point rule.
3. A channel change keeping the session, and a portal to another map starting one.
4. Whether 5 minutes is the right grace for a potion run or a trip to the market.
5. The panel swapping views on its own: into the market and out again.
6. Throwing stars: a drop counts as one stack, whatever number the message gives.
