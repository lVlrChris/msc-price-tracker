# Plan: scan as fast as you scroll

Asked for after scanning felt slow. Written 2026-11-01. Built the same day: steps 1–4,
in the order the measurements gave, plus continuous scanning instead of an interval.

## Result

One look while scrolling a shop, median ms, measured with `performance.now()` per stage:

| Stage             | Before   | After   | What changed                                                              |
| ----------------- | -------- | ------- | ------------------------------------------------------------------------- |
| grab              | 115      | 31      | Raw pixels (`getImageData`) instead of a PNG of the whole window          |
| find              | 280      | 1       | Search around the last spot first; the anchor decoded once                |
| crop              | 8        | 1       | Raw pixels                                                                |
| read              | 85       | 10      | Only the shop sent to main, as pixels; known rows come from the OCR cache |
| save              | 25       | 19      |                                                                           |
| **one look**      | **~500** | **~60** |                                                                           |
| **between looks** | **~700** | **~71** | No wait after the work: the next look starts at the game's next frame     |

So about 14 looks a second instead of 1.4. Reading quality didn't drop (no more unparsed or
low-confidence rows than before), so frames caught mid-scroll don't seem to be a problem.

What was built:

- **Continuous scanning.** After a look, the loop waits for the game's next frame
  (`requestVideoFrameCallback`), not a timer. The "Look every" setting is gone. An
  unchanged shop costs a few ms: its pixels are compared and reading is skipped. With
  no shop on screen it searches once a second, because a full-frame search is slow.
- **Raw pixels end to end.** `RgbaImage` between processes; main swaps R and B for
  NativeImage (`electron/game/rgba-image.ts`). OCR gets the shop plus 100 px right and below,
  for tooltips that open past its edge. `npm run test:ocr` reads the fixtures through
  the same RGBA path.
- **Find near the last spot.** `findShop(frame, template, near)` tries the anchor's old
  spot ± 32 px, then the whole frame.
- **Snapshots only with new rows.** With every changed frame saved, empty snapshots
  went from 0.07 to 7 a second. A save that records nothing new now inserts nothing;
  the data bar's "last scan" comes from `shop_visits.last_seen_at`.

Not needed for now: the pipeline (step 5), Web Workers (step 6) and a "reading behind"
indicator (step 7). Reading no longer holds the scan up. Measure again if the inventory
or minimap detection makes a look much slower.

**2026-11-08: shop-row icons slow reading down again.** Matching a new row's icon takes about
280 ms, and `readShop` waits for it. Moving it to the background was dropped on 2026-12-12; the
numbers and options are in
[inventory-plan.md](inventory-plan.md#to-explore-should-this-run-in-the-background-dropped-2026-12-12).

The rest of this file is the plan as written before building.

## The goal

You scroll through shops at your normal speed and every row that is on screen for a moment
gets recorded. You never wait for the panel to catch up. Today the panel lags behind the
shop on screen, so you scroll, stop, and wait for it.

## Why it's slow now

One look at the game in `runScan` (`src/scan/ScanPanel.tsx`) does these steps, one after the other:

1. **Grab:** draw the whole window onto a canvas and encode it as a PNG (`toDataURL`).
2. **Find the shop:** decode that PNG again, decode the anchor, slide the anchor over the
   _whole_ frame (`matchTemplate`). This runs on the scan panel's main thread.
3. **Crop:** decode the frame once more, crop the shop, encode it as a PNG.
4. **Read:** send the full-frame PNG (megabytes of text) to the main process, which decodes
   it yet again, then runs OCR on every row it hasn't read before.
5. **Save and names:** two database round trips (`saveShop`, `resolveNames`).
6. **Wait** the interval: 2 s by default.

Three things add up:

- **The wait comes after the work.** With the default 2 s plus about 1 s of work, the scan
  looks once every ~3 s. A row that's on screen for less than that is never seen. The
  quickest test, before any code changes: set the interval to 0.2 s in Settings.
- **Every step waits for the one before.** While OCR runs, nothing looks at the game.
- **The same frame is encoded and decoded as PNG four or five times.** PNG compression of a
  full window is real work, and it happens on threads that also run the UI.

## Async or threads?

They solve different problems.

- **Async** (`await`, promises) means "don't sit idle while waiting for something else": the
  database, an IPC reply, a Tesseract worker. It doesn't make computation faster. JavaScript
  runs one piece of code at a time per thread, so `matchTemplate`, PNG encoding and hashing
  still block that thread while they run.
- **Threads** (Web Workers in the renderer, `worker_threads` or a utility process in main)
  run computation _at the same time_ as other code.

OCR already runs off-thread: Tesseract.js uses 3–4 workers (`electron/reading/ocr.ts`). What still runs
on busy threads: PNG encoding and OpenCV matching in the scan panel, and decoding, cropping,
resizing and hashing in the Electron main process, which also handles every window's IPC.

So the answer is some of both, but the biggest gains probably come from **doing less work**
and **not waiting on a timer**, not from moving the same work elsewhere. Step 1 checks that.

## Steps

1. **Measure.** Time each stage of one look (grab, find, crop, decode in main, OCR, save,
   names) and write the times to the console or the event log. Scroll a real shop at normal
   speed. The order of the next steps is a guess until these numbers exist.
2. **Look when the picture changes, not on a timer.** The capture already notices every new
   frame the window sends (`requestVideoFrameCallback` in `src/game/capture.ts`). Compare a cheap
   fingerprint of the shop's list area (a small downscaled sample) with the previous one and
   read only when it changed. The interval turns into a minimum gap between looks (e.g.
   100 ms) to protect the game, not a wait after each read.
3. **Stop the PNG round trips.** Pass raw pixels (`ImageData`, an `ArrayBuffer`) instead of
   data URLs. Crop to the shop once and send only the shop to the main process. Encode a PNG
   only where an image is stored (kept captures, crops of rows to fix).
4. **Find the shop where it was last time.** The shop rarely moves. Match in a small area
   around its last position first, and search the full frame only when that fails.
5. **Split the loop into a pipeline.** A _capture side_ keeps looking and puts changed frames
   in a queue. A _reading side_ reads and saves them, in capture order. Saving no longer holds
   up the next read. Scrolling moves rows by whole slots and the OCR cache makes known rows
   free, so a queued frame usually costs only the one or two rows that are new.
   - Keep the queue bounded (e.g. 20 frames). When it's full, drop frames and log it, so
     falling behind is visible instead of silent.
6. **Move CPU work off busy threads where step 1 shows it matters:** OpenCV matching into a
   Web Worker, image decoding and cropping in main into a worker thread.
7. **Show whether the scan keeps up.** In the panel: "reading behind (6)" while the queue
   fills, so you know when you're scrolling faster than it can read.

## The tricky parts

- **Order matters.** Shop visits, the hovered-row tracking (`slotRows`) and duplicate
  skipping all assume captures arrive in time order. The pipeline must save in capture order
  even when reads finish out of order.
- **Frames caught mid-scroll.** If the list animates while scrolling, a fast scan may catch
  rows halfway between slots. Check with captures from fast scrolling. If it happens, the
  pixel checks must reject frames whose rows don't line up with the slots.
- **The game's frame rate.** More looks per second means more CPU. Keep a core free (as
  `WORKER_COUNT` does) and watch the game for stutter at each step.
