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

## Seller names misread

Seen 2026-11-01 in sessions 32–34 (about 45 shops): 12 seller names read wrong. Each
reads the same in every capture of its shop, so visits don't split, but the wrong name
is stored, and a seller read differently another day counts as two sellers.

- Leading `x` dropped: xSpring → `"Spring"`, xAnbu → `"Anhu"`
- Digit read as a letter: youknow69 → `"youknowB9"`, Aegon1st → `"Aegonist"`
- Letter added: Souless → `"Soulless"`, LeChrisMage → `"LeChrishMage"`,
  KarmaClutch → `"KarmacClutch"`, Phantomooo → `"Phantormooo"`
- Wrong letter: Niri → `"Miri"`, GimeDemFries → `"SimeDempFries"`, ProFM → `"ProFm"`,
  Bonobono → `"Bonohono"`
- MadamYumYum is wider than the name plate, so its `M` is cut off: `"fadamyYumyun"`.
  Not a fixture; no OCR setting can read a letter that isn't shown.

**Fixtures, failing until fixed:** `seller-xspring`, `seller-niri`, `seller-souless`,
`seller-youknow69`. The Souless shop also has two row misreads (`"Sahretooth"`,
`"Aguamarine Ore"`).

Tesseract settings don't help: on these 64 plates the threshold (130, 170, 210), margin,
scale (×1 to ×8, smooth or nearest-neighbour), a letters-and-digits whitelist and
single-word mode all read at most 48 right, as today. The threshold making no
difference shows the name font is a crisp pixel font: every letter is the same pixels
each time. Cutting a name into letters at empty columns and looking each up in a table
learned from checked names read 40 of the 64 right with the name itself left out of the
table, and none wrong; the other 24 had a letter the table lacked. Touching letters
(`zz`, `ft`, `ry`) and sprites over the plate need handling.

## Tooltip titles that don't match their row

Seen 2026-11-01 in session 34. **Fixed**, and the fixtures pass.

- **The box was measured too narrow** in most frames: of 278 tooltips in sessions 31–34,
  only about 75 came out at a real width, so titles were cut to `"P"`, `"Glov"`,
  `"Earrir"`. Its edges were found along lines 19–21 of the box, which the title's
  descenders (`y`, `g`, `(+5)`) reach. Now lines 24–26, and the walk stops at the
  box's light border line, so dark text outside the box can't carry it further. Over the
  dark game world that line barely shows and the box can still come out too wide;
  something bright out there then adds junk after the title (`"… Intermediate —"`).
- **The title crop cut the descenders off** (13 px tall): `"Earrinas"`, `"Dadadaer"`,
  `"Pet Eauip"`. Now 16 px.

- **Enhanced items have an orange title** ending in the enhancement, e.g.
  `Cat's Eye (+5)`. `isolateWhiteText` keeps only pixels with all three channels above
  `TOOLTIP_TITLE_MIN`, and orange has little blue, so almost nothing is left: OCR reads
  `"oo"`. Read right, the `(+5)` would still stop it matching the row `Cat's Eye`. Now
  blue isn't checked for titles, and `withoutEnhancement` drops the level before a title
  is compared with names.
  Fixtures: `tooltip-orange-title`, with `enhanced-item-before-hover` before it as a
  hover sequence.
- **A short misread**: `Sailor Hat` read as `"sail"`: the box measured too narrow.
  Fixture: `tooltip-sailor-hat` (the same frame also misreads the seller Niri).

Still open: the cursor over the start of the title adds a stray letter or two
(`"I Topwear DEF Scroll: Greater"`), and an item tagged with its owner's name shows
that in orange as its first line (`"Jungki's"`).
