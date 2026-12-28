import { describe, expect, it } from 'vitest';
import type { CaptureSource, SyncStatus } from '../../shared/types';
import { aboutLine, alertsLine, developerLine, gameLine, syncLine } from './settings-menu';

const game = { id: 'window:1:0', name: 'MapleStory' } as CaptureSource;
const other = { id: 'window:2:0', name: 'Notepad' } as CaptureSource;

describe('gameLine', () => {
  it('claims nothing while the windows are being listed', () => {
    expect(gameLine(null, 'MapleStory', true)).toBe('…');
    expect(gameLine(null, null, false)).toBe('…');
  });

  it('needs setup when the window or the calibration is missing, open or not', () => {
    expect(gameLine([game], null, true)).toBe('Needs setup');
    expect(gameLine([game], 'MapleStory', false)).toBe('Needs setup');
    expect(gameLine([], 'MapleStory', false)).toBe('Needs setup');
  });

  it('says whether the game is open once both are set', () => {
    expect(gameLine([other, game], 'MapleStory', true)).toBe('Ready to scan');
    expect(gameLine([other], 'MapleStory', true)).toBe('Game not open');
  });
});

describe('alertsLine', () => {
  it('names the sound and its volume, or Off', () => {
    expect(alertsLine('Confirmation 1', 0.6)).toBe('Confirmation 1 · 60%');
    expect(alertsLine('Confirmation 1', 0.55)).toBe('Confirmation 1 · 55%');
    expect(alertsLine(null, 0.6)).toBe('Off');
  });
});

describe('syncLine', () => {
  const on: Extract<SyncStatus, { on: true }> = {
    on: true,
    address: 'https://sync.example.com',
    state: 'up-to-date',
    error: null,
    syncedAt: null,
    waiting: 0,
    received: 0,
    paused: [],
  };

  it('says off, and nothing before the first answer', () => {
    expect(syncLine(null)).toBe('…');
    expect(syncLine({ on: false })).toBe('Off');
  });

  it('follows the state', () => {
    expect(syncLine(on)).toBe('Up to date');
    expect(syncLine({ ...on, state: 'offline' })).toBe('Server not reached');
  });

  it("doesn't call it up to date while a kind is on hold", () => {
    const paused = [{ kind: 'training' as const, why: 'newer-format' as const }];
    expect(syncLine({ ...on, paused })).toBe('Partly on hold');
    expect(syncLine({ ...on, paused, state: 'offline' })).toBe('Server not reached');
  });
});

describe('aboutLine', () => {
  it('gives the version, until an update is ready', () => {
    expect(aboutLine(null, null)).toBe('…');
    expect(aboutLine('1.8.0', null)).toBe('Version 1.8.0');
    expect(aboutLine('1.8.0', '1.9.0')).toBe('Update 1.9.0 is ready');
  });
});

describe('developerLine', () => {
  it('says which tools are on', () => {
    expect(developerLine(false, false)).toBe('Off');
    expect(developerLine(true, false)).toBe('Test frames on');
    expect(developerLine(false, true)).toBe('Timings on');
    expect(developerLine(true, true)).toBe('Frames and timings on');
  });
});
