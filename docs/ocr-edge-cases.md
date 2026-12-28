# OCR edge cases to turn into test fixtures

Cases seen in the game that the fixtures in `test/fixtures/shops/` don't cover yet.
When one turns up during a scan with **Settings → Developer → Collect test frames** on, note the time and
seller; kept frames are in `%APPDATA%\ms-price-tracker\captures\session-N\`, but only now and
then, so the one you saw may not be there. `npm run fixture` turns kept frames into fixtures.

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

Seen 2026-11-01 in sessions 32–34 (about 45 shops): 12 seller names read wrong.

- Leading `x` dropped: xSpring → `"Spring"`, xAnbu → `"Anhu"`
- Digit read as a letter: youknow69 → `"youknowB9"`, Aegon1st → `"Aegonist"`
- Letter added: Souless → `"Soulless"`, LeChrisMage → `"LeChrishMage"`,
  KarmaClutch → `"KarmacClutch"`, Phantomooo → `"Phantormooo"`
- Wrong letter: Niri → `"Miri"`, GimeDemFries → `"SimeDempFries"`, ProFM → `"ProFm"`,
  Bonobono → `"Bonohono"`
- MadamYumYum is wider than the name plate, so its `M` is cut off: `"fadamyYumyun"`.

**Accepted: what matters is that a seller reads the same every time.** Visits continue by
seller, and seller counts compare names, so a consistent misread does no harm; only the
name shown is wrong. And readings are consistent: over all 933 captures of sessions
31–34 (89 shop visits), no visit's seller read differently from one capture to the next.
Tesseract gives the same text for the same pixels, and a name plate rarely changes: only
Tzuwie (an animated sprite), DoomScroll and Elevenses (something drawn at the plate's
edge) showed more than one plate image, and each still read one name.

The fixtures test exactly that. `seller-xspring`, `seller-niri`, `seller-souless` and
`seller-youknow69` hold today's reading, with the screen's text in `sellerOnScreen` (and
a row's `nameOnScreen` for Souless's `"Sahretooth"` and `"Aguamarine Ore"`). The
`same-seller-*` captures are those changing plates, and `npm run test:ocr` checks that
all fixtures showing one seller read the same name. An OCR change that renames sellers
fails these, which matters because it would split every renamed seller from the records
already stored.

Tried to read them right, with Tesseract only, on 64 checked plates (47 read right):
the threshold (130, 170, 210), margin, scale (×1 to ×8, smooth or nearest-neighbour), a
letters-and-digits whitelist, single-word and raw-line modes, dictionaries off, the
`4.0.0` model and the legacy engine all read 47 to 49 at best. Drawing the 1 px strokes
1 px wider read 54, but renamed 13 sellers, read pixie as `"ppde"`, and read Tzuwie's
animated plate differently between frames, so it wasn't used. Training Tesseract on the
game's font is what would be left.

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

## Stray characters after a name

Seen 2026-11-04 as `"Two-handed Blunt Weap... |"` in Prices. **Fixed.**

The name crop ran to x = 61, but `rowIsCovered` checks lines only up to x = 58. A tooltip's
left edge or the cursor between the two left the row counted as uncovered, and got into
the crop. That did three things:

- OCR read it as a stray character: mostly `|`, also `:`, `;`, `{`, or a letter or digit
  (`"Slime Bubble 4"`, `"Leaf p"`).
- The name no longer matched the listing's clean reading, so one listing was saved twice.
  A cut-off name also stopped counting as cut off, so it couldn't match an item.
- The dark pixels made a sold-out row look unsold: `isSoldOut` wants no dark pixel at all.

Names now stop at x = 57 (`ROWS.nameWidth`). The longest name in 4,554 rows ends at 54.
Prices keep the wider crop: their parser ignores what follows "mesos", and the overlay
marks use its width. Fixtures: `tooltip-edge-over-sold-rows`, `cursor-sprite-over-sold-row`.

The saved records were cleaned on 2026-11-04 (backup:
`backups/before-stray-char-cleanup-2026-11-04.dump`). 134 duplicates of a clean record in
the same visit were excluded, all with `excluded_at = '2026-11-04 00:47:03.603951+00'`, 17
clean records took over the tooltip's item from their duplicate, and 6 records with no clean
twin were renamed. `Chery Layered T` was left alone: its `T` belongs to the name.
