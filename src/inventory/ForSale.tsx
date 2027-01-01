import type { ItemRef, SettledRow } from '../../shared/types';
import type { ShopStock } from '../../shared/own-shop';
import { rowIsUnsure } from '../scan/shop-reader';
import { pricedBundle } from '../scan/stack';
import { formatMesos, formatMesosShort, roundMesos } from '../ui/format';
import { WarningIcon } from '../ui/icons';
import { ItemIcon } from '../ui/ItemIcon';
import { MesoGlyph } from '../ui/MesoGlyph';
import { SoldCoin } from '../ui/SoldCoin';
import { afterFee, salesOf } from './shop-sales';
import { cheapestElsewhere } from './shop-stock';

// What your own shop has for sale, in its own order, each with the cheapest price this week in the
// shops you scanned; then what sold (docs/own-shop-plan.md).
export function ForSale({ stock, onOpen }: { stock: ShopStock; onOpen: (item: ItemRef) => void }) {
  const sales = salesOf(stock);
  const count = sales.sold.length + sales.others.length;
  return (
    <>
      <ol className="scan-rows" aria-label="For sale">
        {stock.rows.map((settled, i) =>
          settled.row.soldOut ? null : (
            // Two listings can be identical, so a row goes by its place in the shop.
            <ForSaleLine
              key={i}
              settled={settled}
              bought={sales.partly.get(settled) ?? 0}
              onOpen={onOpen}
            />
          ),
        )}
      </ol>
      {stock.complete ? null : (
        <p className="sell-more">Scroll through your shop to read the rest.</p>
      )}
      {count > 0 || sales.received > 0 ? (
        <>
          <h2 className="sell-heading">
            Sold{' '}
            <span
              className="num"
              title={
                sales.exact
                  ? "The game's own total, after its 3% fee"
                  : 'After the 3% fee. Open Sold Items in the game for its own total.'
              }
            >
              {formatMesos(sales.received)} received
            </span>
          </h2>
          <ol className="scan-rows" aria-label="Sold">
            {sales.sold.map(({ settled, buyers }, i) => (
              <SoldLine key={i} settled={settled} buyers={buyers} onOpen={onOpen} />
            ))}
            {sales.others.map(({ name, buyer, count: bought }, i) => (
              <li key={`other-${i}`} className="scan-row sell-line sold">
                <ItemIcon itemId={null} />
                <span className="row-name">
                  <span className="name-text">{name}</span>
                </span>
                <span className="row-details">
                  {bought.toLocaleString('en-GB')} to {buyer}
                </span>
              </li>
            ))}
          </ol>
        </>
      ) : null}
    </>
  );
}

// A listing that sold: what it went for, and who bought it once you've opened Sold Items.
function SoldLine({
  settled: { row, item, name },
  buyers,
  onOpen,
}: {
  settled: SettledRow;
  buyers: string[];
  onOpen: (item: ItemRef) => void;
}) {
  return (
    <li className="scan-row sell-line sold">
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
            <SoldCoin />
            <span className="price num">{formatMesos(row.price)}</span>
            <span className="sr-only"> mesos, sold</span>
          </>
        )}
      </span>
      <span className="row-details">
        {buyers.length > 0 ? `to ${buyers.join(', ')}` : <span className="sold-tag">sold</span>}
      </span>
      <span className="row-each num">
        {row.price === null ? '' : `${formatMesos(afterFee(row.price))} after the fee`}
      </span>
    </li>
  );
}

function ForSaleLine({
  settled,
  bought,
  onOpen,
}: {
  settled: SettledRow;
  bought: number; // sold from it so far, with more left
  onOpen: (item: ItemRef) => void;
}) {
  const { row, item, name } = settled;
  const unsure = rowIsUnsure(settled);
  const elsewhere = cheapestElsewhere(settled);
  const bundle = pricedBundle(row.bundle, item.itemId);
  const each = bundle > 1 ? ' each' : '';
  const classes = ['scan-row', 'sell-line'];
  if (elsewhere?.under) classes.push('undercut');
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
            <MesoGlyph mesos={row.price} size={16} />
            <span className="price num">{formatMesos(row.price)}</span>
            <span className="sr-only"> mesos</span>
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
        {bought > 0 ? <span className="sold-tag num">{bought} sold</span> : null}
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
