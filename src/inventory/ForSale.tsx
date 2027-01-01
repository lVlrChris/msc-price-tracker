import type { ItemRef, SettledRow } from '../../shared/types';
import type { ShopStock } from '../../shared/own-shop';
import { rowIsUnsure } from '../scan/shop-reader';
import { pricedBundle } from '../scan/stack';
import { formatMesos, formatMesosShort, roundMesos } from '../ui/format';
import { WarningIcon } from '../ui/icons';
import { ItemIcon } from '../ui/ItemIcon';
import { MesoGlyph } from '../ui/MesoGlyph';
import { SoldCoin } from '../ui/SoldCoin';
import { cheapestElsewhere } from './shop-stock';

// What your own shop has for sale, in its own order, each with the cheapest price this week in the
// shops you scanned (docs/own-shop-plan.md).
export function ForSale({ stock, onOpen }: { stock: ShopStock; onOpen: (item: ItemRef) => void }) {
  return (
    <>
      <ol className="scan-rows" aria-label="For sale">
        {stock.rows.map((settled, i) => (
          // Two listings can be identical, so a row goes by its place in the shop.
          <ForSaleLine key={i} settled={settled} onOpen={onOpen} />
        ))}
      </ol>
      {stock.complete ? null : (
        <p className="sell-more">Scroll through your shop to read the rest.</p>
      )}
    </>
  );
}

function ForSaleLine({
  settled,
  onOpen,
}: {
  settled: SettledRow;
  onOpen: (item: ItemRef) => void;
}) {
  const { row, item, name } = settled;
  const unsure = rowIsUnsure(settled);
  const elsewhere = cheapestElsewhere(settled);
  const bundle = pricedBundle(row.bundle, item.itemId);
  const each = bundle > 1 ? ' each' : '';
  const classes = ['scan-row', 'sell-line'];
  if (elsewhere?.under) classes.push('undercut');
  if (row.soldOut) classes.push('sold');
  const compared = !elsewhere
    ? null
    : elsewhere.price === null
      ? 'Not seen in other shops this week'
      : `${elsewhere.under ? 'Cheaper elsewhere:' : 'Cheapest elsewhere'} ${formatMesos(roundMesos(elsewhere.price))}${each}`;
  return (
    <li className={classes.join(' ')}>
      <ItemIcon itemId={item.itemId} />
      <span className="row-name">
        <button
          className="row-name-link"
          title={`Open ${name} in Prices`}
          onClick={() => onOpen(item)}
        >
          <span className="name-text">{name || 'Unnamed item'}</span>
        </button>
      </span>
      <span className="row-figure">
        {row.price === null ? (
          <span className="muted-text">no price</span>
        ) : (
          <>
            {row.soldOut ? <SoldCoin /> : <MesoGlyph mesos={row.price} size={16} />}
            <span className="price num">{formatMesos(row.price)}</span>
            <span className="sr-only"> mesos{row.soldOut ? ', sold' : ''}</span>
          </>
        )}
      </span>
      <span className="row-details">
        {unsure ? (
          <span className="row-doubt">
            <WarningIcon size={14} />
            {row.price === null ? "Couldn't read the price" : 'Hover it in the game to check it'}
          </span>
        ) : null}
        {row.soldOut ? <span className="sold-tag">sold</span> : null}
        {compared ? (
          <span className={elsewhere?.under ? 'row-say num' : 'num'}>{compared}</span>
        ) : null}
      </span>
      <span className="row-each num">
        {bundle > 1 && row.price !== null
          ? `${bundle} × ${formatMesosShort(roundMesos(row.price / bundle))}`
          : ''}
      </span>
    </li>
  );
}
