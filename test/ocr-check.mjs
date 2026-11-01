// Integration test: reads every shop fixture with the app's real OCR pipeline
// (Electron images + Tesseract) and compares the result with expected.json.
// Run with `npm run test:ocr`. Exits with code 1 if any reading differs.
import { app, nativeImage } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { readShop } from '../electron-dist/ocr.js';

const fixtures = path.join(import.meta.dirname, 'fixtures', 'shops');
const { origin, shops } = JSON.parse(fs.readFileSync(path.join(fixtures, 'expected.json'), 'utf8'));

// Only the fields that matter; OCR confidence varies slightly and isn't part of the result.
function summarize(reading) {
  return {
    title: reading.title,
    seller: reading.seller,
    coveredSlots: reading.coveredSlots,
    tooltip: reading.tooltip,
    rows: reading.rows.map(({ slot, name, bundle, price, soldOut }) => ({ slot, name, bundle, price, soldOut })),
  };
}

// Only the differences, one per line, so a failure points straight at the problem.
function differences(expected, actual) {
  const lines = [];
  for (const field of ['title', 'seller', 'coveredSlots', 'tooltip']) {
    if (!isDeepStrictEqual(expected[field], actual[field])) {
      lines.push(`${field}: expected ${JSON.stringify(expected[field])}, got ${JSON.stringify(actual[field])}`);
    }
  }
  const slots = new Set([...expected.rows, ...actual.rows].map((row) => row.slot));
  for (const slot of [...slots].sort()) {
    const want = expected.rows.find((row) => row.slot === slot);
    const got = actual.rows.find((row) => row.slot === slot);
    if (!isDeepStrictEqual(want, got)) {
      lines.push(`row ${slot + 1}: expected ${JSON.stringify(want ?? 'nothing')}, got ${JSON.stringify(got ?? 'nothing')}`);
    }
  }
  return lines;
}

app.whenReady().then(async () => {
  let failures = 0;
  const started = Date.now();
  for (const [name, expected] of Object.entries(shops)) {
    const image = nativeImage.createFromPath(path.join(fixtures, `${name}.png`));
    const actual = summarize(await readShop(image.toDataURL(), origin));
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
  console.log(`\n${total - failures}/${total} shops read correctly in ${Date.now() - started} ms`);
  app.exit(failures === 0 ? 0 : 1);
});
