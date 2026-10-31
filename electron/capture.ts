import { desktopCapturer } from 'electron';
import type { CaptureSource } from '../shared/types.js';

// Thumbnails are only good for a picker: they're resized to the requested size
// and show whatever is on screen over the window. Real captures use the video
// stream in the renderer (src/capture.ts).
export async function listWindows(excludeId?: string): Promise<CaptureSource[]> {
  const sources = await desktopCapturer.getSources({
    types: ['window'],
    thumbnailSize: { width: 320, height: 180 },
  });

  return sources
    .filter((source) => !source.thumbnail.isEmpty() && source.id !== excludeId)
    .map((source) => ({
      id: source.id,
      name: source.name,
      thumbnail: source.thumbnail.toDataURL(),
    }));
}
