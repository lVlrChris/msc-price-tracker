import type { Mat } from '@techstark/opencv-js';
import type { Point, Region, ShopMatch, ShopTemplate } from '../../shared/types';
import inventoryTitleUrl from '../assets/inventory-title.png';
import expLabelUrl from '../assets/exp-label.png';
import minimapBarUrl from '../assets/minimap-bar.png';
import minimapTitleUrl from '../assets/minimap-title.png';
import shopButtonsUrl from '../assets/shop-buttons.png';
import storageOrganizeUrl from '../assets/storage-organize.png';
import { clipRegion, cropImage, cropPixels, loadImageData } from './image';
import type { WindowKind } from './inventory-window';
import { loadOpenCv } from './opencv';

// Measured on real frames: the shop matches at 1.000, frames without a shop
// score around 0.3. 0.9 leaves a wide margin on both sides.
export const MATCH_THRESHOLD = 0.9;

// The bundled types describe C++'s minMaxLoc (results via output parameters).
// The JavaScript binding takes just the image and returns the results.
type MinMaxLocJs = {
  minMaxLoc: (src: Mat) => { maxVal: number; maxLoc: Point };
};

// How far the shop may have moved since the last look and still be found by the quick
// search around its old spot. It hardly ever moves; when it does, a full search finds it.
const NEAR_MARGIN = 32;

// Finds the best spot for `needle` inside `haystack`.
async function locate(
  haystackData: ImageData,
  needleData: ImageData,
): Promise<{ score: number; at: Point }> {
  const cv = await loadOpenCv();
  if (needleData.width > haystackData.width || needleData.height > haystackData.height) {
    throw new Error('The captured window is smaller than the image being searched for.');
  }

  // OpenCV's images (Mats) live in WebAssembly memory, which JavaScript's garbage
  // collector can't see. Every Mat must be freed by hand with delete().
  const haystackMat = cv.matFromImageData(haystackData);
  const needleMat = cv.matFromImageData(needleData);
  const haystackGray = new cv.Mat();
  const needleGray = new cv.Mat();
  const scores = new cv.Mat();
  try {
    cv.cvtColor(haystackMat, haystackGray, cv.COLOR_RGBA2GRAY);
    cv.cvtColor(needleMat, needleGray, cv.COLOR_RGBA2GRAY);
    // Slides the needle over every position in the haystack and scores how alike they are.
    cv.matchTemplate(haystackGray, needleGray, scores, cv.TM_CCOEFF_NORMED);
    const best = (cv as unknown as MinMaxLocJs).minMaxLoc(scores);
    return { score: best.maxVal, at: { x: best.maxLoc.x, y: best.maxLoc.y } };
  } finally {
    for (const mat of [haystackMat, needleMat, haystackGray, needleGray, scores]) mat.delete();
  }
}

// `needle` around where it was last time, or null if it isn't there: sliding it over a
// small area instead of the whole window is most of the work saved.
async function locateNear(
  frame: ImageData,
  needle: ImageData,
  near: Point,
): Promise<{ score: number; at: Point } | null> {
  const around = clipRegion(
    {
      x: near.x - NEAR_MARGIN,
      y: near.y - NEAR_MARGIN,
      width: needle.width + 2 * NEAR_MARGIN,
      height: needle.height + 2 * NEAR_MARGIN,
    },
    frame.width,
    frame.height,
  );
  if (!around || around.width < needle.width || around.height < needle.height) return null;
  const { score, at } = await locate(cropPixels(frame, around), needle);
  if (score < MATCH_THRESHOLD) return null;
  // Found within the area: its position there, plus where the area starts.
  return { score, at: { x: around.x + at.x, y: around.y + at.y } };
}

export async function makeShopTemplate(
  frameImage: string,
  shop: Region,
  anchor: Region,
): Promise<ShopTemplate> {
  // Your hand-drawn anchor is a few pixels off from any exact point. The built-in
  // button image is exact, and the row layout is measured from it, so find it once
  // here and remember where it is relative to your anchor.
  const [frame, buttonImage] = await Promise.all([
    loadImageData(frameImage),
    loadImageData(shopButtonsUrl),
  ]);
  const buttons = await locate(frame, buttonImage);
  if (buttons.score < MATCH_THRESHOLD) {
    throw new Error("Couldn't find the shop's BUY ITEM / LEAVE STORE buttons in this frame.");
  }

  return {
    anchor: await cropImage(frameImage, anchor),
    offset: {
      x: shop.x - anchor.x,
      y: shop.y - anchor.y,
      width: shop.width,
      height: shop.height,
    },
    layoutOrigin: { x: buttons.at.x - anchor.x, y: buttons.at.y - anchor.y },
  };
}

// The anchor's pixels, decoded once instead of on every look.
let anchorCache: { url: string; pixels: Promise<ImageData> } | null = null;

function anchorPixels(template: ShopTemplate): Promise<ImageData> {
  if (anchorCache?.url !== template.anchor) {
    anchorCache = { url: template.anchor, pixels: loadImageData(template.anchor) };
  }
  return anchorCache.pixels;
}

// Finds the shop in a frame. With `near` (where the anchor was last time) it first looks
// only around there. If it's not there, the whole frame is searched.
export async function findShop(
  frame: ImageData,
  template: ShopTemplate,
  near?: Point | null,
): Promise<ShopMatch> {
  const anchor = await anchorPixels(template);
  const nearby = near ? await locateNear(frame, anchor, near) : null;
  const { score, at } = nearby ?? (await locate(frame, anchor));
  return shopMatch(template, score, at);
}

// The part of a `width` × `height` frame the next look at this open shop needs: where its anchor
// can be found again (findShopNear, NEAR_MARGIN either way), and the shop with `extra` to its
// right and below, even if it moved as far as that.
export async function shopArea(
  template: ShopTemplate,
  match: ShopMatch,
  extra: number,
  width: number,
  height: number,
): Promise<Region | null> {
  const anchor = await anchorPixels(template);
  const left = Math.min(match.anchor.x, match.region.x) - NEAR_MARGIN;
  const top = Math.min(match.anchor.y, match.region.y) - NEAR_MARGIN;
  const right =
    Math.max(match.anchor.x + anchor.width, match.region.x + match.region.width + extra) +
    NEAR_MARGIN;
  const bottom =
    Math.max(match.anchor.y + anchor.height, match.region.y + match.region.height + extra) +
    NEAR_MARGIN;
  return clipRegion({ x: left, y: top, width: right - left, height: bottom - top }, width, height);
}

// The shop around `near` only, or null: a millisecond or two, against about 165 ms for the whole
// frame (measured 2026-11-10), so it can look for a shop opening where the last one was often.
export async function findShopNear(
  frame: ImageData,
  template: ShopTemplate,
  near: Point,
): Promise<ShopMatch | null> {
  const nearby = await locateNear(frame, await anchorPixels(template), near);
  return nearby ? shopMatch(template, nearby.score, nearby.at) : null;
}

// Bundled images, decoded once each.
const decoded = new Map<string, Promise<ImageData>>();

function bundledImage(url: string): Promise<ImageData> {
  let image = decoded.get(url);
  if (!image) {
    image = loadImageData(url);
    decoded.set(url, image);
  }
  return image;
}

// Finds a bundled image. Around `near` only, unless `wholeFrame` allows the slow search: a
// hidden window would otherwise cost one on every look.
async function findImage(
  url: string,
  frame: ImageData,
  near: Point | null,
  wholeFrame: boolean,
): Promise<Point | null> {
  const image = await bundledImage(url);
  const nearby = near ? await locateNear(frame, image, near) : null;
  if (nearby) return nearby.at;
  if (!wholeFrame) return null;
  const { score, at } = await locate(frame, image);
  return score >= MATCH_THRESHOLD ? at : null;
}

// Finds the minimap by the label in its title bar, the same at every width. Measured on real
// frames: 1.000 with the minimap, 0.495 without.
export function findMinimap(
  frame: ImageData,
  near: Point | null,
  wholeFrame: boolean,
): Promise<Point | null> {
  return findImage(minimapTitleUrl, frame, near, wholeFrame);
}

// Finds the minimap at its smallest, a bar with the map's name, by the buttons at its right end:
// − greyed out (it can't get smaller), +, and WORLD. Only looked for when the title label isn't
// there, because the other sizes have the same buttons, coloured a little differently.
export function findMinimapBar(
  frame: ImageData,
  near: Point | null,
  wholeFrame: boolean,
): Promise<Point | null> {
  return findImage(minimapBarUrl, frame, near, wholeFrame);
}

// Finds the status bar by its "EXP." label, for the EXP line beside it (src/training/exp-reading.ts).
export function findExpLabel(
  frame: ImageData,
  near: Point | null,
  wholeFrame: boolean,
): Promise<Point | null> {
  return findImage(expLabelUrl, frame, near, wholeFrame);
}

// Finds the item inventory by its title, storage by its ORGANIZE ITEM button. Measured on real
// frames: at least 0.95 with the window, at most 0.79 and 0.46 without. The cursor partly over
// the button gave 0.87, a miss, which only costs a moment of not reading storage. A game update
// around 2026-11-20 restyled storage's buttons: the new button image scores 1.00 on it, and its
// own STORE and TAKE OUT buttons 0.81 and 0.79.
export function findWindowAnchor(
  kind: WindowKind,
  frame: ImageData,
  near: Point | null,
  wholeFrame: boolean,
): Promise<Point | null> {
  const url = kind === 'inventory' ? inventoryTitleUrl : storageOrganizeUrl;
  return findImage(url, frame, near, wholeFrame);
}

function shopMatch(template: ShopTemplate, score: number, at: Point): ShopMatch {
  return {
    score,
    anchor: at,
    region: {
      x: at.x + template.offset.x,
      y: at.y + template.offset.y,
      width: template.offset.width,
      height: template.offset.height,
    },
    layoutOrigin: { x: at.x + template.layoutOrigin.x, y: at.y + template.layoutOrigin.y },
  };
}
