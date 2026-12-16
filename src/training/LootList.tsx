import { useRef, useState } from 'react';
import { ItemIcon } from '../ui/ItemIcon';
import { formatMesos } from '../ui/format';
import { arrange, type LootPrices, type LootRow } from './loot-worth';
import { useSlidingRows } from './use-sliding-rows';

// What you picked up in this map, the most valuable first. `prices` is null while they load: then
// the rows stand in the order they dropped, with no word yet on what they're worth.
export function LootList({ rows, prices }: { rows: LootRow[]; prices: LootPrices | null }) {
  // The order shown, kept so a row only moves when it clearly passes another (arrange). Updated
  // during render, React's pattern for state that follows a prop.
  const [order, setOrder] = useState<string[]>([]);
  const arranged = arrange(rows, order);
  const names = arranged.map((row) => row.name);
  if (prices && names.join('\n') !== order.join('\n')) setOrder(names);

  const list = useRef<HTMLUListElement>(null);
  useSlidingRows(list, order);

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
