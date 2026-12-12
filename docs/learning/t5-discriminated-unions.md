# T5: Discriminated unions

Taught 2026-11-08. Needs: [T1](plan.md#typescript).

## The idea

A **union type** (`A | B | C`) says a value is one of several shapes. A **discriminated union** gives
every shape the same field, usually `kind`, holding a fixed text value that differs per shape. That
field is the **discriminant**. Check it, and TypeScript narrows (T1) the value to that one shape, so
you can only read the data that shape really has.

It fits answers that carry different data depending on what the answer is: "one item" has an item,
"empty" has nothing.

## In your code

`SlotMatch`, the icon matcher's answer for one slot
([electron/reading/icon-matching.ts](../../electron/reading/icon-matching.ts)):

```ts
export type SlotMatch =
  | { kind: 'empty' }
  | { kind: 'item'; item: IconItem; score: number }
  | { kind: 'shared'; items: IconItem[]; score: number }
  | { kind: 'unknown' };
```

- **Producing one:** `matchSlot` has to give exactly the fields its `kind` needs. An `'item'`
  answer with `items` (plural) in place of `item` doesn't compile.
- **Reading one:** `fromMatch` in [electron/reading/inventory-slots.ts](../../electron/reading/inventory-slots.ts)
  checks `match.kind === 'item'` and may then use `match.item`. After that branch returns, a check
  for `'shared'` allows `match.items`. Whatever is left (`'empty'`, `'unknown'`) carries nothing to
  read.
- **The shop rows' verdict** in [electron/catalog/row-identity.ts](../../electron/catalog/row-identity.ts) is one too:
  `'name'` (the name decides), `'icon'` (with an `itemId`: the icon narrowed the name to one item) or
  `'disputed'` (they disagree, so no item).

## The choices

- **A discriminated union:** impossible values can't be written, and every branch is checked. The
  cost is narrowing before reading, and it doesn't map directly onto a table.
- **One flat type with nullable fields**, like `StoredSlot` (`state`, `itemId: number | null`,
  `sharedIds`): maps one to one onto the `inventory_slots` table, but nothing links the fields.
  `{ state: 'item', itemId: null }` compiles, so every reader checks `itemId` again.
- **Booleans** (`isEmpty`, `isShared`): combinations that mean nothing. The worst of the three.

The app uses unions in the logic and flat rows at the edges: `fromMatch` converts once, where a
slot is stored. The shop verdict does the same when it becomes the `item_id` and `item_source`
columns.

**Why not an enum?** An enum only names the tag values. You'd still need the union to say which
shape carries which data. This project also sets `erasableSyntaxOnly`
([tsconfig.app.json](../../tsconfig.app.json)): only TypeScript that can be deleted to leave plain
JavaScript is allowed. Enums compile into real objects, so they're an error here. Text values also
cross IPC and go into the database unchanged.

## Exercise

Does this compile?

```ts
if (verdict.kind !== 'name') {
  saveItem(verdict.itemId);
}
```

The guess was "yes, because one of them would work". It doesn't compile: `Property 'itemId' does
not exist on type '{ kind: "disputed" }'`. After `!== 'name'`, both `'icon'` and `'disputed'` are
left, and a field can only be read if every shape still left has it. Check for the one shape you
want: `if (verdict.kind === 'icon') saveItem(verdict.itemId);`.

## Remember

- Check `kind`, then read. A field is only readable when every shape still left has it.
- Ruling shapes out (`!==`) leaves all the others. To use one shape's data, check for that shape
  (`===`).
- Unions inside the code, flat rows at the database and IPC edges.
