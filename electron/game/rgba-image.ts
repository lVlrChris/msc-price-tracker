import { nativeImage, type NativeImage } from 'electron';
import type { RgbaImage } from '../../shared/types.js';

// Larger than any game window; keeps a bad message from allocating gigabytes.
const MAX_SIDE = 8192;

// The renderer is untrusted: check the size matches the bytes before using them.
export function isRgbaImage(value: unknown): value is RgbaImage {
  if (typeof value !== 'object' || value === null) return false;
  const image = value as Record<string, unknown>;
  const side = (v: unknown) =>
    Number.isInteger(v) && (v as number) > 0 && (v as number) <= MAX_SIDE;
  return (
    side(image.width) &&
    side(image.height) &&
    image.data instanceof Uint8Array &&
    image.data.length === (image.width as number) * (image.height as number) * 4
  );
}

// A canvas gives R, G, B, A; NativeImage on Windows wants B, G, R, A (as pixels.ts
// expects too), so red and blue swap places.
export function toNativeImage(image: RgbaImage): NativeImage {
  const bgra = Buffer.from(image.data); // a copy: the swap mustn't change the caller's pixels
  for (let i = 0; i < bgra.length; i += 4) {
    const red = bgra[i];
    bgra[i] = bgra[i + 2];
    bgra[i + 2] = red;
  }
  return nativeImage.createFromBitmap(bgra, { width: image.width, height: image.height });
}
