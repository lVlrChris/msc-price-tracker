import type { SyncPause, SyncStatus } from '../../shared/types';
import { formatAgo } from '../ui/format';

// What Settings → Sync says about how it's going. Being offline is normal (the VPN is off, the
// server restarts), so it's told plainly and not as an error.

type On = Extract<SyncStatus, { on: true }>;

const number = (count: number) => count.toLocaleString('en-US');
const host = (address: string) => address.replace(/^https?:\/\//, '');

export function syncText(status: On, now: Date = new Date()): { value: string; help: string } {
  const { address, state, error, syncedAt, waiting, received } = status;
  const last = syncedAt ? `Last synced ${formatAgo(syncedAt, now)}. ` : '';
  const changes = waiting === 1 ? '1 change waits' : `${number(waiting)} changes wait`;
  switch (state) {
    case 'starting':
      return { value: 'Connecting…', help: `With ${host(address)}.` };
    case 'syncing':
      return {
        value: received > 0 ? 'Receiving…' : 'Sending…',
        help:
          received > 0
            ? `${number(received)} received so far. You can keep using the app.`
            : `${number(waiting)} to go. You can keep using the app.`,
      };
    case 'up-to-date':
      return { value: 'Up to date', help: `${last}With ${host(address)}.` };
    case 'offline':
      return {
        value: "The server can't be reached",
        help: `${last}${waiting > 0 ? `${changes} here until it's back.` : "It tries again by itself. Changes wait here until it's back."}`,
      };
    case 'not-paired':
      return {
        value: 'Not paired anymore',
        help: 'The server doesn’t know this device: it was removed, or the server is new. Pair it again to go on. Changes made here are kept.',
      };
    case 'failing':
      return { value: 'Sync has a problem', help: `${error ?? ''} It tries again by itself.` };
  }
}

const KINDS: Record<SyncPause['kind'], string> = {
  'shop-list': 'My shop',
  'inventory-tab': 'Inventory',
  watchlist: 'Watchlist',
  'craft-plan': 'Craft list',
  visit: 'Prices',
  'price-fix': 'Price corrections',
  training: 'Training',
};
const REASONS: Record<SyncPause['why'], string> = {
  'newer-format': 'Another device has a newer version of the app. Update this one to go on.',
  'unknown-items':
    "It has an item, map or recipe this app can't find in maplestory.io's lists yet. It tries again by itself.",
  unreadable: "Something from another device can't be read. Updating the app may help.",
};

export const pauseText = ({ kind, why }: SyncPause) => ({ name: KINDS[kind], why: REASONS[why] });
