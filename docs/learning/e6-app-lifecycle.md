# E6: App lifecycle: starting, a single instance, quitting

Taught 2026-12-20. Needs: [E1](plan.md). Came up when sync had to send its last changes before the app
closes.

## The idea

The **lifecycle** is everything from start to stop. Electron announces each moment with an **event**, a
signal your code can listen for: `app.on('will-quit', …)`. It matters because some things are only safe
at the right moment:

- **Starting:** your code runs before Electron is set up. Windows can only be opened once it's ready.
- **Starting twice:** Windows just starts a second copy. The app has to notice that itself.
- **Quitting:** whatever is still in progress stops too, unless your code asks Electron to wait.

## In your code

All in [main.ts](../../electron/main.ts):

| Moment         | Code                              | Does                                                               |
| -------------- | --------------------------------- | ------------------------------------------------------------------ |
| Starting       | `app.whenReady().then(…)`         | Opens the window and registers the handlers                        |
| Starting twice | `app.requestSingleInstanceLock()` | `false` in a second copy, which stops: one copy opens the database |
|                | `app.on('second-instance', …)`    | The first copy brings its window forward                           |
| Quitting       | `app.on('window-all-closed', …)`  | Asks Electron to quit                                              |
|                | `app.on('will-quit', …)`          | Says "not yet" until the data is safe                              |

Electron doesn't wait for work that `will-quit` starts. So the app quits in two rounds:

1. `databaseClosed` is `false`. `event.preventDefault()` cancels the quit, and `closeData()` starts:
   first sync's last changes, which are read from the database, and then closing the database.
2. When that's done, `databaseClosed` becomes `true` and `app.quit()` asks again. Now the function
   returns right away, and the app stops.

## The choices

- **Do nothing.** No code, but it relies on the database repairing itself after every close, and the last
  changes only sync the next time the app runs.
- **Do the work when you click ✕.** The window would hang until it's done, and other ways to quit, such as
  an update, would miss it.
- **Say "not yet" in `will-quit`** (picked). The window goes at once and every normal quit passes here. It
  costs two rounds and a variable to tell them apart.

Whoever says "not yet" has to make sure the quit still happens. Hence `.finally` and not `.then`, so it
also quits after an error, and a time limit on sync.

## Exercise

_Someone removes `if (databaseClosed) return;`. You click ✕ and the window disappears. What happens
after that?_

In the second round it tries to close the database again. That was the answer, and it's right. What
follows from it: round 2 also says "not yet" and asks to quit again, and so does every round after it.
The app never stops. In a tiny test app, with the line it stopped in round 2. Without it, it was still
running after 4 seconds, in round 33. You'd see no window, and starting the app again would do nothing,
because the hidden copy still counts as the one copy.

## Remember

- Electron doesn't wait for unfinished work. `event.preventDefault()` in `will-quit` makes it wait.
- After "not yet", quitting is your job, and you need a way to know that it's the second time.
- A crash or Task Manager announces nothing. So this makes quitting tidy, but data can't depend on it.
