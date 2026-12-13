# R16: useReducer

Taught 2026-11-13. Needs: [R2](plan.md#react).

Not in the code when taught: the crafting helper's craft list
([crafting-plan.md](../crafting-plan.md)) is its first use.

## The idea

With `useState`, every place that changes a value works out the new value itself:

```tsx
setList((list) => [...list, { recipeId: 1452004, amount: 1 }]);
```

With `useReducer`, that place only says what happened, and one function decides what it means:

```tsx
function craftList(list: CraftEntry[], action: { type: 'add'; recipeId: number }) {
  return [...list, { recipeId: action.recipeId, amount: 1 }];
}

const [list, dispatch] = useReducer(craftList, []);
dispatch({ type: 'add', recipeId: 1452004 });
```

- **Action:** a small object describing what happened.
- **Dispatch:** the function that hands an action to React, in place of a setter.
- **Reducer:** takes the current state and an action, returns the new state. React calls it.
- The second argument (`[]`) is the starting state.

All the ways a value can change sit in one plain function with no React in it, so a Vitest test
can call it directly ([V5](v5-keeping-logic-out-of-components.md)).

## In your code

The nearest thing today is the Watchlist's `entries`, which changes three ways, each working out
its own list: setting a target ([WatchlistView.tsx:38-41](../../src/watchlist/WatchlistView.tsx#L38-L41)),
removing ([line 63](../../src/watchlist/WatchlistView.tsx#L63)) and Undo
([lines 89-91](../../src/watchlist/WatchlistView.tsx#L89-L91)).

The craft list as a reducer:

```tsx
type CraftAction =
  { type: 'add'; recipeId: number } | { type: 'setAmount'; recipeId: number; amount: number };

function craftList(list: CraftEntry[], action: CraftAction): CraftEntry[] {
  switch (action.type) {
    case 'add':
      return [...list, { recipeId: action.recipeId, amount: 1 }];
    case 'setAmount':
      return list.map((e) =>
        e.recipeId === action.recipeId ? { ...e, amount: action.amount } : e,
      );
  }
}
```

The action is a discriminated union ([T5](t5-discriminated-unions.md)): `type` tells TypeScript
which fields exist in each `case`.

## The choices

| Option                        | Cost                                                                 |
| ----------------------------- | -------------------------------------------------------------------- |
| `useState`, rules inline      | Rules scattered, only testable through the component                 |
| `useState` + helper functions | Testable, but nothing gathers the rules together                     |
| `useReducer`                  | An action type and a `switch`; worth it with several related changes |

- **Craft list: `useReducer`.** Four changes that touch each other (add, amount, remove, break an
  ingredient down). The list is saved (decided after the lesson): the Crafting screen dispatches,
  then saves the new plan, so the reducer stays pure. See
  [src/crafting/craft-plan.ts](../../src/crafting/craft-plan.ts).
- **Watchlist: `useState`.** A reducer must be **pure**: only old state plus action in, new state
  out; no `await`, no database, no errors. Each Watchlist change starts with a database write that
  can fail, so a reducer couldn't hold the part that matters. If the craft list is ever saved, the
  save happens outside the reducer: dispatch, then save.

## Exercise

A reducer that changes the entry in place:

```tsx
case 'setAmount': {
  const entry = list.find((e) => e.recipeId === action.recipeId);
  if (entry) entry.amount = action.amount;
  return list;
}
```

Ryden ×1 is in the list and you type 3. What's on screen?

**Answer:** no change. React compares old and new state with `Object.is`. It's the same array,
so React skips the redraw. The 3 is in there, though, and appears at the next redraw for some
other reason, so the bug shows up far from where it was made. Return a new array with a new
object for the changed entry.

## Remember

- Components say what happened (`dispatch({ type: 'add', … })`); the reducer decides what it means.
- A reducer is pure, and always returns new objects for what changed, never the old ones edited.
- Use it when one piece of state changes in several related ways; plain `useState` otherwise.
