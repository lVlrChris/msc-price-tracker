import { describe, expect, it } from 'vitest';
import type { SyncStatus } from '../../shared/types';
import { syncText } from './sync-text';

const now = new Date('2026-12-20T15:00:00Z');
const on: Extract<SyncStatus, { on: true }> = {
  on: true,
  address: 'https://sync.example.com',
  state: 'up-to-date',
  error: null,
  syncedAt: new Date('2026-12-20T12:00:00Z'),
  waiting: 0,
  received: 0,
  paused: [],
};

describe('syncText', () => {
  it('says when it last synced, and with what', () => {
    expect(syncText(on, now)).toEqual({
      value: 'Up to date',
      help: 'Last synced 3h ago. With sync.example.com.',
    });
  });

  it('says what waits while the server is away', () => {
    const { help } = syncText({ ...on, state: 'offline', waiting: 1 }, now);
    expect(help).toBe("Last synced 3h ago. 1 change waits here until it's back.");
    expect(syncText({ ...on, state: 'offline', syncedAt: null, waiting: 1200 }, now).help).toBe(
      "1,200 changes wait here until it's back.",
    );
  });

  it('counts down what it sends, and up what it receives', () => {
    expect(syncText({ ...on, state: 'syncing', waiting: 3400 }, now).help).toContain('3,400 to go');
    expect(syncText({ ...on, state: 'syncing', received: 150 }, now).help).toContain(
      '150 received',
    );
  });
});
