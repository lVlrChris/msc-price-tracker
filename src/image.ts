import type { Region } from '../shared/types'

async function loadImage(dataUrl: string): Promise<HTMLImageElement> {
  const img = new Image()
  img.src = dataUrl
  await img.decode()
  return img
}

export async function cropImage(dataUrl: string, region: Region): Promise<string> {
  const img = await loadImage(dataUrl)
  const canvas = document.createElement('canvas')
  canvas.width = region.width
  canvas.height = region.height
  // drawImage(source, sx, sy, sw, sh, dx, dy, dw, dh): copy the source rectangle
  // to the top-left of the canvas at the same size, i.e. a crop.
  canvas
    .getContext('2d')!
    .drawImage(img, region.x, region.y, region.width, region.height, 0, 0, region.width, region.height)
  return canvas.toDataURL('image/png')
}

// Raw RGBA pixel values, which is what OpenCV reads.
export async function loadImageData(dataUrl: string): Promise<ImageData> {
  const img = await loadImage(dataUrl)
  const canvas = document.createElement('canvas')
  canvas.width = img.naturalWidth
  canvas.height = img.naturalHeight
  const ctx = canvas.getContext('2d')!
  ctx.drawImage(img, 0, 0)
  return ctx.getImageData(0, 0, canvas.width, canvas.height)
}
