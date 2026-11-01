# OCR edge cases to turn into test fixtures

Cases seen in the game that the fixtures in `test/fixtures/shops/` don't cover yet.
When one turns up during a scan with **Settings → Keep captures** on, note the time and
seller; the capture is in `%APPDATA%\ms-price-tracker\captures\session-N\`.

## Shop title hidden by the seller's equipment

Seen 2026-11-01 during a Free Market run: an item the seller wears (drawn over the shop
window) covers part of the shop's title.

What to check with the capture:

- **The title reading.** Garbage or a partial title is likely. The title and seller
  together identify a shop visit (`shop-snapshots.ts`), so a title that reads
  differently from one capture to the next splits one visit into several, and rows
  already recorded get saved again.
- **Whether it changes between captures.** The sprite animates, so the covered part may
  move. If it does, the same shop gets several different titles.
- **The anchor match.** Not affected if the anchor is the BUY ITEM / LEAVE STORE buttons
  and the sprite only reaches the title bar; worth confirming.

Possible fixes, once a fixture shows what OCR makes of it: identify a visit by the
seller alone when the title is unreadable or low-confidence, or compare titles loosely
(a few characters' difference counts as the same shop).
