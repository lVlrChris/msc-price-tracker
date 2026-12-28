# MapleStory Price Tracker

A Windows desktop app that reads MapleStory Classic player shops while you browse them, and keeps
the prices, so you can look up what an item goes for.

It is read-only: it watches the game window and never sends clicks or keys to the game. You open
shops and scroll through them yourself, and the app saves each row it hasn't seen yet.

An unofficial fan project, not affiliated with or endorsed by Nexon.

## What it does

- **Prices:** search an item and see its lowest and median price, a 7-day trend, and every listing
  behind those numbers. An item with too little data says so instead of drawing a trend.
- **Game panel:** a narrow window beside the game. In the Free Market it reads every shop you open:
  names, prices, bundles and sold-out rows. In your own shop it shows what the item you're hovering
  goes for. Anywhere else it follows your training: EXP per hour, per map.
- **Overlay:** marks drawn on the game window show what was read, so you can check it.
- **Watchlist:** items you're looking for, with the price you want to pay. The game panel tells you
  when a shop has one.
- **Inventory:** reads your inventory and storage, and shows what you could sell and for how much.
- **Crafting:** pick recipes and get one list of what they need, what you have, and what's still
  missing.
- **Sessions:** every scan, and what it saved.

Every price traces back to the scan, the shop and the reading it came from.

## Install

Download `ms-price-tracker-setup-<version>.exe` from the
[latest release](https://github.com/lVlrChris/msc-price-tracker/releases/latest) and run it. It
installs for your Windows user only, without an admin prompt.

- The installer isn't code-signed, so Windows SmartScreen warns the first time: choose **More info
  → Run anyway**.
- Versions after 1.0.0 update themselves: the app checks for a new release when it starts and
  every half hour while it's open, downloads it in the background and installs it when you close the
  app, or right away with **Restart to update**.
- The first time you open the game panel, the app asks for the game window, then a one-time
  calibration on an open shop. It's built for the game running windowed.
- Your data lives in `%APPDATA%\ms-price-tracker`: the database, item icons and window positions.
  Uninstalling leaves it alone. To back it up, close the app and copy the `database` folder.

## How it works

1. A small .NET helper (`capture-helper/`) captures the game window's frames, even while other
   windows cover it.
2. OpenCV.js finds the shop window in each frame by matching it against your calibration.
3. Tesseract.js reads each row's name and price with OCR (optical character recognition: reading
   text from pixels). A row covered by a tooltip or the cursor is skipped and read from a later
   frame.
4. Names are matched to the item list from [maplestory.io](https://maplestory.io): exactly, by a
   cut-off name, or by the closest spelling. A row's item icon narrows it down.
5. New rows are saved to PGlite (Postgres compiled to WebAssembly), which runs in a worker thread
   with its files in the app's data folder.

Built with Electron, React, TypeScript, Vite and Drizzle ORM.

## Development

You need Windows, [Node.js](https://nodejs.org) 24 and the
[.NET 10 SDK](https://dotnet.microsoft.com/download/dotnet/10.0) (for the capture helper; `global.json`
pins the major version, so CI and local builds use the same one).

```powershell
npm install
npm run dev
```

`npm run dev` starts Vite, the TypeScript compiler in watch mode and Electron, and restarts the app
when the main process changes. It uses the same data folder as the installed app, so only one of the
two can run at a time, and it applies new database migrations on start.

| Command                                          | What it does                                                  |
| ------------------------------------------------ | ------------------------------------------------------------- |
| `npm test`                                       | Unit tests (Vitest)                                           |
| `npm run test:ocr`                               | OCR on the shop and minimap fixtures, in Electron             |
| `npm run lint`                                   | Lint (oxlint)                                                 |
| `npx tsc -p tsconfig.app.json --noEmit`          | Type-check the screens (`tsconfig.json` alone checks nothing) |
| `npx tsc -p tsconfig.electron.json --noEmit`     | Type-check the main process                                   |
| `npx drizzle-kit generate --name <what changed>` | Write a migration after changing `electron/db/schema.ts`      |
| `npm run dist`                                   | Build the installer into `release/` (not while `dev` runs)    |

### Where things are

- `electron/`: the main process. `main.ts` starts the app and holds the IPC handlers; the rest
  is in folders by what it does:
  - `app/`: windows, the overlay, the panel dock and the updater.
  - `game/`: finding the game window and capturing it.
  - `reading/`: OCR, pixels, icon matching and inventory grids.
  - `catalog/`: items, maps and recipes, and matching names to them.
  - `scan/`: shop visits, listings, scan sessions and training.
  - `prices/`: prices, the watchlist, crafting and the inventory overview.
  - `db/`: the database (`db.ts`, `db-worker.ts`, `schema.ts`).
  - `sync/`: keeping the data the same on several devices ([plan](docs/sync-plan.md)).
- `electron/preload.cts`: the bridge the screens call (`window.shellApi`). Its types are in
  `shared/types.d.ts`.
- `src/`: the screens (React). The main window, the game panel and the overlay are the same app;
  the URL hash picks the screen (`main.tsx`). `App.tsx` is the main window; the rest is in folders
  by feature, each view next to its own logic and tests:
  - `prices/`, `watchlist/`, `inventory/` (with the selling panel), `crafting/`, `settings/`: the
    main window's views.
  - `game/`: the game panel, the scan setup, and watching the screen.
  - `scan/`: the scan panel and reading shops. `training/`: the training panel.
  - `vision/`: OpenCV, template matching, and reading places and inventory grids.
  - `ui/`: small pieces every view uses (icons, number formats, the meso glyph).
- `capture-helper/`: the .NET window-capture helper.
- `drizzle/`: migrations, generated from `electron/db/schema.ts`. Never edit one after it has been
  applied.
- `server/`: the sync service, a package of its own ([README](server/README.md)).
- `test/fixtures/`: real game frames with the readings expected from them.
- `docs/`: plans, design notes and lessons (see below).

### Test fixtures

`test/fixtures/` holds frames from the game (shops with tooltips, the cursor, selected and sold-out
rows, inventory, storage, the minimap and training) with an `expected.json` per folder, checked by
eye. To cover a new problem case, add its PNG and the expected reading there. **Settings → Developer →
Collect test frames** in the app saves whole frames together with what the scan read from them.

Where OCR always misreads something on screen, the reading stays and the real text is noted in
`sellerOnScreen` or `nameOnScreen`: a seller only needs to read the same way every time.

### Releases

Commit messages follow [Conventional Commits](https://www.conventionalcommits.org): `feat:` makes a
minor release, `fix:` a patch, `feat!:` a breaking one. On every push to `main`,
[release-please](https://github.com/googleapis/release-please) keeps a pull request open,
"chore(main): release x.y.z", with the next version and the new [CHANGELOG.md](CHANGELOG.md)
entries. Merging it is releasing: it tags the commit, creates the GitHub release, and CI builds the
installer and attaches it with the files the updater reads.

## Docs

- [PRODUCT.md](PRODUCT.md): who it's for and the decisions behind it.
- [DESIGN.md](DESIGN.md): the visual system.
- [docs/plan.md](docs/plan.md): what's built and what's next.
- [docs/data-model.html](docs/data-model.html): the database tables, drawn (open it in a browser).
- [docs/learning/plan.md](docs/learning/plan.md): this is also a learning project, and these
  lessons are written against its code.
