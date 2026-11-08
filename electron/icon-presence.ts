import fs from 'node:fs';

// Which items have an icon in the cache, the same files the icon worker matches against. Read
// once: listing the folder of 7,000 files takes a moment, and it only changes when new icons
// arrive (forgetIconList).

let cacheDir: string | null = null;
let known: Set<number> | null = null;

export function useIconCache(dir: string): void {
  cacheDir = dir;
  known = null;
}

export function forgetIconList(): void {
  known = null;
}

// False while no cache is set up or it can't be read: then no icon can rule a name out.
export function hasIcon(itemId: number): boolean {
  if (!cacheDir) return false;
  if (!known) {
    try {
      known = new Set(
        fs
          .readdirSync(cacheDir)
          .flatMap((file) => (/^\d+\.png$/.test(file) ? [Number.parseInt(file, 10)] : [])),
      );
    } catch {
      return false; // not there yet: try again next time
    }
  }
  return known.has(itemId);
}
