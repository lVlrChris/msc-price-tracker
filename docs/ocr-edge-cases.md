# OCR edge cases to turn into test fixtures

Cases seen in the game that the fixtures in `test/fixtures/shops/` don't cover yet.
When one turns up during a scan with **Settings → Keep captures** on, note the time and
seller; the capture is in `%APPDATA%\ms-price-tracker\captures\session-N\`.

## Shop title hidden by the seller's equipment

Seen 2026-11-01 during a Free Market run: an item the seller wears (drawn over the shop
window) covers part of the shop's title.

**Found in session 31 (seller Meeker).** A round, animated sprite from the seller's
character sits over the start of the title bar and hides almost the whole title. OCR
reads the sprite as text, differently as it animates: `"fas"`, `"he \"` and `"a"`. That
made three visits (97, 98, 99) for one shop, each saving the same 18 listings, so those
items count three times. Captures, in `captures/session-31/`:

- `2026-11-01T14-19-31-612Z` reads `"fas"`
- `2026-11-01T14-19-33-364Z` reads `"he \"`
- `2026-11-01T14-19-34-939Z` reads `"a"`

**Fixed.** A visit now continues by seller alone (`shop-snapshots.ts`); the title only
decides when no seller name was read. Two of these captures are OCR fixtures
(`title-covered-meeker`, `title-covered-bageltoast`) that check the rows but not the
hidden title. The same split happened, more mildly, to Reiner and Chihayafuru (stray
characters after the title) and to two sellers in session 16.
The duplicates were merged on 2026-11-01: 81 repeated price records deleted, each split
shop folded into its first visit (backup: `backups/before-visit-merge-2026-11-01.dump`).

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
