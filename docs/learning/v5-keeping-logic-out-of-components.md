# V5: What to test, keeping logic out of components

Taught 2026-11-04. Needs: [V1](plan.md#testing-with-vitest), [R1](plan.md#react).

## The idea

A component does two jobs: it decides things and it draws them. To test a decision inside a
component you have to render it, with a fake browser and fake props, and then dig through the
output. The test also breaks when the markup changes, even if the decision is still right.

So split the two. The decision moves into a pure function: its result depends only on its inputs,
and it changes nothing outside itself. The component calls that function and draws the answer. A
test is then just inputs and an expected output.

To decide what's worth testing, ask: can this be wrong in a way I wouldn't notice, and does it have
edge cases?

| Usually worth a test                                      | Usually not                          |
| --------------------------------------------------------- | ------------------------------------ |
| Decisions and rules ("is this price cheap?")              | Which CSS class a row gets           |
| Edge cases (empty lists, ties, nulls)                     | Whether a button sits above a label  |
| Anything that fails quietly with a plausible wrong answer | Things you'd spot at once by looking |

The right column still matters. You check it by looking at the screen.

## In your code

[verdict.ts](../../src/prices/verdict.ts) holds the decision: `verdict(unitPrice, context)` has no React
and no IPC. `VerdictArrow` in [ScanPanel.tsx](../../src/scan/ScanPanel.tsx) calls it and draws the arrow.

That makes [verdict.test.ts](../../src/prices/verdict.test.ts) short: it checks the exact boundary, 304 is
cheap and 305 is typical, without rendering anything.

The split pays off twice, because `overlayRows` calls `verdict` too. The panel and the overlay share
one rule, so they can't disagree about what's cheap.

The tests don't check that the arrow is green or points down. A test would only repeat the code,
and it would fail each time the design changed.

## The choices

Rows under a tooltip are shown from memory, so something has to decide which row belongs in a
covered slot:

| Where the memory lives                     | What it costs                                                                                |
| ------------------------------------------ | -------------------------------------------------------------------------------------------- |
| Inside `runScan`                           | Can't be tested without faking the whole scan loop, which is how a scroll bug went unnoticed |
| The main process, sent back with each save | The panel would wait on a database save, and a frame with no rows to save gets nothing back  |
| Reusing `rememberRows` from `electron/`    | Nothing in `src/` imports from `electron/`: the two sides build separately                   |
| A small pure module in `src/`, used        | About ten lines repeat a rule the main process has, so the two could drift apart             |

[slot-memory.ts](../../src/slot-memory.ts) won because it can be tested, and it runs straight after
OCR, so a row and its marking appear together.

**Update 2026-11-08:** the drift in the last row happened. The panel's copy of "the same listing"
left out sold-out, so a watched row that sold out kept its "at target" mark. The memory moved to
the main process after all, in [shop-visit.ts](../../electron/scan/shop-visit.ts), with the cost in the
second row accepted: the panel now waits for the save and draws each row once, finished. It's still
a pure module tested on its own, with a fake database
([shop-visit.test.ts](../../electron/scan/shop-visit.test.ts)), so the lesson holds; only the side of
the process boundary changed. See [architecture-plan.md](../architecture-plan.md) #1.

## Exercise

**Task:** the app remembers Elixir, Scroll, Wand from top to bottom. You hover Scroll, so the tooltip
hides that row. Then you scroll with the mouse still there, and the frame reads Ore, a hidden row,
Elixir. Should the panel show Scroll in the hidden row?

**Answer:** no. The rows moved, so whatever is hidden isn't Scroll any more, and showing it would
put a believable wrong listing on screen. The panel shows the placeholder instead. It's the case
most worth a test, because you'd never notice it going wrong while scanning. It's in
[hovered-listing.test.ts](../../electron/scan/hovered-listing.test.ts) now ("forgets everything after a
scroll"); it was in `src/slot-memory.test.ts`.

## Remember

- Keep deciding in pure functions and drawing in components.
- Test what could be wrong without you noticing. Look at the screen for the rest.
- A shared pure function also keeps two parts of the app from disagreeing.
