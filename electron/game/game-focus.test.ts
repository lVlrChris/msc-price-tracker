import { describe, expect, it } from 'vitest';
import type { GameFocusConfig } from '../../shared/types.js';
import { focusAction, isGame, isGameFocusConfig } from './game-focus.js';

const config = (changes: Partial<GameFocusConfig> = {}): GameFocusConfig => ({
  mode: 'raise',
  windowName: 'MapleStory',
  canStartScan: true,
  ...changes,
});

describe('focusAction', () => {
  it.each([
    // mode, panel open, can start a scan, what happens
    ['off', true, true, null],
    ['off', false, true, null],
    ['raise', true, true, 'raise'],
    ['raise', false, true, null],
    ['open', true, true, 'raise'],
    ['open', false, true, 'open'],
    ['open', false, false, null],
  ] as const)('%s, panel open %s, can scan %s: %s', (mode, panelOpen, canStartScan, action) => {
    expect(focusAction(config({ mode, canStartScan }), panelOpen)).toBe(action);
  });
});

describe('isGame', () => {
  it('is the game when the title is the one picked in setup', () => {
    expect(isGame('MapleStory', config())).toBe(true);
    expect(isGame('Scanning · MapleStory Price Tracker', config())).toBe(false);
    expect(isGame(null, config())).toBe(false);
    expect(isGame('', config({ windowName: null }))).toBe(false);
  });
});

describe('isGameFocusConfig', () => {
  it('accepts what the main window sends', () => {
    expect(isGameFocusConfig(config())).toBe(true);
    expect(isGameFocusConfig(config({ mode: 'off', windowName: null }))).toBe(true);
  });

  it('refuses anything else', () => {
    expect(isGameFocusConfig(null)).toBe(false);
    expect(isGameFocusConfig({ ...config(), mode: 'always' })).toBe(false);
    expect(isGameFocusConfig({ ...config(), windowName: 3 })).toBe(false);
    expect(isGameFocusConfig({ mode: 'raise', windowName: 'MapleStory' })).toBe(false);
  });
});
