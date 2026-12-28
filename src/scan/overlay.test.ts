import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { OverlayScene } from '../../shared/types';
import { OVERLAY_KEY, saveOverlayOn } from '../game/scan-settings';
import { followOverlaySetting, showOverlay } from './overlay';

const scene = { sourceId: 'window:1:1', rows: [] } as unknown as OverlayScene;

describe('the overlay setting', () => {
  const sent = vi.fn<(scene: OverlayScene | null) => Promise<void>>();
  let listeners: Set<(event: { key: string }) => void>;
  // What another window's change does here.
  const change = (on: boolean) => {
    saveOverlayOn(on);
    for (const listener of listeners) listener({ key: OVERLAY_KEY });
  };

  beforeEach(() => {
    const stored = new Map<string, string>();
    listeners = new Set();
    sent.mockResolvedValue();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => stored.get(key) ?? null,
      setItem: (key: string, value: string) => stored.set(key, value),
    });
    vi.stubGlobal('window', {
      shellApi: { showOverlay: sent },
      addEventListener: (_type: string, listener: () => void) => listeners.add(listener),
      removeEventListener: (_type: string, listener: () => void) => listeners.delete(listener),
    });
  });
  afterEach(() => {
    showOverlay(null);
    vi.unstubAllGlobals();
    vi.resetAllMocks();
  });

  it('shows the marks by default, and none while off', () => {
    showOverlay(scene);
    expect(sent).toHaveBeenLastCalledWith(scene);
    saveOverlayOn(false);
    showOverlay(scene);
    expect(sent).toHaveBeenLastCalledWith(null);
  });

  it('clears the marks when turned off during a scan, and brings the last ones back', () => {
    const stop = followOverlaySetting();
    showOverlay(scene);
    change(false);
    expect(sent).toHaveBeenLastCalledWith(null);
    change(true);
    expect(sent).toHaveBeenLastCalledWith(scene);
    stop();
    expect(listeners.size).toBe(0);
  });

  it("doesn't bring back marks of a shop that closed while it was off", () => {
    followOverlaySetting();
    showOverlay(scene);
    change(false);
    showOverlay(null);
    change(true);
    expect(sent).toHaveBeenLastCalledWith(null);
  });
});
