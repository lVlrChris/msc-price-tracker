# E7: Several windows from one app

Taught 2026-11-04. Needs: [E1](plan.md#electron).

## The idea

The app feels like one program, but it's three windows: the main window, the scan panel and the
overlay. Each `BrowserWindow` is its own renderer, a separate web page with its own memory, so
windows don't share variables. React state in the main window doesn't exist in the scan panel. It's
like the same website open in two browser tabs.

They do share three things:

- **The same code.** They all load the same React app.
- **The main process.** There's only one, and it creates and controls every window.
- **Browser storage.** Windows loaded from the same address (the _origin_) share one `localStorage`.

That leaves two problems: how one app becomes three different windows, and how a change in one
window reaches the others.

## In your code

**One app, three windows.** The main process creates each window: [the main window](../../electron/main.ts),
[the scan panel](../../electron/app/scan-window.ts) and [the overlay](../../electron/app/overlay.ts).
`loadRenderer` in [main.ts](../../electron/main.ts) loads the same app into each, differing only in an
optional hash (the `#scan` at the end of the address). Then [main.tsx](../../src/main.tsx) picks the
screen:

```tsx
const screenFor = { '#scan': <ScanPanel />, '#overlay': <Overlay /> }[window.location.hash];
```

No hash means `screenFor` is undefined, and `<App />` renders.

**Reaching another window.** The app uses two routes:

- **Through the main process.** The scan panel's magnifier calls `openInPrices` in
  [preload.cts](../../electron/preload.cts). Main receives `prices:open-item` and forwards it with
  `webContents.send`. Windows never talk directly: main relays, because it knows every window.
- **Through `localStorage`.** Setup in the main window writes the shop template, and the scan panel
  reads it when it starts ([scan-settings.ts](../../src/game/scan-settings.ts)). This is a shared
  notebook rather than a message: nobody tells the panel that something changed.

## The choices

How each window knows what it is:

| Option                           | Cost                                                                   |
| -------------------------------- | ---------------------------------------------------------------------- |
| One app, a hash picks the screen | Every window loads all the code, which is a small cost for a local app |
| A separate HTML page per window  | Each loads only its own code, but with extra pages and Vite setup      |

The hash won: it's one line, and windows share styles and components for free.

How a change reaches the other windows, using the theme setting as the example:

| Option                                  | How it works                                      | Cost                                                   |
| --------------------------------------- | ------------------------------------------------- | ------------------------------------------------------ |
| Relay through main                      | Settings tells main, main messages each window    | New IPC, preload code and types; main must remember it |
| `localStorage` only                     | Settings writes it, each window reads it on start | An open window keeps the old value until reopened      |
| `localStorage` plus the `storage` event | Same, and the browser tells the other windows     | A few lines, and main isn't involved                   |

The theme uses the third. The `storage` event turns the notebook into a message: when one window
writes, the browser fires `storage` in the other windows on that origin. New windows read the
notebook as they start, and open windows hear the event. Relaying through main stays right when main
has to act, as `openInPrices` does when it brings the window forward.

## Exercise

Main window on Settings, scan panel open beside the game. Both listen for `storage` and apply the
theme. You pick Perion, which runs only `localStorage.setItem('theme', 'perion')`. Which window
changes colour?

The first guess was both. Running it with two real windows gave:

```
main window heard:  []
scan panel heard:   ["perion"]
```

Only the scan panel changes. The window that writes never gets its own `storage` event, because the
browser assumes it already knows. So the window making the change has to apply the theme itself as
well as saving it.

## Remember

- Windows don't share variables. They share the code, the main process and `localStorage`.
- The hash picks the screen. Main relays messages. `localStorage` is a notebook.
- The `storage` event fires in the other windows, never the one that wrote.
