# V7: Fakes and mocks

Taught 2026-11-08. Needs: [V1](plan.md#testing-with-vitest).

Already in the code before the lesson: `vi.fn` fakes in
[item-icons.test.ts](../../electron/catalog/item-icons.test.ts). Built right after it: the maplestory.io
rate-limit guard and its tests, [maplestory-api.test.ts](../../electron/catalog/maplestory-api.test.ts).

## The idea

Some code talks to things a test can't control: the internet, the clock, the disk. A test that
really downloads is slow, fails when the site is down, and can't make the site misbehave on purpose.
So the test hands the code a stand-in:

- **Fake:** a small working replacement you write yourself, such as a `fetch` that answers "404" at
  once without touching the network. The test decides what the outside world says.
- **Mock function:** a fake that also records its calls, so the test can check "was it called
  exactly once?" afterwards. In Vitest, `vi.fn(...)` wraps a function to do that.
- **`vi.mock('module')`:** replaces a whole imported module for the test file, for code that
  doesn't let you pass the dependency in.

A test can only fake what the code lets it swap out.

## In your code

The icon store takes its `fetch` as a parameter, with the real one as the default
([item-icons.ts](../../electron/catalog/item-icons.ts), `createIconStore`):

```ts
export function createIconStore(cacheDir: string, fetchIcon: typeof fetch = mapleFetch): IconStore {
```

A test passes a fake instead, and checks how often it was called:

```ts
const fetchIcon = vi.fn(async () => pngResponse()); // answers at once, no network
const store = createIconStore(dir, fetchIcon as typeof fetch);
await store.getIcon(2000000);
const fresh = createIconStore(dir, fetchIcon as typeof fetch); // as after a restart
await fresh.getIcon(2000000);
expect(fetchIcon).toHaveBeenCalledTimes(1); // the second came from the disk cache
```

Other tests change only what the fake says: a 404 ("no icon for this item"), an HTML page, or a
slow answer that counts how many downloads run at once.

The rate-limit guard ([maplestory-api.ts](../../electron/catalog/maplestory-api.ts)) takes a `fetch` and a
`Clock` (`now()` and `sleep()`) the same way. Its tests hand it a pretend clock where sleeping moves
time forward at once, so "wait 60 seconds" costs nothing.

## The choices

| Option                         | Cost                                                                                                 |
| ------------------------------ | ---------------------------------------------------------------------------------------------------- |
| Pass the dependency in         | One extra parameter. The test says plainly which `fetch` it uses. Picked.                            |
| `vi.mock`                      | No code change, but the swap is invisible in the test, covers the whole file, and breaks on renames. |
| The real site or a test server | Slow and flaky, and the site can't be made to say "too many requests" on cue.                        |

Passing a dependency in is called **dependency injection**. For the clock, the alternative is
`vi.useFakeTimers()`, which takes over `setTimeout` and `Date.now` for the whole test and gets fiddly
with promises. Passing `now` and `sleep` in keeps it the same pattern as `fetch`.

## Exercise

A fake `fetch`, wrapped in `vi.fn`, always answers **429 Too Many Requests** with `Retry-After: 60`.
The test asks the guard for 3 icons in a row without moving the clock. How many times was the fake
`fetch` called?

The answer is 1, not 4: the guard doesn't retry. The first call gets the 429, and the guard notes
"paused for 60 seconds"; the next two fail at once without calling `fetch`. Only the recording proves
that the app stopped knocking. That's now the first test in
[maplestory-api.test.ts](../../electron/catalog/maplestory-api.test.ts), which then moves the pretend clock
60 seconds on and expects a second call.

## Remember

- Write code so a test can pass its outside world in (`fetch`, a clock); then fakes are plain.
- `vi.fn` is a fake that remembers: use it when "how often, with what" is the point of the test.
- `vi.mock` is for code you can't change to take the dependency.
