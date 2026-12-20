import { describe, expect, it, vi } from 'vitest';
import type { QuickSlot, RgbaImage } from '../../shared/types';
import { createQuickSlotReader } from './quick-slot-reader';

const SIZE = { width: 35, height: 34 };
// A slot's picture, all one shade; `edge` is the shade of its outermost pixel.
function picture(shade: number, edge = shade): RgbaImage {
  const data = new Uint8Array(SIZE.width * SIZE.height * 4).fill(shade);
  data.fill(edge, 0, 4);
  return { ...SIZE, data };
}

const settled = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

// Reads a picture's shade as its number.
function setUp() {
  const read = vi.fn(async (pictures: RgbaImage[]): Promise<QuickSlot[]> =>
    pictures.map(({ data }) => ({ count: data[data.length / 2], items: [] })),
  );
  const told: { at: number; counts: (number | null)[] }[] = [];
  const onError = vi.fn();
  const reader = createQuickSlotReader(
    (slots, at) => told.push({ at, counts: slots.map(({ count }) => count) }),
    onError,
    read,
  );
  const look = async (at: number, ...pictures: RgbaImage[]) => {
    reader.look(pictures, at);
    await settled();
  };
  return { read, told, onError, look };
}

describe('createQuickSlotReader', () => {
  it('reads a slot once it looks the same twice, and again only when it changes', async () => {
    const { read, told, look } = setUp();
    await look(1, picture(10), picture(20));
    expect(told.at(-1)).toEqual({ at: 1, counts: [] });
    await look(2, picture(10), picture(20));
    expect(told.at(-1)).toEqual({ at: 2, counts: [10, 20] });
    await look(3, picture(10), picture(20));
    expect(read).toHaveBeenCalledTimes(1);
    await look(4, picture(9), picture(20));
    expect(told.at(-1)).toEqual({ at: 4, counts: [20] }); // not sure of the first yet
    await look(5, picture(9), picture(20));
    expect(told.at(-1)).toEqual({ at: 5, counts: [9, 20] });
    expect(read).toHaveBeenCalledTimes(2);
    expect(read.mock.lastCall![0]).toHaveLength(1);
  });

  it("doesn't read a slot again because the game moves behind its see-through edge", async () => {
    const { read, told, look } = setUp();
    for (let at = 1; at < 10; at++) await look(at, picture(10, at * 20));
    expect(read).toHaveBeenCalledTimes(1);
    expect(told.at(-1)).toEqual({ at: 9, counts: [10] });
  });

  it('says what went wrong, and reads the slot at the next look', async () => {
    const { read, told, onError, look } = setUp();
    read.mockRejectedValueOnce(new Error('no icons'));
    await look(1, picture(10));
    await look(2, picture(10));
    expect(onError).toHaveBeenCalledTimes(1);
    await look(3, picture(10));
    expect(told.at(-1)).toEqual({ at: 3, counts: [10] });
  });
});
