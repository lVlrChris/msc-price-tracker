import { useRef } from 'react';
import { ItemIcon } from '../ui/ItemIcon';
import { formatMesos } from '../ui/format';
import type { LootPrices, LootRow } from './loot-worth';
import { useArranged } from './use-arranged';
import { useSlidingRows } from './use-sliding-rows';

// What you picked up in this map, the most valuable first. `prices` is null while they load: then
// the rows stand in the order they dropped, with no word yet on what they're worth.
export function LootList({ rows, prices }: { rows: LootRow[]; prices: LootPrices | null }) {
  const arranged = useArranged(rows, prices !== null);
  const list = useRef<HTMLUListElement>(null);
  useSlidingRows(
    list,
    arranged.map((row) => row.name),
  );

  return (
    <ul className="loot-list num" ref={list} aria-label="Loot in this map">
      {arranged.map((row) => {
        const { itemId, name, count, price, worth } = row;
        const asked = itemId === null || prices?.has(itemId);
        return (
          <li key={name} data-key={name}>
            <ItemIcon itemId={itemId} />
            <span className="item-name" title={name}>
              {name}
            </span>
            <span className="loot-count">{formatMesos(count)}</span>
            {price ? (
              <span className="loot-sum">
                {formatMesos(count)} × {formatMesos(price.each)} · {price.from}
              </span>
            ) : null}
            {worth !== null ? (
              <strong className="loot-worth">{formatMesos(worth)}</strong>
            ) : (
              <span className="loot-worth muted-text">{asked ? 'no price' : ''}</span>
            )}
          </li>
        );
      })}
    </ul>
  );
}
