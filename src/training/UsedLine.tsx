import { ItemIcon } from '../ui/ItemIcon';
import { formatMesos } from '../ui/format';
import { totalWorth, type LootRow } from './loot-worth';
import { useArranged } from './use-arranged';

// More kinds than this don't fit beside the total at the panel's width; the rest are counted.
const MOST_SHOWN = 3;

function costOf({ name, count, price }: LootRow): string {
  const cost = price ? `${formatMesos(price.each)} · ${price.from}` : 'no price';
  return `${name}: ${formatMesos(count)} × ${cost}`;
}

// What you used up in this map, on one line that never scrolls away: what cost the most first, and
// what it all cost at the right. Its names and prices show when you point at it. `rows` is null
// until the quick slots have been read, and `priced` false while the prices load.
export function UsedLine({ rows, priced }: { rows: LootRow[] | null; priced: boolean }) {
  const arranged = useArranged(rows ?? [], priced);
  const rest = arranged.slice(MOST_SHOWN);
  const cost = totalWorth(arranged);

  return (
    <section className="used-line num" aria-label="Used in this map">
      <span className="muted-text">Used</span>
      {arranged.length === 0 ? (
        <span className="muted-text">{rows ? 'nothing yet' : 'waiting for the quick slots'}</span>
      ) : (
        <>
          <ul>
            {arranged.slice(0, MOST_SHOWN).map((row) => (
              <li key={row.name} title={costOf(row)}>
                <ItemIcon itemId={row.itemId} />
                <span className="sr-only">{row.name}</span>
                {formatMesos(row.count)}
              </li>
            ))}
            {rest.length > 0 ? (
              <li className="muted-text" title={rest.map(costOf).join('\n')}>
                +{rest.length}
              </li>
            ) : null}
          </ul>
          {cost !== null ? (
            <strong>−{formatMesos(cost)}</strong>
          ) : (
            <span className="muted-text">{priced ? 'no price' : '—'}</span>
          )}
        </>
      )}
    </section>
  );
}
