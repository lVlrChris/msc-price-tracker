import type { Mat } from '@techstark/opencv-js'
import type { Point, Region, ShopMatch, ShopTemplate } from '../shared/types'
import shopButtonsUrl from './assets/shop-buttons.png'
import { cropImage, loadImageData } from './image'
import { loadOpenCv } from './opencv'

// Measured on real frames: the shop matches at 1.000, frames without a shop
// score around 0.3. 0.9 leaves a wide margin on both sides.
export const MATCH_THRESHOLD = 0.9

// The bundled types describe C++'s minMaxLoc (results via output parameters).
// The JavaScript binding takes just the image and returns the results.
type MinMaxLocJs = {
  minMaxLoc: (src: Mat) => { maxVal: number; maxLoc: Point }
}

// Finds the best spot for `needle` inside `haystack`. Both are image URLs.
async function locate(haystack: string, needle: string): Promise<{ score: number; at: Point }> {
  const cv = await loadOpenCv()
  const [haystackData, needleData] = await Promise.all([loadImageData(haystack), loadImageData(needle)])
  if (needleData.width > haystackData.width || needleData.height > haystackData.height) {
    throw new Error('The captured window is smaller than the image being searched for.')
  }

  // OpenCV's images (Mats) live in WebAssembly memory, which JavaScript's garbage
  // collector can't see. Every Mat must be freed by hand with delete().
  const haystackMat = cv.matFromImageData(haystackData)
  const needleMat = cv.matFromImageData(needleData)
  const haystackGray = new cv.Mat()
  const needleGray = new cv.Mat()
  const scores = new cv.Mat()
  try {
    cv.cvtColor(haystackMat, haystackGray, cv.COLOR_RGBA2GRAY)
    cv.cvtColor(needleMat, needleGray, cv.COLOR_RGBA2GRAY)
    // Slides the needle over every position in the haystack and scores how alike they are.
    cv.matchTemplate(haystackGray, needleGray, scores, cv.TM_CCOEFF_NORMED)
    const best = (cv as unknown as MinMaxLocJs).minMaxLoc(scores)
    return { score: best.maxVal, at: { x: best.maxLoc.x, y: best.maxLoc.y } }
  } finally {
    for (const mat of [haystackMat, needleMat, haystackGray, needleGray, scores]) mat.delete()
  }
}

export async function makeShopTemplate(
  frameImage: string,
  shop: Region,
  anchor: Region,
): Promise<ShopTemplate> {
  // Your hand-drawn anchor is a few pixels off from any exact point. The built-in
  // button image is exact, and the row layout is measured from it, so find it once
  // here and remember where it is relative to your anchor.
  const buttons = await locate(frameImage, shopButtonsUrl)
  if (buttons.score < MATCH_THRESHOLD) {
    throw new Error("Couldn't find the shop's BUY ITEM / LEAVE STORE buttons in this frame.")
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
  }
}

export async function findShop(frameImage: string, template: ShopTemplate): Promise<ShopMatch> {
  const { score, at } = await locate(frameImage, template.anchor)
  return {
    score,
    region: {
      x: at.x + template.offset.x,
      y: at.y + template.offset.y,
      width: template.offset.width,
      height: template.offset.height,
    },
    layoutOrigin: { x: at.x + template.layoutOrigin.x, y: at.y + template.layoutOrigin.y },
  }
}
