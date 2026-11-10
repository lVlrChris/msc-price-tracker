# B2: What Vite does: dev server and build

Taught 2026-11-10. Needs: nothing. Leads to [B3](plan.md#vite-and-build-tooling) (hot reload),
[B6](plan.md#vite-and-build-tooling) (the production build) and E11 (packaging).

## The idea

A browser understands only HTML, CSS and plain JavaScript. The app is written in TypeScript with
JSX, imports CSS from JavaScript (`import './App.css'`) and imports sound files. Vite turns that into
what a browser runs, in one of two ways:

- **Dev server** (`npm run dev`): a small web server on your machine at `localhost:5173`. When the
  browser asks for a file, Vite translates just that file on the spot. Nothing is written to disk,
  so starting is fast and a saved change shows at once.
- **Build** (`npm run build`): Vite translates everything once, ahead of time, and writes it to
  `dist/`. It **bundles**, meaning it joins many source files into a few. Then no server is needed.

You can see the difference in one line. [index.html](../../index.html) loads
`<script type="module" src="/src/main.tsx">`, which only the dev server can answer. In
`dist/index.html` that line becomes `./assets/index-<hash>.js`: the whole React app, already
translated and joined.

## In your code

The app has two halves, and Vite handles only one of them:

- `src/` (the renderer, the React screens) is translated by **Vite**.
- `electron/` (the main process) is translated by **`tsc`** into `electron-dist/`. Vite never
  touches it.

The main process chooses between the dev server and the build in `loadRenderer` in
[electron/main.ts](../../electron/main.ts):

```ts
if (!app.isPackaged) {
  void window.loadURL(devServerUrl); // ask the dev server, like a website
  return;
}
void window.loadFile(path.join(__dirname, '../dist/index.html'), { hash }); // read the build from disk
```

`app.isPackaged` is Electron's "am I running from an installed copy?". It is `false` whenever you
run from this repo.

The scripts in [package.json](../../package.json):

- `dev` starts `vite`, `tsc --watch` and Electron side by side. `wait-on tcp:5173` holds Electron
  back until the dev server answers.
- `build` runs `tsc -b && vite build && …`. Here `tsc -b` only checks the types in `src/`, because
  [tsconfig.app.json](../../tsconfig.app.json) sets `noEmit: true`. The files in `dist/` are
  written by `vite build`.

## The choices

| Option                               | Cost                                                                                                  |
| ------------------------------------ | ----------------------------------------------------------------------------------------------------- |
| No tool, plain JS                    | No TypeScript, no JSX, no CSS imports.                                                                |
| `tsc` only, like `electron/`         | No CSS or asset imports, no bundling, no dev server, so every save is a reload.                       |
| webpack                              | Bundles the whole app before serving in dev, so it's slower. The config is long.                      |
| electron-vite or Forge's Vite plugin | One command for both halves, but it hides how they differ. Forge comes back in E11.                   |
| **Vite** (picked)                    | Fast dev, CSS and assets work with no config, hot reload. The cost: two translators (Vite and `tsc`). |

## Exercise

_The dev server isn't running. You run `npm run build`, then `npm start` (`electron .` from the
repo). What does the main window show?_

The answer was `index.html`. In fact it shows **an empty white window**, with
`ERR_CONNECTION_REFUSED` in DevTools. From the repo `app.isPackaged` is `false`, so the window asks
`localhost:5173`, where nothing is listening. The `loadFile` line for `dist/index.html` only runs
in an installed copy, so the fresh build goes unused.

## Remember

- Vite is for `src/` only. `electron/` goes through `tsc`.
- Dev: files are translated when the browser asks for them. Build: translated once, into `dist/`.
- The app loads `dist/` only when it's packaged (`app.isPackaged`), not whenever `dist/` exists.
