// Integration test: reads every shop fixture with the app's real OCR pipeline
// (Electron images + Tesseract) and compares the result with expected.json.
// Run with `npm run test:ocr`. Exits with code 1 if any reading differs.
//
// expected.json holds what OCR reads, checked by eye. Where that differs from the screen
// (a seller "Niri" read as "Miri"), the reading stays as it is, and the screen's text is
// noted in `titleOnScreen`, `sellerOnScreen` or a row's `nameOnScreen`. A consistent misread is harmless:
// visits and seller counts only need the same seller read the same way every time. So
// these readings also catch an OCR change that would rename sellers already stored.
import { app, nativeImage } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { hoveredListing, rememberRows } from '../electron-dist/scan/hovered-listing.js';
import { readMapBar, readMapLines, readShop } from '../electron-dist/reading/ocr.js';
import { toNativeImage } from '../electron-dist/game/rgba-image.js';

const fixtures = path.join(import.meta.dirname, 'fixtures', 'shops');
const { origin, shops } = JSON.parse(fs.readFileSync(path.join(fixtures, 'expected.json'), 'utf8'));

// Only the fields that matter; OCR confidence varies slightly and isn't part of the result.
function summarize(reading) {
  return {
    title: reading.title,
    seller: reading.seller,
    coveredSlots: reading.coveredSlots,
    tooltip: reading.tooltip,
    rows: reading.rows.map(({ slot, name, bundle, price, soldOut }) => ({
      slot,
      name,
      bundle,
      price,
      soldOut,
    })),
  };
}

// Only the differences, one per line, so a failure points straight at the problem.
// A field the fixture leaves out isn't checked (e.g. a title hidden under a sprite, or
// the rows of a capture that's only here for its seller).
function differences(expected, actual) {
  const lines = [];
  for (const field of ['title', 'seller', 'coveredSlots', 'tooltip']) {
    if (field in expected && !isDeepStrictEqual(expected[field], actual[field])) {
      lines.push(
        `${field}: expected ${JSON.stringify(expected[field])}, got ${JSON.stringify(actual[field])}`,
      );
    }
  }
  if (!expected.rows) return lines;
  const wanted = expected.rows.map(({ nameOnScreen, ...row }) => row);
  const slots = new Set([...wanted, ...actual.rows].map((row) => row.slot));
  for (const slot of [...slots].sort()) {
    const want = wanted.find((row) => row.slot === slot);
    const got = actual.rows.find((row) => row.slot === slot);
    if (!isDeepStrictEqual(want, got)) {
      lines.push(
        `row ${slot + 1}: expected ${JSON.stringify(want ?? 'nothing')}, got ${JSON.stringify(got ?? 'nothing')}`,
      );
    }
  }
  return lines;
}

// Captures of one shop in the order you'd take them: rows first seen uncovered, then
// hovered one after another. Each tooltip must land on the listing it belongs to,
// which the frame showing it hides. Each sequence is one shop visit.
const HOVER_SEQUENCES = [
  [
    ['cursor-touches-row-6', null], // its hovered slot 5 hasn't been read yet: no answer
    ['tooltip-rows-2-5', 'Overall Armor DEX Scroll...'],
    ['tooltip-rows-3-6', 'Gloves Accuracy Scroll: G...'],
    ['tooltip-bottom-row', 'Jr. Necki Skin'],
  ],
  [
    ['enhanced-item-before-hover', null],
    ['tooltip-orange-title', "Cat's Eye"], // an enhanced item's title is orange and ends in "(+5)"
  ],
  [['tooltip-sailor-hat', 'Sailor Hat']],
];

// Minimap crops (test/fixtures/location/expected.json), with where the title label is and the
// width of the panel's name in each. Both reads of the name have to come out right: a second
// read that differs leaves the room number out. A street of null isn't checked.
const locations = path.join(import.meta.dirname, 'fixtures', 'location');
const { minimaps, bars } = JSON.parse(
  fs.readFileSync(path.join(locations, 'expected.json'), 'utf8'),
);
const NAME_FROM_TITLE = { x: 43, y: 21, height: 29 }; // src/vision/place-reading.ts MINIMAP

async function checkMinimaps() {
  let failures = 0;
  for (const [name, { title, nameWidth, street: wantStreet, name: want }] of Object.entries(
    minimaps,
  )) {
    if (nameWidth === null) continue; // the small size, which shows no name
    const image = nativeImage.createFromPath(path.join(locations, `${name}.png`));
    const crop = image.crop({
      x: title.x + NAME_FROM_TITLE.x,
      y: title.y + NAME_FROM_TITLE.y,
      width: nameWidth,
      height: NAME_FROM_TITLE.height,
    });
    const { street, name: line, check } = await readMapLines(toNativeImage(asRgba(crop)));
    const got = [wantStreet === null ? null : street.text, line.text, check.text];
    if (isDeepStrictEqual(got, [wantStreet, want, want])) {
      console.log(`  ok    ${name}: ${want} (${Math.round(line.confidence)})`);
    } else {
      failures++;
      console.log(`  FAIL  ${name}: expected ${want}, got ${JSON.stringify(got)}`);
    }
  }
  // The minimized minimap: one line, left of its buttons (src/vision/place-reading.ts BAR).
  for (const [name, { buttons, nameWidth, street: wantStreet, name: want }] of Object.entries(
    bars,
  )) {
    const image = nativeImage.createFromPath(path.join(locations, `${name}.png`));
    const crop = image.crop({
      x: buttons.x + 4 - nameWidth,
      y: buttons.y + 3,
      width: nameWidth,
      height: 14,
    });
    const { street, name: line, check } = await readMapBar(toNativeImage(asRgba(crop)));
    const got = [street.text, line.text, check.text];
    if (isDeepStrictEqual(got, [wantStreet, want, want])) {
      console.log(`  ok    ${name}: ${wantStreet} : ${want} (${Math.round(line.confidence)})`);
    } else {
      failures++;
      console.log(`  FAIL  ${name}: expected ${wantStreet} : ${want}, got ${JSON.stringify(got)}`);
    }
  }
  return failures;
}

// The pixels as the scan panel sends them: R, G, B, A, like a canvas. NativeImage gives
// B, G, R, A, so swapping here and back in toNativeImage also checks that swap.
function asRgba(image) {
  const data = image.toBitmap();
  for (let i = 0; i < data.length; i += 4) [data[i], data[i + 2]] = [data[i + 2], data[i]];
  return { ...image.getSize(), data };
}

// Fixtures cut from a different calibration carry their own layout origin.
function read(name) {
  const image = nativeImage.createFromPath(path.join(fixtures, `${name}.png`));
  return readShop(toNativeImage(asRgba(image)), shops[name]?.origin ?? origin);
}

async function checkHoverSequences() {
  let failures = 0;
  for (const sequence of HOVER_SEQUENCES) failures += await checkHoverSequence(sequence);
  return failures;
}

async function checkHoverSequence(sequence) {
  let memory = new Map(); // each slot's row, as the shop visit remembers them
  let failures = 0;
  for (const [name, want] of sequence) {
    const reading = await read(name);
    memory = rememberRows(memory, reading.rows);
    const got = reading.tooltip ? (hoveredListing(reading.tooltip, memory)?.name ?? null) : null;
    if (got === want) {
      console.log(`  ok    hover ${name}: ${got ?? 'no answer'}`);
    } else {
      failures++;
      console.log(
        `  FAIL  hover ${name}: expected ${JSON.stringify(want)}, got ${JSON.stringify(got)}`,
      );
    }
  }
  return failures;
}

// Fixtures showing the same seller must all read the same name, whatever is drawn near
// the label (a sprite, the cursor) or however the layout was calibrated.
function checkSameSeller(sellers) {
  const byScreen = new Map();
  for (const [name, expected] of Object.entries(shops)) {
    const onScreen = expected.sellerOnScreen ?? expected.seller;
    byScreen.set(onScreen, [...(byScreen.get(onScreen) ?? []), name]);
  }
  let failures = 0;
  for (const [onScreen, names] of byScreen) {
    if (names.length < 2) continue;
    const readings = new Set(names.map((name) => sellers.get(name)));
    if (readings.size === 1) {
      console.log(`  ok    seller ${onScreen}: ${names.length} captures read ${[...readings][0]}`);
    } else {
      failures++;
      const each = names.map((name) => `${name}: ${sellers.get(name)}`).join(', ');
      console.log(`  FAIL  seller ${onScreen} reads differently: ${each}`);
    }
  }
  return failures;
}

// Your own shop after its first sale, with the Sold Items window open beside it. Not in
// expected.json: its rows are like any shop's, and only the greyed-out one matters here.
async function checkSoldItems() {
  const image = nativeImage.createFromPath(
    path.join(import.meta.dirname, 'fixtures', 'own-shop', 'sold-items.png'),
  );
  const { rows, soldItems } = await readShop(toNativeImage(asRgba(image)), {
    x: 148,
    y: 65,
  });
  const got = { soldItems, sold: rows.filter((row) => row.soldOut).map((row) => row.price) };
  const want = {
    soldItems: {
      entries: [{ name: 'One-Handed Sword Attack...', buyer: 'Along123', count: 1 }],
      totals: { sales: 3999, received: 3880 },
    },
    sold: [3999],
  };
  if (isDeepStrictEqual(got, want)) {
    console.log('  ok    sold items');
    return 0;
  }
  console.log(`  FAIL  sold items: got ${JSON.stringify(got)}`);
  return 1;
}

app.whenReady().then(async () => {
  let failures = 0;
  const started = Date.now();
  const sellers = new Map();
  for (const [name, expected] of Object.entries(shops)) {
    const actual = summarize(await read(name));
    sellers.set(name, actual.seller);
    const problems = differences(expected, actual);
    if (problems.length === 0) {
      console.log(`  ok    ${name}`);
    } else {
      failures++;
      console.log(`  FAIL  ${name}`);
      for (const line of problems) console.log(`        ${line}`);
    }
  }
  const total = Object.keys(shops).length;
  console.log(
    `\n${total - failures}/${total} shops read correctly in ${Date.now() - started} ms\n`,
  );
  const sellerFailures = checkSameSeller(sellers);
  console.log('');
  const hoverFailures = await checkHoverSequences();
  console.log('');
  const minimapFailures = await checkMinimaps();
  const soldFailures = await checkSoldItems();
  const allFailures = failures + sellerFailures + hoverFailures + minimapFailures + soldFailures;
  app.exit(allFailures === 0 ? 0 : 1);
});
