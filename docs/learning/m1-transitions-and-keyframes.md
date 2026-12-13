# M1: Transitions and keyframes

Taught 2026-11-08. Needs: nothing. Leads to [M2](plan.md#frontend-motion) (entering and leaving in
React).

## The idea

Motion is a value (a colour, opacity, a position) changing gradually instead of at once. The
browser draws the steps in between; you say **what** changes (the property), **how long**
(the duration) and **how the speed varies** along the way (the easing, such as `ease-out`: fast
first, slowing at the end).

CSS has two tools:

- **A transition** says "when this value changes, glide to the new one." It needs a cause, such
  as a hover, a class React adds, or a state change, and it only knows two points: where it was
  and where it's going.
- **A keyframe animation** (`@keyframes`) says "play this script." It runs when the element
  appears (or gets the animation), needs no change, can loop, have many steps, and go somewhere
  and come back.

A transition reacts to a change; a keyframe animation plays a script.

## In your code

- **Buttons** ([App.css](../../src/App.css), the `button` rule):
  `transition: background-color 120ms ease-out`. `:hover` swaps the background; the transition
  makes the swap take 120ms.
- **The live dot** (`.live-dot`): `animation: live 2.4s ease-in-out infinite`, with
  `@keyframes live { 50% { opacity: 0.45; } }`. Nothing on the dot changes; it plays the script
  forever, a slow breath.
- **The listing drawer** (`.listing-drawer`):

  ```css
  animation: drawer-in 180ms cubic-bezier(0.16, 1, 0.3, 1);

  @keyframes drawer-in {
    from {
      transform: translateX(24px);
      opacity: 0;
    }
  }
  ```

  Only `from` is written: a missing end frame means "the element's normal style", so the drawer
  ends where its CSS puts it. `cubic-bezier(0.16, 1, 0.3, 1)` covers most of the distance in the
  first third and creeps the rest: quick to respond, soft to land. It is the app's one arrival
  curve (the price chart uses it too).

  It's a keyframe animation because the drawer doesn't exist until you click: React adds it
  then, and a new element starts at its final style, so a transition would have no "before" to
  glide from. The `from` frame is the "before". It doesn't slide out on close because React
  removes it at once, and a removed element can't play anything (that's M2).

## The choices

For the scan panel's place warning ([motion-plan.md](../motion-plan.md), step 1):

- **Showing and hiding the band: a transition.** It flips between two states. A keyframe
  animation would give no exit without extra React code, and it restarts its script when
  interrupted, so a channel read 80ms into the fade-in would make the band jump; a transition
  turns around from wherever it is. Anything that can flip back and forth is a transition.
- **The wash flaring and settling: a keyframe animation.** "Strong" isn't a state the band ever
  rests in, just a moment on the way in, and a transition can't overshoot its end and come back.
  As a transition it would cost an extra React state and a timer to switch it off.
- **Durations:** 160ms in, 120ms out (exits are faster: by then you're done with it), 700ms for
  the wash, since the settling is the attention cue.
- **Properties:** opacity, transform and colour only, in a fixed-height block, so nothing outside
  it moves (why transform is cheap and margin isn't is M3).

## Exercise

The drawer is open on one listing. Without closing it, you click a different listing row. Does
it slide in again, or does its content just change? The drawer is rendered with
`key={open.id}` ([ItemCard.tsx](../../src/prices/ItemCard.tsx), `ListingDrawer`).

Answer (the user's, correct): it slides in again. A new `key` makes React remove the old drawer and
add a new one, and a keyframe animation runs when an element appears. Without the key React would
keep the same drawer and give it the new listing, so only the text would change.

## Remember

- A transition reacts to a change between two states; a keyframe animation plays a script.
- A keyframe animation runs when an element appears, not when its content changes, so what React
  keeps or replaces (keys) decides what animates.
- Anything that can flip back and forth should be a transition: it turns around mid-way.
