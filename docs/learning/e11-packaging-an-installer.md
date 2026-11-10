# E11: Packaging a Windows installer

Taught 2026-11-10. Needs: [B6](b6-production-build.md). Taught before the app had a packager. The
first piece, the capture helper's path, was written in the exercise.

## The idea

**Packaging** turns the build from B6 into something a friend can run with no Node, no `npm install`
and no repo. It happens in two steps:

1. **A self-contained app folder.** Electron's own program (`electron.exe`, which is Chromium plus
   Node) is copied and renamed, for example to `MapleStory Price Tracker.exe`. Your files go into
   `resources/app.asar`. **asar** is Electron's archive format: like a zip, but read directly
   without unpacking. It is read-only.
2. **An installer**: one `Setup.exe` that copies that folder onto the PC, adds a Start-menu shortcut
   and registers an uninstaller.

|               | Program                                   | Reads your app from  | `app.isPackaged` |
| ------------- | ----------------------------------------- | -------------------- | ---------------- |
| From the repo | `node_modules/electron/dist/electron.exe` | the project folder   | `false`          |
| Installed     | `MapleStory Price Tracker.exe`            | `resources/app.asar` | `true`           |

## In your code

What the main process reads, runs and writes, and whether it survives packaging:

| Need                                           | Packaged                                                                          |
| ---------------------------------------------- | --------------------------------------------------------------------------------- |
| `dist/`, `electron-dist/`                      | ✓ Inside `app.asar`                                                               |
| Files the app writes (captures, icon cache, …) | ✓ All under `app.getPath('userData')`, outside the read-only asar                 |
| `powershell.exe` (window locator)              | ✓ Part of Windows                                                                 |
| `CaptureHelper.exe`                            | ✗ Was found under `app.getAppPath()`, inside the asar. Windows can't run it there |
| .NET 8 for the helper                          | ✗ The helper was built framework-dependent and needs .NET installed               |
| Tesseract's language data                      | ? Inside the asar, read by a worker thread. May need unpacking                    |
| Database                                       | ✗ `dotenv.config()` reads `.env` from the working folder and points at Docker     |

Two things were already right: everything written goes to `userData`, and paths start from the
app's own folder, not the working folder.

## The choices

- **Packager: electron-builder** (picked). NSIS `Setup.exe`, a per-user install without admin, files
  outside the asar with `extraResources`, and uploads to GitHub Releases. Electron Forge is official
  but wants to own the build, and its Squirrel installer has no wizard and odd first-run launches.
  `@electron/packager` makes only the folder, with no installer.
- **Capture helper:** ship it outside the asar, and publish it **self-contained** (picked: .NET
  inside, about +70 MB). Framework-dependent would make the friend install .NET 8. Native AOT is
  small but risky with the COM-based capture APIs.
- **Database: PGlite, in dev and installed** (picked). Postgres compiled to WebAssembly, inside the
  main process, with data under `userData`. The SQL and migrations stay the same. The raw `pg`
  queries and the one `connect()` transaction need an adapter. The rejected options: embedded real
  Postgres (+100 MB, a server process and a port to manage), SQLite (rewrites the schema,
  migrations and queries), keeping Docker (the friend installs Docker).
- **Signing:** none for now. Windows SmartScreen warns, and the friend clicks _More info → Run
  anyway_. A certificate or Azure Trusted Signing would remove that.

## Exercise

_Make the capture helper's path work both from the repo and installed._

The first try used a ternary on `app.isPackaged` (the right shape), but it had the branches swapped,
started the installed path at `__dirname` (that's `electron-dist/`, inside the asar) and kept
`out/`. The fix, in [electron/main.ts](../../electron/main.ts):

```ts
const captureHelper = new CaptureHelper(
  app.isPackaged
    ? path.join(process.resourcesPath, 'capture-helper', 'CaptureHelper.exe')
    : path.join(app.getAppPath(), 'capture-helper', 'out', 'CaptureHelper.exe'),
);
```

`process.resourcesPath` is the installed app's `resources/` folder, outside the asar.

## Remember

- Installed, your code lives in a read-only archive: write to `userData`, and ship any `.exe`
  outside it.
- Check every file the app reads, runs or writes, plus anything it expects installed (.NET, Docker).
- `cond ? a : b`: `a` is when `cond` is true. Read it back aloud before trusting it.
