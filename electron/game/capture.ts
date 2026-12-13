import { desktopCapturer } from 'electron';
import type { CaptureSource } from '../../shared/types.js';

// Thumbnails are only good for a picker: they're resized to the requested size
// and show whatever is on screen over the window. Real captures use the video
// stream in the renderer (src/game/capture.ts).
// `excludeIds` leaves out the app's own windows: scanning those makes no sense.
export async function listWindows(excludeIds: string[] = []): Promise<CaptureSource[]> {
  const sources = await desktopCapturer.getSources({
    types: ['window'],
    thumbnailSize: { width: 320, height: 180 },
  });

  return sources
    .filter((source) => !source.thumbnail.isEmpty() && !excludeIds.includes(source.id))
    .map((source) => ({
      id: source.id,
      name: source.name,
      thumbnail: source.thumbnail.toDataURL(),
    }));
}
