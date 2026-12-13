# Learning plan

A guide to the technologies this app is built with, taught from its own code. Lessons happen
when the work touches a topic, or when you ask with `/lesson`.

## How it works

- **The work touches a `not started` or `queued` topic:** Claude asks "lesson now, or later?"
  Now means the lesson comes before the code. Later marks the topic `queued`.
- **The work touches a `done` topic:** Claude builds it and adds a one-line reminder with a link.
- **The topic isn't listed:** Claude builds it, with no lesson or exercise. New terms still get
  defined, and design and architecture choices are still explained.
- **`/lesson`** starts the next lesson. **`/lesson R9`** starts a specific one, and on a `done`
  topic writes it up again from the current code.

Each lesson is saved in this folder, so you can reread it. The Lesson column links to it.
"Chat" means the topic was taught before this plan existed, so there's no saved lesson yet.

**Needs** lists the topics to know first. **Not in the code yet** means the app doesn't use it,
so the lesson waits until something does, or until you ask for it.

## Suggested path

Mostly the next lessons that pay off in the code you're working on now:

M1 → M2 → M3 → M4 → R9 → R8 → R10 → R12 → R13 → T5 → T4 → E7 → E8 → B2 → B3

## Electron

| ID  | Topic                                                | Status      | Needs  | In your code                                      | Lesson                                        |
| --- | ---------------------------------------------------- | ----------- | ------ | ------------------------------------------------- | --------------------------------------------- |
| E1  | Main, renderer and preload                           | done        |        | `electron/main.ts`, `electron/preload.cts`        | Chat, Lesson 1                                |
| E2  | IPC requests: invoke and handle                      | done        | E1     | `electron/preload.cts`, `electron/main.ts`        | Chat, Lesson 1                                |
| E3  | Checking what arrives over IPC                       | done        | E2, T2 | `electron/game/captures.ts`                       | Chat, Lessons 4 and 9                         |
| E4  | Messages from main to a window: send and subscribe   | done        | E2     | `electron/app/overlay.ts`, `electron/preload.cts` | Chat, 2026-11-01                              |
| E5  | Capturing the screen with desktopCapturer            | done        | E1     | `electron/game/capture.ts`                        | Chat, Lesson 5                                |
| E6  | App lifecycle: starting, a single instance, quitting | not started | E1     | `electron/main.ts`                                |                                               |
| E7  | Several windows from one app                         | done        | E1     | `electron/app/scan-window.ts`, `src/main.tsx`     | [Lesson](e7-several-windows.md)               |
| E8  | Overlay windows: transparent, click-through, on top  | done        | E7     | `electron/app/overlay.ts`, `electron/main.ts`     | [Lesson](e8-overlay-and-frameless-windows.md) |
| E9  | Custom protocols: how item icons are served          | not started | E1     | `electron/main.ts`                                |                                               |
| E10 | Content-Security-Policy                              | not started | E1     | `index.html`                                      |                                               |
| E11 | Packaging a Windows installer                        | done        | B6     | `electron-builder.yml`, `electron/main.ts`        | [Lesson](e11-packaging-an-installer.md)       |

## React

| ID  | Topic                                          | Status      | Needs   | In your code                                                     | Lesson                                     |
| --- | ---------------------------------------------- | ----------- | ------- | ---------------------------------------------------------------- | ------------------------------------------ |
| R1  | Components, JSX and conditional rendering      | done        |         | `src/scan/SessionsPanel.tsx`                                     | Chat, 2026-10-25                           |
| R2  | useState: memory that redraws                  | done        | R1      | `src/Overlay.tsx`                                                | Chat, 2026-10-25                           |
| R3  | Props: data down, events up                    | done        | R2      | `src/game/RegionSelector.tsx`                                    | Chat, Lesson 6                             |
| R4  | Lifting state up                               | done        | R3      | `src/prices/PricesView.tsx`                                      | Chat, 2026-11-01                           |
| R5  | Controlled inputs                              | done        | R2      | `src/prices/ItemCard.tsx`                                        | Chat, 2026-10-26                           |
| R6  | useRef: values that survive a redraw           | done        | R2      | `src/scan/ScanPanel.tsx`                                         | Chat, Lesson 12                            |
| R7  | Stale closures and functional updates          | done        | R6      | `src/scan/ScanPanel.tsx`                                         | Chat, Lesson 12                            |
| R8  | Lists and keys                                 | done        | R1      | `src/Overlay.tsx`, `src/scan/ScanPanel.tsx`                      | [Lesson](r8-lists-and-keys.md)             |
| R9  | useEffect: when it runs, dependencies, cleanup | done        | R2      | `src/Overlay.tsx`, `src/prices/ItemCard.tsx`                     | [Lesson](r9-use-effect.md)                 |
| R10 | StrictMode: why effects run twice in dev       | not started | R9      | `src/main.tsx`                                                   |                                            |
| R11 | useEffectEvent                                 | not started | R9      | `src/game/ScanSetup.tsx`                                         |                                            |
| R12 | Custom hooks                                   | queued      | R9      | `src/ui/use-width.ts`, `src/inventory/use-inventory-overview.ts` |                                            |
| R13 | useMemo and useCallback                        | done        | R9      | `src/prices/PricesView.tsx`, `src/prices/PriceChart.tsx`         | [Lesson](r13-use-memo-and-use-callback.md) |
| R14 | Splitting a large component                    | queued      | R3, R12 | `src/scan/ScanPanel.tsx`                                         |                                            |
| R15 | Context: sharing state without passing props   | not started | R4      | Not in the code yet                                              |                                            |
| R16 | useReducer                                     | done        | R2      | `src/crafting/craft-plan.ts`, `src/crafting/CraftingView.tsx`    | [Lesson](r16-use-reducer.md)               |

## TypeScript

Advanced topics only, since the basics are already comfortable.

| ID  | Topic                                        | Status      | Needs  | In your code                                                  | Lesson                               |
| --- | -------------------------------------------- | ----------- | ------ | ------------------------------------------------------------- | ------------------------------------ |
| T1  | Narrowing                                    | done        |        | `src/prices/PricesView.tsx`                                   | Chat, 2026-11-01                     |
| T2  | Type guards: `value is X`                    | done        | T1     | `electron/game/captures.ts`                                   | Chat, Lesson 9                       |
| T3  | Overriding TypeScript, and keeping it narrow | done        |        | `src/vision/template-match.ts`                                | Chat, Lessons 5 and 7                |
| T4  | Generics                                     | queued      |        | `electron/scan/listings.ts` (`pickNewRows`)                   |                                      |
| T5  | Discriminated unions                         | done        | T1     | `electron/reading/icon-matching.ts`, `src/prices/headline.ts` | [Lesson](t5-discriminated-unions.md) |
| T6  | Utility types: Pick, Partial, Omit, Record   | not started | T4     | `electron/scan/listings.ts`, `electron/app/window-bounds.ts`  |                                      |
| T7  | `as const` and literal types                 | not started |        | `src/prices/PriceChart.tsx`, `electron/main.ts`               |                                      |
| T8  | `satisfies`                                  | not started | T7     | `electron/main.ts`                                            |                                      |
| T9  | Types from values: typeof, keyof, Parameters | not started | T4     | `electron/main.ts` (`handleDb`), `src/vision/opencv.ts`       |                                      |
| T10 | Typing React: events, refs, children         | not started | T4, R3 | `src/game/RegionSelector.tsx`                                 |                                      |
| T11 | Declaration files and global types           | not started |        | `src/shell-api.d.ts`, `shared/types.d.ts`                     |                                      |

## Testing with Vitest

| ID  | Topic                                         | Status      | Needs  | In your code                                                                     | Lesson                                          |
| --- | --------------------------------------------- | ----------- | ------ | -------------------------------------------------------------------------------- | ----------------------------------------------- |
| V1  | Test anatomy: describe, it, expect            | done        |        | `electron/scan/listings.test.ts`                                                 | Chat, Lesson 15                                 |
| V2  | One test, many inputs: `it.each`              | done        | V1     | `electron/reading/pixels.test.ts`                                                | Chat, Lesson 16                                 |
| V3  | Fixtures                                      | done        | V1     | `test/fixtures/`                                                                 | Chat, Lesson 16                                 |
| V4  | Unit tests and integration tests              | done        | V1     | `test/ocr-check.mjs`                                                             | Chat, Lesson 17                                 |
| V5  | What to test: keeping logic out of components | done        | V1, R1 | `src/prices/verdict.ts`, `electron/scan/shop-visit.ts`                           | [Lesson](v5-keeping-logic-out-of-components.md) |
| V6  | Writing the test first                        | not started | V1     | `electron/scan/watch-match.test.ts`                                              |                                                 |
| V7  | Fakes and mocks: `vi.fn`, `vi.mock`           | done        | V1     | `electron/catalog/item-icons.test.ts`, `electron/catalog/maplestory-api.test.ts` | [Lesson](v7-fakes-and-mocks.md)                 |
| V8  | Testing React components                      | not started | V5, R9 | Not in the code yet                                                              |                                                 |

## Vite and build tooling

| ID  | Topic                                                    | Status      | Needs   | In your code                                           | Lesson                           |
| --- | -------------------------------------------------------- | ----------- | ------- | ------------------------------------------------------ | -------------------------------- |
| B1  | ES modules and CommonJS: why preload is `.cts`           | done        |         | `electron/preload.cts`                                 | Chat, 2026-10-25                 |
| B2  | What Vite does: dev server and build                     | done        |         | `vite.config.ts`, `package.json`, `electron/main.ts`   | [Lesson](b2-what-vite-does.md)   |
| B3  | What happens when you save: hot reload and restarts      | not started | B2      | `package.json` (the `dev` script)                      |                                  |
| B4  | Vite config and plugins                                  | not started | B2, E10 | `vite.config.ts` (`devCsp`)                            |                                  |
| B5  | Vite-only features: `import.meta.glob`, lazy imports     | not started | B2      | `src/watchlist/watch-sound.ts`, `src/vision/opencv.ts` |                                  |
| B6  | The production build: `dist`, `electron-dist`, `file://` | done        | B2      | `vite.config.ts`, `package.json`, `electron/main.ts`   | [Lesson](b6-production-build.md) |
| B7  | Why there are several tsconfig files                     | not started |         | `tsconfig.json`, `tsconfig.electron.json`              |                                  |

## Frontend motion

Animations in CSS and React, added 2026-11-08. The work using them is in
[docs/motion-plan.md](../motion-plan.md).

| ID  | Topic                                                  | Status      | Needs  | In your code                                                     | Lesson                                    |
| --- | ------------------------------------------------------ | ----------- | ------ | ---------------------------------------------------------------- | ----------------------------------------- |
| M1  | Transitions and keyframes, timing and easing           | done        |        | `src/App.css` (buttons, `drawer-in`, `live`)                     | [Lesson](m1-transitions-and-keyframes.md) |
| M2  | Entering and leaving in React: why exits are hard      | queued      | M1, R1 | `src/prices/ItemCard.tsx` (the drawer), `src/scan/ScanPanel.tsx` |                                           |
| M3  | What's cheap to animate: transform, opacity and layout | queued      | M1     | `src/App.css` (`.scan-where`)                                    |                                           |
| M4  | Reduced motion                                         | queued      | M1     | `src/App.css` (`prefers-reduced-motion`)                         |                                           |
| M5  | Motion from script: the Web Animations API             | not started | M2     | Not in the code yet                                              |                                           |

## Not on this plan

Drizzle and Postgres, OCR and OpenCV, and Docker: Claude just builds these. The older lessons on
them (migrations, template matching, OCR) stay in the old chats.
