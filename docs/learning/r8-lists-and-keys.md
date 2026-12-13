# R8: Lists and keys

Taught 2026-11-04. Needs: [R1](plan.md#react).

## The idea

When state changes, React calls your component again and compares the new description of the
screen with the previous one. That comparison is called reconciliation. A single element is matched
by its position, but list items can be added, removed or moved, so position alone can't tell React
what happened.

A key is a name for a list item. React matches items by key between redraws:

| Between two redraws | What React does                               | What happens to the state |
| ------------------- | --------------------------------------------- | ------------------------- |
| Same key            | Keeps the component and gives it new props    | Survives                  |
| Different key       | Throws the old one away and creates a new one | Lost and reset            |

So a key answers one question: is this the same thing as last time? A wrong answer doesn't crash
anything, and React only warns about missing or duplicate keys. State just ends up on the wrong
item, or gets wiped when it shouldn't.

## In your code

The app uses three kinds of key:

- **The thing's own id:** the scan log uses `key={entry.id}`
  ([ScanPanel.tsx](../../src/scan/ScanPanel.tsx)). New entries go on top, so older ones move down, and
  the id tells React they only moved.
- **The position in the list:** the overlay rows use `key={i}`
  ([Overlay.tsx](../../src/Overlay.tsx)). Usually a bad idea, but harmless here: the rows have no
  state, and every value they show arrives fresh with each message.
- **The value itself:** the overlay badges use `key={kind}`, since a row never has the same mark
  twice. Keys only need to be unique among siblings.

The scan rows use `key={line.slot}`, the row's place on screen. A listing moves to another slot
when you scroll, so the same row component gets a different listing as props. That's why
[ItemIcon.tsx](../../src/ui/ItemIcon.tsx) remembers _which_ id failed to load, not just that one did:
a new item gets its own try even in a reused component.

Keys also work outside lists. [App.tsx](../../src/App.tsx) puts one on a single `PricesView`:
changing it means "this is a different thing now", so React starts fresh with its state reset.

## The choices

| Key for the scan rows    | Two rows are the same when                      | What it costs                                                                             |
| ------------------------ | ----------------------------------------------- | ----------------------------------------------------------------------------------------- |
| List position (`i`)      | They sit at the same place in the rendered list | Neighbouring covered rows collapse into one line, so every row below gets a different key |
| Listing (`listingKey`)   | They have the same name, bundle and price       | A shop can sell identical listings (duplicate keys), and one OCR misread rebuilds the row |
| Slot (`line.slot`), used | They're at the same place in the shop window    | After a scroll, each row component is reused for a different listing                      |

`slot` is guaranteed unique and a shaky OCR reading can't change it. It also keeps a row and its
icon in place when the row goes under a tooltip. A listing key would only pay off if rows had
animations or an open editor to carry along when they move, and they don't.

## Exercise

**Task:** with rows keyed by slot, you scroll and slot 0 changes from an Elixir to an item whose
icon isn't cached yet. What does its icon well show while the icon downloads, and how do you fix it
with one attribute?

**Answer:** the old Elixir picture, next to the new item's name. React keeps the same `<img>` and
only changes its `src`, and a browser keeps showing the old picture until the new one has loaded.
That's confidently wrong, and an empty well would be more honest. The fix, added to
[ItemIcon.tsx](../../src/ui/ItemIcon.tsx):

```tsx
<img
  key={itemId}
  src={`item-icon://item/${itemId}`}
```

A different item now gets a new, empty `<img>`, while the row around it is still reused.

## Remember

- A key says "this is the same thing as last time". Same key keeps state, a new key resets it.
- Pick the identity that stays stable and unique for what the user sees as the same thing.
- Different levels can have different identities: `slot` identifies the row, `itemId` the picture.
