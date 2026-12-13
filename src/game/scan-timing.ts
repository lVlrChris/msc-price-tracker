import type { LookKind, LookTiming } from '../../shared/types';

// Where the time goes between the game drawing a frame and the scan panel showing what's in it
// (Settings → Measure scan speed). One look is one pass of the scan loop: a grab, the steps
// that frame needed, and the wait before the next grab, so the steps of one look add up to the
// time between two grabs. Written to a file per session; `npm run timings` sums it up.

export type LookTimer = {
  startedAt: number; // performance.now() when the grab was asked for
  frameAge: (ms: number) => void; // how old the helper's newest frame was when grabbed
  // Ends the step running since the last step (or the grab) and names it. A name used twice in
  // one look adds up.
  step: (name: string) => void;
  // Steps main timed inside one request (a shop read).
  addMain: (timings: Record<string, number>) => void;
  // When the panel showed this look's reading (performance.now), or null if it didn't paint.
  shownAt: (painted: Promise<number | null>) => void;
  // The look is over: its record, once a shown reading has painted.
  finish: (kind: LookKind) => Promise<LookTiming>;
};

const round = (ms: number) => Math.round(ms * 10) / 10;

// `previousGrab`: when the look before this one grabbed (performance.now), for how long a
// change on screen can have waited to be seen.
export function startLook(
  previousGrab: number | null,
  now: () => number = () => performance.now(),
  clock: () => number = () => Date.now(),
): LookTimer {
  const startedAt = now();
  const at = clock();
  let last = startedAt;
  let frameAgeMs = 0;
  const steps: Record<string, number> = {};
  let main: Record<string, number> | undefined;
  let painted: Promise<number | null> | undefined;

  return {
    startedAt,
    frameAge(ms) {
      frameAgeMs = ms;
    },
    step(name) {
      const t = now();
      steps[name] = round((steps[name] ?? 0) + t - last);
      last = t;
    },
    addMain(timings) {
      main = { ...main, ...timings };
    },
    shownAt(promise) {
      painted = promise;
    },
    async finish(kind) {
      const shown = painted ? await painted : undefined;
      return {
        at,
        kind,
        frameAgeMs,
        sinceLastGrabMs: previousGrab === null ? null : round(startedAt - previousGrab),
        steps,
        ...(main ? { main } : {}),
        ...(shown !== undefined
          ? { shownMs: shown === null ? null : round(shown - startedAt) }
          : {}),
      };
    },
  };
}

// When the panel has painted what was just set: React draws in a task of its own, the browser
// paints at the next animation frame, and a timer set there runs once that paint is done. Not
// exact, a frame at most off. A covered or minimised panel paints nothing: null after a second.
export function afterPaint(timeoutMs = 1000): Promise<number | null> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(null), timeoutMs);
    requestAnimationFrame(() =>
      setTimeout(() => {
        clearTimeout(timer);
        resolve(performance.now());
      }, 0),
    );
  });
}
