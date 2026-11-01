# Plan: scan as fast as you scroll

Asked for after scanning felt slow. Written 2026-11-01. Not built yet.

## The goal

You scroll through shops at your normal speed and every row that is on screen for a moment
gets recorded. You never wait for the panel to catch up. Today the panel lags behind the
shop on screen, so you scroll, stop, and wait for it.

## Why it's slow now

One look at the game in `runScan` (`src/ScanPanel.tsx`) does these steps, one after the other:

1. **Grab:** draw the whole window onto a canvas and encode it as a PNG (`toDataURL`).
2. **Find the shop:** decode that PNG again, decode the anchor, slide the anchor over the
   *whole* frame (`matchTemplate`). This runs on the scan panel's main thread.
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
  run computation *at the same time* as other code.

OCR already runs off-thread: Tesseract.js uses 3–4 workers (`electron/ocr.ts`). What still runs
on busy threads: PNG encoding and OpenCV matching in the scan panel, and decoding, cropping,
resizing and hashing in the Electron main process, which also handles every window's IPC.

So the answer is some of both, but the biggest gains probably come from **doing less work**
and **not waiting on a timer**, not from moving the same work elsewhere. Step 1 checks that.

## Steps

1. **Measure.** Time each stage of one look (grab, find, crop, decode in main, OCR, save,
   names) and write the times to the console or the event log. Scroll a real shop at normal
   speed. The order of the next steps is a guess until these numbers exist.
2. **Look when the picture changes, not on a timer.** The capture already notices every new
   frame the window sends (`requestVideoFrameCallback` in `src/capture.ts`). Compare a cheap
   fingerprint of the shop's list area (a small downscaled sample) with the previous one and
   read only when it changed. The interval turns into a minimum gap between looks (e.g.
   100 ms) to protect the game, not a wait after each read.
3. **Stop the PNG round trips.** Pass raw pixels (`ImageData`, an `ArrayBuffer`) instead of
   data URLs. Crop to the shop once and send only the shop to the main process. Encode a PNG
   only where an image is stored (kept captures, crops of rows to fix).
4. **Find the shop where it was last time.** The shop rarely moves. Match in a small area
   around its last position first, and search the full frame only when that fails.
5. **Split the loop into a pipeline.** A *capture side* keeps looking and puts changed frames
   in a queue. A *reading side* reads and saves them, in capture order. Saving no longer holds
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
