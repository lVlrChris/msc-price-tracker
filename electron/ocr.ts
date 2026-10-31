import { nativeImage, type NativeImage } from 'electron';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import Tesseract from 'tesseract.js';
import type { Point, Region, ShopReading, ShopRow } from '../shared/types.js';

const require = createRequire(import.meta.url);

// Pixel positions relative to the top-left of src/assets/shop-buttons.png as found
// in the frame. Measured from real captures: MapleStory draws its UI pixel for pixel
// the same in every shop, so one measurement holds for all of them.
const ROWS = {
  textX: -96, // text starts right of the item icon
  textWidth: 158,
  nameY: 99,
  priceY: 116,
  lineHeight: 15,
  pitch: 40, // each row is exactly 40 px below the previous one
  count: 6, // visible rows; you scroll for more
};
const TITLE: Region = { x: -124, y: -52, width: 480, height: 16 };
// Inside the seller's name label, clear of its light border.
const SELLER: Region = { x: -125, y: 76, width: 81, height: 13 };

// Lines that look the same in every clean row, as RGB, relative to the button image.
// A tooltip or the game's cursor over a row changes some of their pixels. Checked from
// 3 px inside both ends, where the lines have their own corner colours.
type Rgb = [number, number, number];
type Line = { y: number; colors: Rgb[] }; // a clean line is entirely one of these colours
const LINE_X_FROM = -93;
const LINE_X_TO = 58;
const LINE_TOLERANCE = 10;
const LIST_TOP: Line = { y: 93, colors: [[122, 123, 118]] };
const LIST_BOTTOM: Line = { y: 339, colors: [[104, 121, 137]] };
// White normally; orange when you've clicked (selected) the row.
const underline = (slot: number): Line => ({
  y: 114 + slot * ROWS.pitch,
  colors: [[249, 255, 255], [228, 155, 45]],
});
const separatorBelow = (slot: number): Line => ({
  y: 134 + slot * ROWS.pitch,
  colors: [[157, 166, 173]],
});

// Tesseract reads the game's small pixel font far better when it's enlarged.
const SCALE = 4;

// Normal item names are black (darkest pixel ~1); sold-out names are grey (~187).
const SOLD_OUT_MIN_DARKNESS = 100;

const PRICE_LINE = /^(\d+)\s*for\s*([\d,]+)\s*mesos/i;

// Several Tesseract workers read lines in parallel, each on its own thread. Leave a
// core free for the game; each worker costs roughly 40 MB of memory.
const WORKER_COUNT = Math.max(1, Math.min(4, os.availableParallelism() - 1));

let schedulerPromise: Promise<Tesseract.Scheduler> | null = null;

// Starting Tesseract takes a moment, so start the workers once and reuse them.
function getScheduler(): Promise<Tesseract.Scheduler> {
  schedulerPromise ??= (async () => {
    const langPath = path.join(
      path.dirname(require.resolve('@tesseract.js-data/eng')),
      '4.0.0_best_int',
    );
    const scheduler = Tesseract.createScheduler();
    const workers = await Promise.all(
      Array.from({ length: WORKER_COUNT }, async () => {
        const worker = await Tesseract.createWorker('eng', Tesseract.OEM.LSTM_ONLY, {
          langPath,
          cacheMethod: 'none',
        });
        await worker.setParameters({ tessedit_pageseg_mode: Tesseract.PSM.SINGLE_LINE });
        return worker;
      }),
    );
    for (const worker of workers) scheduler.addWorker(worker);
    return scheduler;
  })().catch((error) => {
    schedulerPromise = null; // let the next call try again instead of failing forever
    throw error;
  });
  return schedulerPromise;
}

type OcrResult = { text: string; confidence: number };

// Results by exact pixels. Scrolling moves rows by whole slots, so most row images
// in a new capture are pixel-identical to ones already read. Storing the promise,
// not the result, also shares one read between identical lines requested at once.
const ocrCache = new Map<string, Promise<OcrResult>>();
const OCR_CACHE_LIMIT = 2000;

function cropAt(frame: NativeImage, origin: Point, region: Region): NativeImage {
  return frame.crop({ x: origin.x + region.x, y: origin.y + region.y, width: region.width, height: region.height });
}

// For white text on a coloured background (the seller label): keep only near-white
// pixels as black text, turn everything else (label, overlapping character sprites)
// white, and add a white margin, because Tesseract misreads text touching the edge.
function isolateWhiteText(img: NativeImage): NativeImage {
  const { width, height } = img.getSize();
  const src = img.toBitmap();
  const margin = 4;
  const outWidth = width + 2 * margin;
  const out = Buffer.alloc(outWidth * (height + 2 * margin) * 4, 255);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      if (Math.min(src[i], src[i + 1], src[i + 2]) > 170) {
        const o = ((y + margin) * outWidth + x + margin) * 4;
        out[o] = out[o + 1] = out[o + 2] = 0;
      }
    }
  }
  return nativeImage.createFromBitmap(out, { width: outWidth, height: height + 2 * margin });
}

// bitmap is the whole frame from NativeImage.toBitmap(): 4 bytes per pixel, in
// Windows' native B, G, R, A order.
function lineIsClean(bitmap: Buffer, width: number, origin: Point, line: Line): boolean {
  const y = origin.y + line.y;
  const matches = (i: number, [r, g, b]: Rgb) =>
    Math.abs(bitmap[i + 2] - r) <= LINE_TOLERANCE &&
    Math.abs(bitmap[i + 1] - g) <= LINE_TOLERANCE &&
    Math.abs(bitmap[i] - b) <= LINE_TOLERANCE;
  for (let x = origin.x + LINE_X_FROM; x <= origin.x + LINE_X_TO; x++) {
    const i = (y * width + x) * 4;
    if (!line.colors.some((color) => matches(i, color))) return false;
  }
  return true;
}

// A tooltip's edge can fall between two lines, so check the lines above, inside and
// below the row: if anything covers part of the row, at least one of them changes.
function rowIsCovered(bitmap: Buffer, width: number, origin: Point, slot: number): boolean {
  const above = slot === 0 ? LIST_TOP : separatorBelow(slot - 1);
  const below = slot === ROWS.count - 1 ? LIST_BOTTOM : separatorBelow(slot);
  return ![above, underline(slot), below].every((line) => lineIsClean(bitmap, width, origin, line));
}

function darkestPixel(img: NativeImage): number {
  const bmp = img.toBitmap();
  let darkest = 255;
  for (let i = 0; i < bmp.length; i += 4) {
    darkest = Math.min(darkest, (bmp[i] + bmp[i + 1] + bmp[i + 2]) / 3);
  }
  return darkest;
}

function ocr(img: NativeImage): Promise<OcrResult> {
  const { width, height } = img.getSize();
  const key = createHash('sha1').update(`${width}x${height}`).update(img.toBitmap()).digest('hex');
  const cached = ocrCache.get(key);
  if (cached) return cached;

  const result = (async () => {
    const enlarged = img.resize({ width: width * SCALE, quality: 'best' });
    const scheduler = await getScheduler();
    const { data } = await scheduler.addJob('recognize', enlarged.toPNG());
    return { text: data.text.trim(), confidence: data.confidence };
  })();
  result.catch(() => ocrCache.delete(key)); // don't remember failures

  // A Map remembers insertion order, so the first key is the oldest entry.
  if (ocrCache.size >= OCR_CACHE_LIMIT) ocrCache.delete(ocrCache.keys().next().value!);
  ocrCache.set(key, result);
  return result;
}

function parsePriceLine(text: string) {
  const match = PRICE_LINE.exec(text);
  if (!match) return null;
  return { bundle: Number(match[1]), price: Number(match[2].replaceAll(',', '')) };
}

export async function readShop(frameImage: string, origin: Point): Promise<ShopReading> {
  const frame = nativeImage.createFromDataURL(frameImage);
  const { width, height } = frame.getSize();

  const left = origin.x + Math.min(ROWS.textX, TITLE.x, SELLER.x);
  const right = origin.x + Math.max(ROWS.textX + ROWS.textWidth, TITLE.x + TITLE.width);
  const top = origin.y + TITLE.y;
  const bottom = origin.y + LIST_BOTTOM.y + 1;
  if (left < 0 || top < 0 || right > width || bottom > height) {
    throw new Error('The shop is partly outside the captured window.');
  }

  const bitmap = frame.toBitmap();
  const coveredSlots: number[] = [];
  const visibleSlots: number[] = [];
  for (let slot = 0; slot < ROWS.count; slot++) {
    (rowIsCovered(bitmap, width, origin, slot) ? coveredSlots : visibleSlots).push(slot);
  }

  // Start every OCR job first, then wait: the scheduler spreads them over the workers.
  // Covered rows are skipped entirely; a later capture reads them once uncovered.
  const titleJob = ocr(cropAt(frame, origin, TITLE));
  const sellerJob = ocr(isolateWhiteText(cropAt(frame, origin, SELLER)));
  const slotJobs = visibleSlots.map((slot) => {
    const rowY = slot * ROWS.pitch;
    const nameImg = cropAt(frame, origin, {
      x: ROWS.textX, y: rowY + ROWS.nameY, width: ROWS.textWidth, height: ROWS.lineHeight,
    });
    const priceImg = cropAt(frame, origin, {
      x: ROWS.textX, y: rowY + ROWS.priceY, width: ROWS.textWidth, height: ROWS.lineHeight,
    });
    return { slot, nameImg, name: ocr(nameImg), priceLine: ocr(priceImg) };
  });

  const [title, seller] = await Promise.all([titleJob, sellerJob]);

  const rows: ShopRow[] = [];
  for (const { slot, nameImg, name: nameJob, priceLine: priceJob } of slotJobs) {
    const [name, priceLine] = await Promise.all([nameJob, priceJob]);
    const parsed = parsePriceLine(priceLine.text);

    // An empty slot reads as low-confidence junk with no price: skip it.
    if (!parsed && name.confidence < 50) continue;

    rows.push({
      slot,
      name: name.text,
      truncated: name.text.endsWith('...'),
      soldOut: darkestPixel(nameImg) > SOLD_OUT_MIN_DARKNESS,
      bundle: parsed?.bundle ?? null,
      price: parsed?.price ?? null,
      rawPrice: priceLine.text,
      confidence: Math.round(Math.min(name.confidence, priceLine.confidence)),
    });
  }

  return {
    title: title.text,
    // Character names are letters and digits only; anything else is noise.
    seller: seller.text.replace(/[^A-Za-z0-9]/g, ''),
    rows,
    coveredSlots,
  };
}
