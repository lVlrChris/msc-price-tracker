import { describe, expect, it } from 'vitest';
import { startLook } from './scan-timing';

// A clock that moves only when told to.
function fakeClock(start = 100) {
  let t = start;
  return { now: () => t, advance: (ms: number) => (t += ms) };
}

describe('startLook', () => {
  it('times each step from the end of the one before', async () => {
    const clock = fakeClock();
    const look = startLook(null, clock.now, () => 5000);
    clock.advance(12);
    look.step('grab');
    clock.advance(30);
    look.step('find');
    const timing = await look.finish('shop-same');
    expect(timing).toEqual({
      at: 5000,
      kind: 'shop-same',
      frameAgeMs: 0,
      sinceLastGrabMs: null,
      steps: { grab: 12, find: 30 },
    });
  });

  it('adds up a step named twice', async () => {
    const clock = fakeClock();
    const look = startLook(null, clock.now);
    clock.advance(5);
    look.step('wait');
    clock.advance(1);
    look.step('find');
    clock.advance(7);
    look.step('wait');
    expect((await look.finish('glance')).steps).toEqual({ wait: 12, find: 1 });
  });

  it('says how long since the previous grab and when the reading painted', async () => {
    const clock = fakeClock(1000);
    const look = startLook(850, clock.now);
    look.addMain({ ocr: 210 });
    look.shownAt(Promise.resolve(1300));
    const timing = await look.finish('shop-read');
    expect(timing.sinceLastGrabMs).toBe(150);
    expect(timing.main).toEqual({ ocr: 210 });
    expect(timing.shownMs).toBe(300);
  });

  it('keeps a reading that never painted as null', async () => {
    const look = startLook(null, fakeClock().now);
    look.shownAt(Promise.resolve(null));
    expect((await look.finish('shop-read')).shownMs).toBeNull();
  });
});
