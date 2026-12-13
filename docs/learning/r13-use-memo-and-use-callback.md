# R13: useMemo and useCallback

Taught 2026-11-08. Needs: [R9](plan.md#react).

## The idea

Every time something changes, React calls the component again and redraws it. That call is a
**render**. React then compares the new JSX with the old one and changes only what differs on the
page.

By default, a component that renders also renders **every component inside it**, even when their
props didn't change. In Prices, clicking a row changes which row is selected. That made React
redraw all 200 rows, about 4,500 elements, to find that only 2 rows looked different. In
development mode that took more than half a second per click.

Three tools stop that:

- **`memo(Component)`** is a label that says "if I get the same props as last time, don't redraw
  me". It comes with React: `import { memo } from 'react'`.
- **`useCallback(fn, deps)`** keeps handing out the same function instead of a new one, until
  something in `deps` changes.
- **`useMemo(() => value, deps)`** does the same for a computed value: it keeps the result, and
  only computes it again when a dependency changes.

**The catch.** `memo` checks "same props" very strictly. Numbers and strings are compared by value,
but objects and functions must be _the very same one_. A function written inside the parent, like
`onClick={() => setSelected(item)}`, is new every time the parent renders. So `memo` sees a changed
prop and redraws anyway. `useCallback` is what keeps such a function the same.

## In your code

**`memo` on the list rows.** [PricesView.tsx](../../src/prices/PricesView.tsx) has `ItemRow`, one line of
the list, wrapped in `memo`. Each prop stays the same between clicks:

- `item` is the same object from the list's state.
- `onSelect={setSelected}`: React keeps every `set…` function from `useState` the same, so it needs
  no `useCallback`. The row calls `onSelect(item)` itself.
- `onPrefetch` and `onCancelPrefetch` are wrapped in `useCallback` with no dependencies (`[]`), so
  they're made once and never change.
- `selected` is a plain `true` or `false`. It changes only on the row you leave and the row you
  pick, so only those two redraw.

**`useMemo` in the chart.** [PriceChart.tsx](../../src/prices/PriceChart.tsx): `days` is built with
`useMemo(() => buildDays(overview, now), [overview, now])`. Moving the pointer over the chart changes
`active` and re-renders the chart, but the days only change with a new item or a fresh load.

**`useCallback` for an effect.** [App.tsx](../../src/App.tsx): `show` and `openItem` are wrapped in
`useCallback` because effects list them as dependencies. A new function on every render would make
those effects unsubscribe and subscribe again each time.

## The choices

To stop the list redrawing on every click:

| Option                                     | What it does                                       | Cost                                                           |
| ------------------------------------------ | -------------------------------------------------- | -------------------------------------------------------------- |
| **`memo` on each row, plus `useCallback`** | Only the 2 changed rows redraw                     | A few lines; props must stay the same                          |
| Only draw the rows on screen               | 15 rows instead of 200                             | Much more code, or a library; scrolling gets harder            |
| React Compiler                             | A build tool adds `memo` and `useCallback` for you | A new build step; hides what's happening while you're learning |
| Leave it                                   | Nothing to write                                   | The click stays slow                                           |

`memo` was picked: it fixes exactly what was measured, in a small change you can read.

**When not to use them.** `memo` isn't free: React now compares props before every redraw. For a
small component that rarely redraws, that check costs about as much as redrawing. Use them where you
have _seen_ a slowdown, not everywhere just in case.

## Exercise

`ItemRow` is wrapped in `memo`, but there's no `useCallback` yet, and the list passes
`onSelect={() => setSelected(item)}`. You click Leather. How many rows redraw: 2, or all 200?

**Answer: all 200.** Each time the list renders, it makes a brand-new `() => setSelected(item)` for
every row. `memo` sees a new `onSelect`, decides the props changed, and redraws every row. The fix
was passing `setSelected` itself, which React keeps the same, and letting the row call
`onSelect(item)`.

## Remember

- `memo` skips a component when its props are the same; `useCallback` and `useMemo` keep functions
  and values the same, so they don't look changed.
- A function or object written inside a component is new on every render.
- Measure first. Use them where something is slow, not everywhere.
