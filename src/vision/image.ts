import type { Region, RgbaImage } from '../../shared/types';

async function loadImage(dataUrl: string): Promise<HTMLImageElement> {
  const img = new Image();
  img.src = dataUrl;
  await img.decode();
  return img;
}

export async function cropImage(dataUrl: string, region: Region): Promise<string> {
  const img = await loadImage(dataUrl);
  const canvas = document.createElement('canvas');
  canvas.width = region.width;
  canvas.height = region.height;
  // drawImage(source, sx, sy, sw, sh, dx, dy, dw, dh): copy the source rectangle
  // to the top-left of the canvas at the same size, i.e. a crop.
  canvas
    .getContext('2d')!
    .drawImage(
      img,
      region.x,
      region.y,
      region.width,
      region.height,
      0,
      0,
      region.width,
      region.height,
    );
  return canvas.toDataURL('image/png');
}

// Raw RGBA pixel values, which is what OpenCV reads.
export async function loadImageData(dataUrl: string): Promise<ImageData> {
  const img = await loadImage(dataUrl);
  const canvas = document.createElement('canvas');
  canvas.width = img.naturalWidth;
  canvas.height = img.naturalHeight;
  const ctx = canvas.getContext('2d')!;
  ctx.drawImage(img, 0, 0);
  return ctx.getImageData(0, 0, canvas.width, canvas.height);
}

// Pixels as a PNG data URL, for an <img> to show. Encoding is slow: not for every look.
export function toDataUrl(pixels: ImageData): string {
  const canvas = document.createElement('canvas');
  canvas.width = pixels.width;
  canvas.height = pixels.height;
  canvas.getContext('2d')!.putImageData(pixels, 0, 0);
  return canvas.toDataURL('image/png');
}

// The part of `region` inside an image of this size; null if none of it is.
export function clipRegion(region: Region, width: number, height: number): Region | null {
  const x = Math.max(0, region.x);
  const y = Math.max(0, region.y);
  const right = Math.min(width, region.x + region.width);
  const bottom = Math.min(height, region.y + region.height);
  return right > x && bottom > y ? { x, y, width: right - x, height: bottom - y } : null;
}

// A copy of one rectangle of the pixels. Each row of the rectangle is one unbroken run
// of bytes in the source, so it's copied a row at a time. `region` must be inside.
export function cropPixels(pixels: ImageData, region: Region): ImageData {
  const out = new ImageData(region.width, region.height);
  const rowBytes = region.width * 4;
  for (let y = 0; y < region.height; y++) {
    const start = ((region.y + y) * pixels.width + region.x) * 4;
    out.data.set(pixels.data.subarray(start, start + rowBytes), y * rowBytes);
  }
  return out;
}

export function samePixels(a: ImageData, b: ImageData): boolean {
  if (a.width !== b.width || a.height !== b.height) return false;
  // One pixel is 4 bytes: comparing them as 32-bit numbers is 4 times fewer steps.
  const left = new Uint32Array(a.data.buffer);
  const right = new Uint32Array(b.data.buffer);
  for (let i = 0; i < left.length; i++) if (left[i] !== right[i]) return false;
  return true;
}

// The form the main process takes: same bytes, plain Uint8Array (ImageData's own array
// is a Uint8ClampedArray, and the object itself can't be sent to another process).
export function toRgbaImage(pixels: ImageData): RgbaImage {
  return { width: pixels.width, height: pixels.height, data: new Uint8Array(pixels.data.buffer) };
}

// A fingerprint of the pixels, as hex: equal pixels, equal hash.
export async function hashPixels(pixels: ImageData): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', pixels.data);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}
