import { describe, expect, it } from 'vitest';
import { historyMove, type Place, type View } from './navigation';

const at = (view: View): Place => ({ view, opened: null });
const item = { itemId: 1, name: 'Jr. Necki Skin' };

describe('historyMove', () => {
  it('adds a stop when the tab changes', () => {
    expect(historyMove(at('lookup'), at('watchlist'))).toBe('push');
  });

  it('adds nothing for the tab already shown', () => {
    expect(historyMove(at('watchlist'), at('watchlist'))).toBe('none');
  });

  it('adds a stop for each item opened, even the one already shown', () => {
    const first: Place = { view: 'lookup', opened: { item, request: 1 } };
    const again: Place = { view: 'lookup', opened: { item, request: 2 } };
    expect(historyMove(first, again)).toBe('push');
  });

  it('adds a stop when setup opens or a tab leaves it', () => {
    const setup = at({ setup: 'window', purpose: 'scan' });
    expect(historyMove(at('lookup'), setup)).toBe('push');
    expect(historyMove(setup, at('watchlist'))).toBe('push');
  });

  it('keeps setup as one stop when its step changes', () => {
    const window = at({ setup: 'window', purpose: 'scan' });
    const calibrate = at({ setup: 'calibrate', purpose: 'scan' });
    expect(historyMove(window, calibrate)).toBe('replace');
  });

  it('adds nothing when the same setup step is asked for again', () => {
    const setup = at({ setup: 'window', purpose: 'scan' });
    expect(historyMove(setup, at({ setup: 'window', purpose: 'scan' }))).toBe('none');
  });
});
