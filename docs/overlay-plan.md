# Plan: the overlay on the game window

Step 5 in [plan.md](plan.md). Written 2026-11-03.

## The idea

While you scan, a transparent window lies over the game and marks each shop row in place,
so you see on the game itself what the tracker read, without looking at the panel. It never
takes a click or a key: input goes straight through to the game, and the overlay sends none
of its own (the tracker stays read-only).

## Where the game window is

Captures give image pixels; the overlay needs screen positions. Measured with a prototype
(a stand-in window, 2026-11-03):

- The window capture the scanner uses is the window's **client area**: 544×480 for a client
  of 544×481 (the stream rounds to even sizes). So a capture pixel (x, y) is on screen at the
  client area's top-left plus (x, y).
- Electron can't ask for another app's window position, but the capture source's id carries
  the window handle (`window:<HWND>:1`), and Windows answers for a handle: `GetClientRect` +
  `ClientToScreen` for the client area, `DwmGetWindowAttribute` for the visible frame,
  `GetForegroundWindow` and `IsIconic` for whether it's in front and not minimised.
- Those are called from **one long-lived PowerShell** started with the scan: about 1 second
  to start, about 50 ms per question. No new dependency. (The alternative, the FFI library
  koffi, downloads or builds a native binary at install time, which this project would have
  to approve and later package.)
- The real game might be captured with its frame. The app compares the capture's size with
  the client area and the frame, and uses whichever matches.
- Screen positions from Windows are physical pixels; the overlay window is placed in
  Electron's DIPs, converted with `screen.screenToDipRect`. Only tested at 100% scaling.

## What it shows

Only what needs a look (chosen 2026-11-03): nothing on rows read fine, a question mark on an
unsure reading (a shaky price, or a name with no item known yet), and the deals: the cheap arrow and the watched bell. Covered rows get no mark: you
can see the tooltip or cursor over them yourself, and they're read once it moves.

The overlay hides when the game is minimised, not in front (another window covers it, so
marks would land on that window), or no shop is open.

## Steps

1. **Done: window locator** (`electron/game/window-locator.ts`): the PowerShell helper, started and
   stopped with the scan, and `locate(handle)` → client area, frame, in front, minimised.
   The parsing is a pure function with tests.
2. **Done: overlay window** (`electron/app/overlay.ts`, `src/Overlay.tsx`): transparent, frameless, click-through
   (`setIgnoreMouseEvents`), always on top, not focusable, not in the taskbar. It follows the
   game window (asked about 4 times a second while scanning) and hides as above.
   Checked on a stand-in window: boxes land on the pixels they were sent for, follow a move,
   and hide while another app's window is in front or the game is minimised. In front means
   the game or one of the tracker's own windows (clicking the scan panel keeps the marks).
3. **Done: marks**: the scan panel sends each reading's row boxes in capture pixels with their
   marks; the overlay maps them to its own pixels and draws them. Design with the impeccable
   skill (it's on the game: small, legible on MapleStory's pale shop window, no colour that
   fights the game). Done: the scan panel sends rows by slot with their marks and the shop's
   layout origin; the main process turns slots into price-line boxes with shop-layout.ts (the
   same table OCR reads by), and the overlay draws 20px dark badges at each line's right end
   (DESIGN.md, Overlay). Checked end to end on a stand-in window showing a shop fixture: the
   cheap, at-target and watched badges land on their rows.
4. **In the backlog: calibration through the overlay** (wireframe setup step 2), parked
   2026-11-03 and kept 2026-12-12: drag the boxes at the game's real size instead of on the
   shrunken capture in setup. Nothing is built. The idea:
   - Show an opaque still of the capture exactly over the game, not a see-through overlay on
     the live game. The anchor box is dragged over BUY ITEM and LEAVE STORE, so a click leaking
     through would reach the game. A still also works with the main window over the game, and
     the shop can close while you draw, since the boxes are cut from that same frame.
   - The overlay then takes the mouse only while drawing, and stays unfocusable. Reuse
     `RegionSelector` filling the window, placed at the capture's rectangle.
   - A "Draw on the game" button in setup; the overlay has its own Cancel, because it can
     cover the main window. Drawing on the capture in setup stays as the fallback.
   - Close the overlay when the main window closes, or it keeps the app running.

## Open questions

- Does the real game's capture match its client area like the stand-in's? Step 1 logs both
  rectangles and the capture size on the first scan, to check.
