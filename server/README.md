# Sync service

Passes changes between devices that run the app. What it's for and why it works this way:
[docs/sync-plan.md](../docs/sync-plan.md). The requests and their shapes:
[shared/sync.d.ts](../shared/sync.d.ts).

A package of its own, apart from the app: run these in this folder. The tests in `test/` run the app's
side of sync against the service, so they need `npm ci` in the folder above too.

```sh
npm ci
npm test
npm run check   # types
```

To run it here, with its database in this folder (PowerShell):

```powershell
$env:SETUP_CODE = 'any 16 characters or more'; $env:DATA_FILE = 'sync.db'; npm run dev
```

| Setting      | What                                                          |
| ------------ | ------------------------------------------------------------- |
| `SETUP_CODE` | What the first device needs. Required, at least 16 characters |
| `DATA_FILE`  | The SQLite database, `/data/sync.db` unless set               |
| `PORT`       | `8080` unless set                                             |

It speaks plain HTTP: run it behind something that adds HTTPS, because device keys travel with every
request.

Node runs the TypeScript files as they are, so there's no build step. The image is
`ghcr.io/lvlrchris/ms-price-tracker-sync`, published by `.github/workflows/sync-image.yml` on every
change to this folder on `main`.
