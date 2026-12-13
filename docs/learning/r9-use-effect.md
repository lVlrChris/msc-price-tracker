# R9: useEffect

Taught 2026-11-04. Needs: [R2](plan.md#react).

## The idea

A component is a function React calls to work out what the screen should show. That call is a
**render**, and it happens again whenever state changes. A render should only describe the screen.

Asking the database for data, starting a timer or listening for a key press are **side effects**:
they reach outside the component. In the component body they'd run on every render, and a fetch
there would loop forever: fetch, `setState`, render, fetch again.

`useEffect` runs that work after the screen has updated, and only when chosen values changed:

```tsx
useEffect(() => {
  // the effect: what should happen?
  return () => {
    // the cleanup: how do I undo it?
  };
}, [itemId]); // the dependencies: when should it happen again?
```

React compares each dependency with the previous render. It runs the **cleanup** before the effect
runs again, and when the component leaves the screen (**unmounts**).

| Dependencies | The effect runs                                   |
| ------------ | ------------------------------------------------- |
| `[itemId]`   | After the first render, and when `itemId` changes |
| `[]`         | Only after the first render (the **mount**)       |
| No list      | After every render, which is rarely what you want |

An effect keeps something outside React in step with your component's values.

## In your code

**[Overlay.tsx](../../src/Overlay.tsx)**, the simple case: `[]` starts listening once. The cleanup is
easy to miss, because `onOverlayMarks` returns the function that stops listening
([preload.cts](../../electron/preload.cts)), and the effect returns that to React.

```tsx
useEffect(() => {
  document.documentElement.classList.add('overlay-page');
  return window.shellApi.onOverlayMarks(setMarks);
}, []);
```

**[PricesView.tsx](../../src/prices/PricesView.tsx)**, the full case: the search box.

```tsx
useEffect(() => {
  let current = true;
  const timer = setTimeout(() => {
    window.shellApi.listItems(search.trim() || null).then((result) => {
      if (!current) return;
      setItems(result);
    });
  }, SEARCH_DELAY_MS);
  return () => {
    current = false;
    clearTimeout(timer);
  };
}, [search]);
```

Typing `a` starts a 200 ms timer. Typing `b` soon after changes `search`, so React runs the previous
cleanup, which cancels that timer, and then the effect again. Cancelling on every change is the whole
debounce: there's no other code for it.

Each run of the effect has its own `current` (a closure, as in R7). A request already sent can't be
cancelled, and its answer could arrive after a newer one, so the cleanup marks that run as outdated
and its late answer is ignored. [ItemCard.tsx](../../src/prices/ItemCard.tsx) uses the same pattern.

## The choices

| Option                        | Cost                                                                                                                                          |
| ----------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| In the `onChange` handler     | The timer and cancelling by hand, separate code for the first load, and every other way `search` changes (`initialItem`) needs the same call. |
| In an effect (picked)         | More ceremony, and you must remember the cleanup and `current`. One piece of code covers every route to a new `search`.                       |
| A library like TanStack Query | A new dependency that hides the mechanism. Worth reconsidering if the `current` pattern keeps multiplying.                                    |

An event handler is for "the user did this". An effect is for "this should stay in step with that".
`toggleWatch` in PricesView is a plain function because it should run once, because of a click.

Often the best choice is no effect at all. `searching` is calculated during the render:

```tsx
const searching = search.trim() !== '';
```

Doing that with state and an effect costs an extra render, and for that one render the value is out
of date. If you can calculate it from props or state, do it in the render.

## Exercise

In the search effect, delete `clearTimeout(timer)` from the cleanup. You type `a`, then `b` 100 ms
later. How many searches reach the database, and why?

**Two.** The first answer given was one, because `current` is `false`. But `current` is only read in
`.then`, when the answer comes back, and by then the query has run. A simulation with the same timing
showed `a` sent at 218 ms and its answer thrown away at 264 ms. With `clearTimeout` kept, only `ab`
was sent. The screen looks right either way, so the only symptom is wasted queries.

## Remember

- Effect, dependencies, cleanup: what happens, when it happens again, how to undo it.
- `clearTimeout` stops a request from being sent. `current` stops an answer from being used.
- If you can calculate a value in the render, it doesn't need an effect.
