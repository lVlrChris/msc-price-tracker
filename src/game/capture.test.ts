import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createCaptureShare } from './capture';

// A stand-in for main's capture handlers: counts what was opened and closed, and fails a grab on
// request.
let opened: string[];
let closed: number[];
let failGrab: boolean;

beforeEach(() => {
  opened = [];
  closed = [];
  failGrab = false;
  globalThis.ImageData = class {
    data: Uint8ClampedArray;
    width: number;
    height: number;
    constructor(data: Uint8ClampedArray, width: number, height: number) {
      this.data = data;
      this.width = width;
      this.height = height;
    }
  } as unknown as typeof ImageData;
  vi.stubGlobal('window', {
    shellApi: {
      openCapture: async (sourceId: string) => {
        opened.push(sourceId);
        return opened.length;
      },
      closeCapture: async (capture: number) => {
        closed.push(capture);
      },
      grabCapture: async () => {
        if (failGrab) throw new Error('The window is gone');
        return { width: 1, height: 1, pixels: new Uint8Array(4), ageMs: 0, helperMs: 0 };
      },
      waitForFrame: async () => true,
    },
  });
});

describe('the shared capture', () => {
  it('opens the window once for every loop that asks, and closes it with the last', async () => {
    const share = createCaptureShare();
    const training = await share.open('window:1');
    const scan = await share.open('window:1');
    expect(opened).toEqual(['window:1']);

    scan.close();
    scan.close(); // twice is once
    expect(closed).toEqual([]);
    training.close();
    await Promise.resolve();
    expect(closed).toEqual([1]);
  });

  it('opens a new capture after a whole-frame grab failed', async () => {
    const share = createCaptureShare();
    const training = await share.open('window:1');
    failGrab = true;
    await expect(training.grab()).rejects.toThrow('The window is gone');
    failGrab = false;
    const scan = await share.open('window:1');
    expect(opened).toHaveLength(2);
    await expect(scan.grab()).resolves.toMatchObject({ area: null });
  });

  it('keeps the capture after an area grab failed, which only means the area was outside', async () => {
    const share = createCaptureShare();
    const scan = await share.open('window:1');
    failGrab = true;
    await expect(scan.grab({ x: 0, y: 0, width: 1, height: 1 })).rejects.toThrow();
    await share.open('window:1');
    expect(opened).toHaveLength(1);
  });
});
