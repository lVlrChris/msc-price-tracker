# Plan: motion in the scan panel and main window

Written 2026-11-08. Steps 1 (the place warning), 2 (the drawer closing), 4 (the watch bell) and
5 (saved rows) are built and checked offscreen, not yet seen in the app; step 3 was dropped. The lessons behind it are M1 to M5 in
[learning/plan.md](learning/plan.md#frontend-motion).

## The idea

Motion here has three jobs: catch your eye when the panel needs you, show that something changed,
and let things leave as smoothly as they arrive. Nothing loops except the live dot. The scan panel
sits beside the game for hours, and movement at the edge of your vision pulls your eye over, so
the panel only moves when it means it.

## Rules every step follows

- **Animate how a thing looks, not where the rest sits.** `transform`, `opacity` and colour only.
  No `height`, `margin` or `top`: that is the bouncing the layout work removed (see the stability
  decision in `.impeccable/surfaces/src-scanpanel-tsx.md`).
- **Timing:** feedback 100–150ms, a state change 150–300ms, a one-off attention cue up to about
  700ms. Leaving is faster than arriving.
- **Easing:** the app's one curve, `cubic-bezier(0.16, 1, 0.3, 1)` (fast start, gentle settle),
  for arrivals; `ease-in` for exits. No bounce or elastic curves.
- **Once, not forever.** Attention cues play one time per appearance.
- **Reduced motion** (`prefers-reduced-motion: reduce`, the Windows "animation effects" setting):
  no movement; fades and colour changes that carry meaning stay, shorter.
- **No new dependency.** CSS transitions, keyframes and `@starting-style` cover all of this, since
  Electron is Chromium.
- DESIGN.md records each step's motion once it ships.

## Steps

### 1. The place warning (built 2026-11-08)

Built as below, with three changes:

- The band keeps the last text it showed while it fades out (`ScanWhere` holds it in state), and
  `@starting-style` gives its very first appearance a "before" to fade in from.
- The wash flare was too faint to notice ("I don't see the animations"). It is now a flash layer
  over the band (34% Warning, a full Warning edge) that pulses twice in 1.2s, opacity only.
- It replays each time a shop visit is saved while the band shows, so you're told again with
  every shop that loses its place. The layer is keyed by the visit id, and a new key makes React
  replace it, which replays its keyframe animation (the M1 exercise). The Web Animations API
  (M5) could replay it from an effect instead, but that is more code for the same result.

`src/scan/ScanPanel.tsx` (`PlaceWarning`, the `.scan-where` block), `src/App.css`.

- **Arrives:** fades in over 160ms and drops 4px into place. Its Warning wash starts strong and
  settles to its usual 14% over about 700ms, once.
- **Leaves:** when the channel is read, it fades out over 120ms and the place line fades in.
- **How:** both the band and the place-and-counts lines stay mounted in the same grid cell
  (`grid-area: 1 / 1`), and a class says which one shows. The hidden one is `visibility: hidden`
  after its fade, so it can't be read out or hovered. The block is a fixed 3.6rem, so nothing
  below moves. The existing 3-second hold after a fade keeps it from flashing while you walk.
- **Reduced motion:** no drop; the fade and the wash settling stay, shorter.
- **Rejected:** shaking the icon (too playful for Market Graphite), pulsing while it shows (noise
  you learn to ignore), the View Transitions API (too much for one block).

### 2. The listing drawer closing (built 2026-11-08)

`src/prices/ItemCard.tsx` (`ListingDrawer`), `src/App.css` (`.listing-drawer`).

It used to slide in over 180ms and vanish on close, because React removed it at once. Now it
slides out over 120ms ease-in.

- **How:** a leaving phase. `ItemCard` keeps the closed listing in a `leaving` state, so the same
  drawer (same key, what it loaded intact) renders on with a `leaving` class and `inert`. Its
  `onAnimationEnd` takes it off the page, but only for the drawer's own animation, since
  animationend bubbles up from anything animating inside it. Opening a listing clears
  `leaving`, so two drawers never stack.
- **Rejected:** keeping it mounted and switching a class, as the warning does. A hidden drawer
  would hold a stale listing, have to be kept from focus and clicks, and keep its data loaded for
  nothing. Motion's `AnimatePresence` does the leaving phase for you, but it's a dependency for one
  drawer.
- **Reduced motion:** a 120ms fade in and out. The close must always animate, or animationend
  never comes and the drawer stays. It also needs its own keyframes name: a reversed
  `drawer-fade` jumped to its end with no animationend, because an animation only restarts when
  its name changes.
- **Checked** on a copy of the state and the drawer element on the real stylesheet, in Chromium:
  close button, Escape, and opening another or the same listing mid-close, both with and without
  reduced motion. The real card couldn't load then (another session's unfinished line in
  `ItemCard.tsx`), so it isn't seen in the app yet.
- **Known:** reopening the same listing mid-close restarts the slide-in from the start, a
  keyframe animation's limit (M1). At 120ms nobody sees it.

### 3. Problem notes at the scan panel's foot (dropped 2026-11-08)

"Paused", "Waiting for the game", "No shop found for 2 minutes" would have faded in and out, a
quieter version of step 1. The user didn't want it: they keep popping in and out.

### 4. A watched item at its target (built 2026-11-08)

`src/scan/ScanPanel.tsx` (`ringBells`, `WatchBell`), `src/App.css` (`.row-bell.ring`).

The one moment the panel truly needs you, so the bell swings with the alert sound: from the top
of its handle, 22°, −16°, 10°, −4° and still, over 650ms, once.

- **When:** only when the scan announces a listing at its target (the `watch` event, once per
  listing per visit), the moment the sound plays. Not whenever a row shows at its target: rows are
  keyed by slot, and scrolling moves a listing from slot to slot, so a class-triggered swing would
  ring on every scroll step.
- **How:** `ringBells` puts the announced slots and a count in state; the bells in those slots get
  a `ring` class and are keyed by the count, so a second swing in the same slot plays again (the
  M1 key trick). A timer clears it after 1s, so a row scrolling into the slot later doesn't
  swing. Only a bell at its target swings.
- **Reduced motion:** no swing; the bell fades up from 0.2 over 600ms once.
- **Checked** on a copy of the ring state and the bell, with the real bell icon and stylesheet,
  by pausing the animation and seeking it: the swing's angles over time, nothing after it,
  nothing on a scroll, a fresh swing for a second ring in a slot, and none for a watched bell that
  isn't at its target. 16° at first read too faintly at 14px, so it swings 22°. Not yet seen in a
  live scan.

### 5. Rows saved this visit (built 2026-11-08)

`src/scan/ScanPanel.tsx` (`markSaved`, `RowLine`), `src/App.css` (`.row-fresh`),
`electron/scan/shop-snapshots.ts`, `shared/types.d.ts` (`SavedShop.savedSlots`).

A wash of 16% Accent behind a newly saved row that fades out over 700ms, once, so you see the
tracker caught it. Opening a shop washes every row it saves; scrolling washes only the rows new
to the visit.

- **Changed from the plan:** "a keyframe that runs on mount, relying on stable keys" doesn't work
  here. Rows are keyed by slot, so a row mounting isn't a listing being saved: scrolling slides
  saved listings through the same slots. The wash follows the save instead. `SavedShop` now
  says which slots it saved (`savedSlots`, from the rows it wrote), and `markSaved` marks them
  for a second with the same `Pulse` helper as the bell.
- **How:** a layer of its own in the row, keyed by the pulse count, so it plays when it appears
  and the row is never replaced. The row is a stacking context (`position: relative;
  z-index: 0`) and the layer sits at `z-index: -1`: above the row's background, including the
  at-target lift, under its content.
- **Reduced motion:** the same, being opacity only.
- **Checked** on a copy of the state on the real row classes and stylesheet: the fade over time,
  nothing after a second, nothing when listings scroll to other slots, only the newly saved slot
  on the next save, and no row changing height. Stills held at full strength in both themes:
  the wash is under the text and over the at-target lift.

## Not animated, on purpose

Row hover beyond today's 120ms, prices updating, rows sliding in, tab switches, list selection,
and anything else that loops. In a tool used beside something else, instant usually feels best.

## Checking

Each step is checked on the offscreen scan panel with the fake game feed, never real data: the
layout-shift recorder (no shift from any animation), both themes, 440 and 320px, and once with
reduced motion forced on.

### 6. Loading (built 2026-11-28)

`src/ui/Skeleton.tsx`, the Loading block in `src/App.css`; recorded under Loading in DESIGN.md.

The second thing that loops, after the live dot, and only while you wait. Placeholders fade in
after 300ms (a CSS `animation-delay` with `backwards` fill, so a quick load shows nothing) and
breathe in opacity, each row 120ms after the one above. The game panel's busy bar is a stroke
moving by `transform`. In the game panel the 300ms lives in the scan loop instead: the old shop
must stay up until the placeholder is due, and a CSS delay would show a blank in between.

- **Reduced motion:** nothing travels; shapes and bar breathe together, slower and shallower.
- **Rejected:** a shimmer (a bright sweep is a glow, and moving a gradient repaints every frame),
  percentage bars (none of these waits knows how far along it is).
