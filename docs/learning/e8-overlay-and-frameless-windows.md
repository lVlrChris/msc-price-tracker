# E8: Overlay windows and frameless windows

Taught 2026-11-13. Needs: [E7](plan.md#electron).

## The idea

A window has two parts:

- **The frame**: what Windows draws. The title bar, the minimise / maximise / close buttons, and
  the border you grab to resize.
- **The client area**: everything inside the frame. Your React page draws only here.

CSS can't restyle the frame, because Windows owns it. You can only switch it off with
`frame: false`, and then the page fills the whole window. Everything the frame did for free goes
with it: dragging by the title, the three buttons, double-click to maximise. A window with no frame
has to put back whatever it still needs.

## In your code

**The overlay puts nothing back.** It sits over the game and must never get in the way
([overlay.ts:204-228](../../electron/app/overlay.ts#L204-L228)):

| Option                                 | Why                                                          |
| -------------------------------------- | ------------------------------------------------------------ |
| `transparent` + `#00000000` background | Where the page draws nothing, you see the game               |
| `frame: false`                         | No title bar or border: only the marks show                  |
| `focusable: false`, `skipTaskbar`      | Never takes the keyboard from the game; no taskbar button    |
| `setIgnoreMouseEvents(true)`           | **Click-through**: every click goes to the window underneath |
| `setAlwaysOnTop(true, 'floating')`     | Stays above the game while the game has focus                |

**The main window puts everything back.** It also has `frame: false`, but its own title bar is
merged into the top bar:

- **Dragging:** `-webkit-app-region: drag` on the top bar tells Windows "this strip is a title
  bar". Windows then does the dragging itself, so double-click to maximise and Aero Snap (drag to a
  screen edge to tile) come back too.
- **Clicks inside it:** every press in a drag region belongs to Windows, so each tab and button
  gets `-webkit-app-region: no-drag`.
- **Resizing:** never went away. A frameless window on Windows keeps its invisible resize edge and
  its shadow.
- **The three buttons:** ordinary React buttons. Only the main process can control a window, so a
  click is an IPC request (E2), and main tells the page when the window is maximised another way,
  by double-click or Snap (E4), so the button can show "restore".

```
renderer: click ─ invoke('window:minimize') ─▶ main: win.minimize()
main: win.on('maximize') ─ send('window:maximized', true) ─▶ renderer: show the restore icon
```

## The choices

| Option                                         | What you get                                            | Cost                                                                                  |
| ---------------------------------------------- | ------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| Keep the frame                                 | Nothing to build                                        | The Windows look stays                                                                |
| `titleBarStyle: 'hidden'` + `titleBarOverlay`  | Windows still draws the three buttons, in your colours  | They stay Windows' buttons. Their one advantage is the Windows 11 Snap Layouts pop-up |
| **`frame: false` + your own buttons** (picked) | Full control, in the app's own design (Market Graphite) | You build the buttons and keep the maximise / restore state in sync                   |

## Exercise

The whole top bar has `-webkit-app-region: drag`, but the `no-drag` line for its buttons is
missing. You click the Watchlist tab once. What happens?

**Answer** (you said "you drag the window", which is the core of it): Windows takes the press, so
the tab never gets the click and Watchlist doesn't open. Hold and move, and the window moves; a
plain click does nothing; a double-click maximises.

## Remember

- `frame: false` removes everything Windows drew. Put back only what the window needs.
- `drag` makes a strip behave like a title bar; anything clickable inside it needs `no-drag`.
- Only main can minimise, maximise or close a window: the buttons talk to it over IPC.
