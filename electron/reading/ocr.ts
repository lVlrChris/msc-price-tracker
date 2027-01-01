import { nativeImage, type NativeImage } from 'electron';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import Tesseract from 'tesseract.js';
import type { OwnShopReading, SoldItems } from '../../shared/own-shop.js';
import type { Point, Region, ShopRow } from '../../shared/types.js';
import { barLines, type MapLines } from '../catalog/map-matching.js';
import { cleanSellerName, cleanTooltipTitle, isEmptySlot, parsePriceLine } from './parsing.js';
import { findTooltip, isSoldOut, LIST_BOTTOM, rowIsCovered, type Bitmap } from './pixels.js';
import {
  nameLine,
  priceLine,
  ROWS,
  SELLER,
  TITLE,
  tooltipSlots,
  tooltipTitle,
} from './shop-layout.js';

import { parseSoldItems, soldItemsLines, soldItemsOpen } from './sold-items.js';

const require = createRequire(import.meta.url);

// Tesseract reads the game's small pixel font far better when it's enlarged.
const SCALE = 4;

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
  return frame.crop({
    x: origin.x + region.x,
    y: origin.y + region.y,
    width: region.width,
    height: region.height,
  });
}

// For white text on a coloured background (the seller label, a tooltip's title): keep
// only near-white pixels as black text, turn everything else (label, overlapping
// character sprites) white, and add a white margin, because Tesseract misreads text
// touching the edge. A pixel counts as white if all three channels are above minimum;
// with ignoreBlue, red and green only, so orange text counts too.
function isolateWhiteText(img: NativeImage, minimum = 170, ignoreBlue = false): NativeImage {
  const { width, height } = img.getSize();
  const src = img.toBitmap();
  const margin = 4;
  const outWidth = width + 2 * margin;
  const out = Buffer.alloc(outWidth * (height + 2 * margin) * 4, 255);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      // NativeImage pixels are B, G, R, A.
      if (Math.min(ignoreBlue ? 255 : src[i], src[i + 1], src[i + 2]) > minimum) {
        const o = ((y + margin) * outWidth + x + margin) * 4;
        out[o] = out[o + 1] = out[o + 2] = 0;
      }
    }
  }
  return nativeImage.createFromBitmap(out, { width: outWidth, height: height + 2 * margin });
}

// For black text on a light background (the minimized minimap's bar): the same, with the dark
// pixels as the text. A pixel counts as dark if all three channels are below maximum.
function isolateDarkText(img: NativeImage, maximum: number): NativeImage {
  const { width, height } = img.getSize();
  const src = img.toBitmap();
  const margin = 4;
  const outWidth = width + 2 * margin;
  const out = Buffer.alloc(outWidth * (height + 2 * margin) * 4, 255);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      if (Math.max(src[i], src[i + 1], src[i + 2]) < maximum) {
        const o = ((y + margin) * outWidth + x + margin) * 4;
        out[o] = out[o + 1] = out[o + 2] = 0;
      }
    }
  }
  return nativeImage.createFromBitmap(out, { width: outWidth, height: height + 2 * margin });
}

// A tooltip's title is bold, and white, or orange (about 224, 160, 48) for an enhanced
// item, so blue isn't checked. Red and green below this: the text under the see-through
// box, which shows faintly, and the title's pale blue bullet. Lower than the white
// itself on purpose: the letters' soft edge pixels help Tesseract with the bold font.
// On the fixtures 120 and 150 read every title right, 135, 160 and 200 each misread
// one letter somewhere, so it's sensitive: rerun `npm run test:ocr` after changing it.
const TOOLTIP_TITLE_MIN = 150;

// Running totals, for timing a scan (main.ts diffs them around one shop read; a map read at the
// same moment counts in too). `prepMs`: enlarging and encoding lines, which holds up main's
// thread. `waitMs`: from handing a line to the workers to its text, summed over lines, so with
// several workers it's more than the time that passed.
const counters = { lines: 0, cached: 0, prepMs: 0, waitMs: 0 };
export const ocrCounters = () => ({ ...counters });

function ocr(img: NativeImage, scale = SCALE): Promise<OcrResult> {
  const { width, height } = img.getSize();
  const key = createHash('sha1')
    .update(`${width}x${height}x${scale}`)
    .update(img.toBitmap())
    .digest('hex');
  counters.lines++;
  const cached = ocrCache.get(key);
  if (cached) {
    counters.cached++;
    return cached;
  }

  const result = (async () => {
    const prepStart = performance.now();
    const enlarged = img.resize({ width: width * scale, quality: 'best' });
    const png = enlarged.toPNG();
    const sent = performance.now();
    counters.prepMs += sent - prepStart;
    const scheduler = await getScheduler();
    const { data } = await scheduler.addJob('recognize', png);
    counters.waitMs += performance.now() - sent;
    return { text: data.text.trim(), confidence: data.confidence };
  })();
  result.catch(() => ocrCache.delete(key)); // don't remember failures

  // A Map remembers insertion order, so the first key is the oldest entry.
  if (ocrCache.size >= OCR_CACHE_LIMIT) ocrCache.delete(ocrCache.keys().next().value!);
  ocrCache.set(key, result);
  return result;
}

// A slot tooltip's title, cropped by the scan. Noisy where the cursor is: see tooltip-name.ts.
export async function readTooltipTitle(title: NativeImage): Promise<string> {
  const { text } = await ocr(isolateWhiteText(title, TOOLTIP_TITLE_MIN, true));
  return cleanTooltipTitle(text);
}

// The minimap's two lines, within the crop the scan sends: the street, then the map.
const MAP_LINE_HEIGHT = 15;
const MAP_NAME_LINE_Y = 14;
// The second read of the name. On the fixtures 170 and 200 both read every name right, 140
// and 225 read junk, so a misread number is likely to come out differently between them.
const MAP_CHECK_MIN = 200;

// `image` is the minimap's name, cropped by the scan.
export async function readMapLines(image: NativeImage): Promise<MapLines> {
  const { width } = image.getSize();
  const line = (y: number) => image.crop({ x: 0, y, width, height: MAP_LINE_HEIGHT });
  const nameLine = line(MAP_NAME_LINE_Y);
  const [street, name, check] = await Promise.all([
    ocr(isolateWhiteText(line(0))),
    ocr(isolateWhiteText(nameLine)),
    ocr(isolateWhiteText(nameLine, MAP_CHECK_MIN)),
  ]);
  return { street, name, check };
}

// The minimized minimap's one line, "Hidden Street : Free Market <18>": black on a grey of 221.
// Read twice at two cuts, like the full minimap's name. In a screenshot the text is pure black,
// so both cuts see the same; in a video stream its edges blur toward the grey.
const BAR_TEXT_MAX = 110;
const BAR_CHECK_MAX = 60;
// Its font is thinner than the bold name at full size. Enlarged 4 times, "<18>" read as "<18=";
// twice read it right, a little more sure (89 against 85). Measured on one bar, 2026-11-28.
const BAR_SCALE = 2;

// `image` is the bar's name, cropped by the scan.
export async function readMapBar(image: NativeImage): Promise<MapLines> {
  const [line, check] = await Promise.all([
    ocr(isolateDarkText(image, BAR_TEXT_MAX), BAR_SCALE),
    ocr(isolateDarkText(image, BAR_CHECK_MAX), BAR_SCALE),
  ]);
  return barLines(line, check);
}

// The items each row's icon could be, by slot, or null when icons can't be read right now.
export type RowIconReader = (slots: number[]) => Promise<Map<number, number[]> | null>;

// The Sold Items window beside your own shop, or null when it isn't open.
async function readSoldItems(
  frame: NativeImage,
  bitmap: Bitmap,
  origin: Point,
): Promise<SoldItems | null> {
  if (!soldItemsOpen(bitmap, origin)) return null;
  const rows = await Promise.all(
    soldItemsLines(bitmap, origin).map((lines) =>
      Promise.all(lines.map(async (line) => (await ocr(cropAt(frame, origin, line))).text)),
    ),
  );
  return parseSoldItems(rows);
}

// `frame` is usually just the shop, cropped by the scan; `origin` is where the button
// image sits in it. Without `readIcons` every row's iconIds is empty.
export async function readShop(
  frame: NativeImage,
  origin: Point,
  readIcons?: RowIconReader,
): Promise<OwnShopReading> {
  const { width, height } = frame.getSize();

  const left = origin.x + Math.min(ROWS.textX, TITLE.x, SELLER.x);
  const right = origin.x + Math.max(ROWS.textX + ROWS.textWidth, TITLE.x + TITLE.width);
  const top = origin.y + TITLE.y;
  const bottom = origin.y + LIST_BOTTOM.y + 1;
  if (left < 0 || top < 0 || right > width || bottom > height) {
    throw new Error('The shop is partly outside the captured window.');
  }

  const bitmap: Bitmap = { width, height, data: frame.toBitmap() };
  const coveredSlots: number[] = [];
  const visibleSlots: number[] = [];
  for (let slot = 0; slot < ROWS.count; slot++) {
    (rowIsCovered(bitmap, origin, slot) ? coveredSlots : visibleSlots).push(slot);
  }

  // Start every OCR job first, then wait: the scheduler spreads them over the workers.
  // Covered rows are skipped entirely; a later capture reads them once uncovered.
  const titleJob = ocr(cropAt(frame, origin, TITLE));
  const sellerJob = ocr(isolateWhiteText(cropAt(frame, origin, SELLER)));
  const soldItemsJob = readSoldItems(frame, bitmap, origin);

  // A tooltip counts only if it can belong to a row: one opened from elsewhere (the
  // buttons, the chat) has no slots. Its title must also be fully inside the frame.
  const tooltipBox = findTooltip(bitmap, origin);
  const tooltipSlotList = tooltipBox ? tooltipSlots(tooltipBox) : [];
  const titleRegion = tooltipBox ? tooltipTitle(tooltipBox) : null;
  const tooltipJob =
    titleRegion &&
    tooltipSlotList.length > 0 &&
    origin.y + titleRegion.y + titleRegion.height <= height
      ? ocr(isolateWhiteText(cropAt(frame, origin, titleRegion), TOOLTIP_TITLE_MIN, true))
      : null;

  const slotJobs = visibleSlots.map((slot) => ({
    slot,
    name: ocr(cropAt(frame, origin, nameLine(slot))),
    price: ocr(cropAt(frame, origin, priceLine(slot))),
  }));

  // On the icon worker's thread, at the same time as OCR. Icons only help: a failure leaves
  // every row to its name, as before, and never stops the shop being read.
  const iconsJob = (readIcons?.(visibleSlots) ?? Promise.resolve(null)).catch((err: unknown) => {
    console.error('Reading shop icons failed:', err);
    return null;
  });

  const [title, seller, tooltipRead, soldItems] = await Promise.all([
    titleJob,
    sellerJob,
    tooltipJob,
    soldItemsJob,
  ]);
  const tooltipName = tooltipRead ? cleanTooltipTitle(tooltipRead.text) : '';

  const icons = await iconsJob;
  const rows: ShopRow[] = [];
  for (const { slot, name: nameJob, price: priceJob } of slotJobs) {
    const [name, priceLineText] = await Promise.all([nameJob, priceJob]);
    const parsed = parsePriceLine(priceLineText.text);

    // An empty slot reads as junk with no price: skip it.
    if (isEmptySlot(name.text, name.confidence, parsed !== null)) continue;

    rows.push({
      slot,
      name: name.text,
      truncated: name.text.endsWith('...'),
      soldOut: isSoldOut(bitmap, origin, slot),
      bundle: parsed?.bundle ?? null,
      price: parsed?.price ?? null,
      rawPrice: priceLineText.text,
      confidence: Math.round(Math.min(name.confidence, priceLineText.confidence)),
      priceConfidence: Math.round(priceLineText.confidence),
      iconIds: icons?.get(slot) ?? [],
      byIcon: null, // needs the item list: main.ts adds it (item-matching.ts withIconVerdicts)
    });
  }

  return {
    title: title.text,
    seller: cleanSellerName(seller.text),
    rows,
    coveredSlots,
    tooltip: tooltipName ? { title: tooltipName, slots: tooltipSlotList } : null,
    soldItems,
  };
}
