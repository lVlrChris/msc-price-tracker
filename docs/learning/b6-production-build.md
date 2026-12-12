# B6: The production build: `dist`, `electron-dist`, `file://`

Taught 2026-11-10. Needs: [B2](b2-what-vite-does.md). Leads to E11 (packaging a Windows
installer).

## The idea

A **production build** is the set of finished files the app runs from when nothing is translating on
the fly: no Vite dev server, no `tsc --watch`. `npm run build` makes three parts:

| Folder                | Made by                         | What's in it                                                    |
| --------------------- | ------------------------------- | --------------------------------------------------------------- |
| `dist/`               | `vite build`                    | The React screens: `index.html`, bundled JS, CSS and sounds     |
| `electron-dist/`      | `tsc -p tsconfig.electron.json` | The main process: one `.js` per `.ts` in `electron/`, unbundled |
| `capture-helper/out/` | `dotnet build`                  | `CaptureHelper.exe`                                             |

The big difference from dev is that the page is opened **as a file**:
`file:///C:/…/dist/index.html` instead of `http://localhost:5173/`. On `file://`, a path that starts
with `/` means the root of the **drive**. So `/favicon.svg` becomes `file:///C:/favicon.svg`, which
doesn't exist. `./favicon.svg` means "next to this page" and works.

## In your code

**Vite writes relative paths.** [vite.config.ts](../../vite.config.ts) sets `base: './'`. `base` is
the start Vite puts on every path it writes into the build. The default `/` would break on
`file://`. The dev server ignores it.

**The main process finds everything from where it lives.** Electron starts at
`"main": "electron-dist/main.js"` in [package.json](../../package.json), and
[electron/main.ts](../../electron/main.ts) works out `__dirname` (the folder this file is in, so
`electron-dist/`). Everything else hangs off that:

| Code                                                      | Expects                             |
| --------------------------------------------------------- | ----------------------------------- |
| `main.ts`: `path.join(__dirname, '../dist/index.html')`   | `dist/` next to `electron-dist/`    |
| `main.ts`: `path.join(__dirname, 'preload.cjs')`          | the preload inside `electron-dist/` |
| [db.ts](../../electron/db/db.ts): `'../drizzle'`          | `drizzle/` next to `electron-dist/` |
| `main.ts`: `app.getAppPath()` + `capture-helper/out/…exe` | the helper inside the app folder    |

So the build is really **one folder shape** the code depends on:

```
<app folder>/
  package.json        ← "main": electron-dist/main.js
  electron-dist/
  dist/
  drizzle/
  capture-helper/out/
  node_modules/       ← runtime dependencies, since electron-dist isn't bundled
```

## The choices

- **`file://` + `base: './'` (picked)** vs **a custom protocol** (`app://bundle/…`, as `item-icon:`
  does for icons). A custom protocol gives the page a real origin and makes `/` paths work, and
  Electron's docs recommend it. It costs about 20 lines that serve `dist/` safely. It's the fix if
  something ever misbehaves only in the installed app. A web server inside the app would add an open
  port and nobody does it.
- **`tsc`, one file per `.ts` (picked)** vs **bundling `electron/`**. `tsc` is simple and readable,
  but the installer has to ship `node_modules`. Bundling ships less, but WebAssembly and data files
  (OpenCV, Tesseract, the icon worker) need special care.
- **Paths from `__dirname` / `app.getAppPath()` (picked)** vs **`process.cwd()`**. The working
  folder is different when the app starts from a Start-menu shortcut, so `cwd` would break.

Preview for E11: packagers pack the app folder into an **asar** archive. Electron reads JS and HTML
from inside it, but Windows can't run an `.exe` from inside, so `CaptureHelper.exe` has to ship
outside it.

## Exercise

_Someone deletes `base: './'` and builds. The installed app calls `loadFile(…/dist/index.html)`. What
does the window show?_

Answer given: nothing, because the start of the paths is wrong. Correct. More exactly, a build with
`--base /` writes `src="/assets/index-….js"`:

| Path in the page     | Where the window looks            | Found? |
| -------------------- | --------------------------------- | ------ |
| `index.html` itself  | `…/dist/index.html` (`__dirname`) | ✓      |
| `/assets/index-….js` | `file:///C:/assets/index-….js`    | ✗      |

The HTML loads, so the title bar shows the title, but React's script doesn't, so `#root` stays
empty: a white window with `ERR_FILE_NOT_FOUND` in DevTools. It's the same white window as the
[B2](b2-what-vite-does.md) exercise, for a different reason. There the page wasn't found. Here its
files aren't. DevTools' Network tab tells the two apart.

## Remember

- The production build is three folders in one shape. The code finds them relative to
  `electron-dist/`.
- On `file://`, `/` means the drive root, so Vite's `base` must be `'./'`.
- A white window in the installed app: check DevTools to see whether the page or its files are
  missing.
