import type { QuickSlot, RgbaImage } from '../../shared/types';

// Keeps track of what each quick slot shows. Only a slot whose picture changed is sent to be read,
// and only once it has looked the same twice: the cursor passing over doesn't. One read at a
// time, in the background: the first can take seconds, while the icons load.

type Known = {
  looked: RgbaImage; // at the last look
  read: { picture: RgbaImage; slot: QuickSlot } | null; // the last picture read, and what it showed
};

export type QuickSlotReader = {
  look: (pictures: RgbaImage[], at: number) => void;
};

// The panel's outer edge is see-through, so the moving game shows in a slot's outermost pixels.
const EDGE = 2;

function same(a: RgbaImage, b: RgbaImage): boolean {
  if (a.width !== b.width || a.height !== b.height) return false;
  // One pixel is 4 bytes: comparing them as 32-bit numbers is 4 times fewer steps.
  const left = new Uint32Array(a.data.buffer, a.data.byteOffset);
  const right = new Uint32Array(b.data.buffer, b.data.byteOffset);
  for (let y = EDGE; y < a.height - EDGE; y++) {
    for (let x = EDGE; x < a.width - EDGE; x++) {
      const i = y * a.width + x;
      if (left[i] !== right[i]) return false;
    }
  }
  return true;
}

// `onSlots` gets what's known for sure at a look: the slots that still show what was read.
export function createQuickSlotReader(
  onSlots: (slots: QuickSlot[], at: number) => void,
  onError: (error: unknown) => void,
  read: (pictures: RgbaImage[]) => Promise<QuickSlot[]> = (pictures) =>
    window.shellApi.readQuickSlots(pictures),
): QuickSlotReader {
  let known: Known[] = [];
  let busy = false;

  return {
    look(pictures, at) {
      // A read under way says nothing yet: what it finds counts from the next look on.
      if (busy) return;
      const before = known;
      known = pictures.map((looked, i) => ({ looked, read: before[i]?.read ?? null }));
      const changed = known.filter(
        ({ looked, read: last }, i) =>
          !(last && same(last.picture, looked)) && before[i] && same(before[i].looked, looked),
      );
      const sure = () =>
        known.flatMap(({ looked, read: last }) =>
          last && same(last.picture, looked) ? [last.slot] : [],
        );
      if (changed.length === 0) {
        onSlots(sure(), at);
        return;
      }
      busy = true;
      read(changed.map(({ looked }) => looked))
        .then((slots) => {
          changed.forEach((entry, i) => (entry.read = { picture: entry.looked, slot: slots[i] }));
          onSlots(sure(), at);
        })
        .catch(onError)
        .finally(() => (busy = false));
    },
  };
}
