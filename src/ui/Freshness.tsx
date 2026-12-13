import type { TabRead } from '../../shared/types';
import { formatAgo } from './format';

const TAB_ORDER = ['Equip', 'Use', 'Set Up', 'Etc'];

// "Use 2m ago · Etc 5m ago · Equip not read yet · Storage 3m ago": how fresh each part of what
// the scan read from your inventory and storage is. A part never read is said in Ink at 600, so
// it isn't missed. The Inventory and Crafting pages both put it under their heading.
export function Freshness({ tabs }: { tabs: TabRead[] }) {
  const readAt = (owner: string, tab: string) =>
    tabs.find((t) => t.owner === owner && t.tab === tab)?.readAt ?? null;
  const parts = [
    ...TAB_ORDER.map((tab) => ({ label: tab, at: readAt('character', tab) })),
    { label: 'Storage', at: readAt('storage', 'All') },
  ];
  return (
    <p className="inventory-freshness muted-text">
      {parts.map(({ label, at }, i) => (
        <span key={label}>
          {i > 0 ? <span aria-hidden="true"> · </span> : null}
          {label}{' '}
          {at ? (
            <span title={at.toLocaleString()}>{formatAgo(at)}</span>
          ) : (
            <span className="inventory-unread">not read yet</span>
          )}
        </span>
      ))}
    </p>
  );
}
