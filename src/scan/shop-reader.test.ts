import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ScannedShop, ScanShopInput } from '../../shared/types';
import type { ShopFact } from '../game/screen-watcher';
import type { PlaceWatcher } from '../vision/place-watcher';
import { createShopReader, type ShopReaderUi } from './shop-reader';
import type { ShopWatcher } from './shop-watcher';

const SIZE = { width: 4, height: 4 };
const NO_MARKS = { coveredSlots: [], coveredRows: [], tooltip: null, events: [], warnings: [] };
const read: ScannedShop = {
  ...NO_MARKS,
  title: 'Cheap stars',
  seller: 'Chrisen',
  rows: [],
  saved: null,
  saveError: null,
};

describe('createShopReader', () => {
  const scanShop =
    vi.fn<(image: unknown, origin: unknown, input: ScanShopInput) => Promise<ScannedShop>>();
  const ui = {
    setProblem: vi.fn<ShopReaderUi['setProblem']>(),
    setReading: vi.fn(),
    setReadingShop: vi.fn(),
    addLog: vi.fn<ShopReaderUi['addLog']>(),
    recordSave: vi.fn(),
    ringBells: vi.fn(),
    markSaved: vi.fn(),
    setStock: vi.fn(),
  } satisfies ShopReaderUi;

  beforeEach(() => {
    vi.stubGlobal('window', { shellApi: { scanShop, showOverlay: async () => {} } });
    vi.stubGlobal('localStorage', { getItem: () => null });
    // Only browsers have ImageData.
    vi.stubGlobal(
      'ImageData',
      class {
        data: Uint8ClampedArray;
        width: number;
        height: number;
        constructor(width: number, height: number) {
          this.data = new Uint8ClampedArray(width * height * 4);
          this.width = width;
          this.height = height;
        }
      },
    );
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetAllMocks();
  });

  const createReader = () =>
    createShopReader({
      ui,
      session: { id: 1, startedAt: new Date(), endedAt: null, sourceWindow: null },
      place: { current: () => ({ map: null, channel: null }) } as PlaceWatcher,
      shops: { seenAt: () => Date.now() } as ShopWatcher,
      moment: () => {},
    });
  // A look at the same open shop, its pixels the same each time.
  const look = (whose: 'theirs' | null = 'theirs') =>
    ({
      sighting: {
        whose,
        match: { region: { x: 0, y: 0, ...SIZE }, layoutOrigin: { x: 0, y: 0 } },
      },
      frame: { pixels: new ImageData(SIZE.width, SIZE.height), capturedAt: new Date() },
      window: SIZE,
      source: { id: 'game' },
      timer: null,
    }) as unknown as ShopFact;

  it("doesn't read a shop again while its pixels stay the same", async () => {
    scanShop.mockResolvedValue(read);
    const reader = createReader();
    await reader.onShop(look());
    expect(await reader.onShop(look())).toEqual({ kind: 'shop-same' });
    expect(scanShop).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['the save failed', () => scanShop.mockResolvedValue({ ...read, saveError: 'busy' })],
    ['the whole read failed', () => scanShop.mockRejectedValue(new Error('busy'))],
  ])('tries again on the same pixels when %s, saying so once', async (_, fail) => {
    fail();
    const reader = createReader();
    expect(await reader.onShop(look())).toMatchObject({ wait: 1000 });
    expect(await reader.onShop(look())).toMatchObject({ wait: 1000 });
    expect(scanShop).toHaveBeenCalledTimes(2);
    // The problem stays up during the second try.
    expect(ui.setProblem.mock.calls.slice(1)).not.toContainEqual([null]);

    scanShop.mockResolvedValue(read);
    expect(await reader.onShop(look())).toEqual({ kind: 'shop-read' });
    expect(ui.setProblem).toHaveBeenLastCalledWith(null);
    expect(ui.addLog.mock.calls).toEqual([['Not saved: busy', 'error'], ['Saving works again']]);

    // Saved now, so the same pixels are left alone again.
    await reader.onShop(look());
    expect(scanShop).toHaveBeenCalledTimes(3);
  });

  it('says it again for the next shop', async () => {
    scanShop.mockResolvedValue({ ...read, saveError: 'busy' });
    const reader = createReader();
    await reader.onShop(look());
    await reader.onShop(look(null));
    await reader.onShop(look());
    const said = ui.addLog.mock.calls.filter(([text]) => text === 'Not saved: busy');
    expect(said).toHaveLength(2);
  });
});
