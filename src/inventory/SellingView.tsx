import { useEffect, useRef } from 'react';
import type { ItemRef, ShopListItem } from '../../shared/types';
import { countLabel } from '../prices/headline';
import { CheckIcon, WarningIcon } from '../ui/icons';
import { ItemIcon } from '../ui/ItemIcon';
import { formatMesos, formatMesosShort } from '../ui/format';
import { hoverLine, type HoverState } from '../vision/hover-line';
import { MesoGlyph } from '../ui/MesoGlyph';
import { PriceEditor } from '../prices/PriceEditor';
import { sellPresets, sellRows, type SellRow } from './sell-list';
import { newEntry, npcFloor, SHOP_SIZE, shopLines, shopTotal, type ShopLine } from './shop-list';
import type { ShopStock } from '../../shared/own-shop';
import { ForSale } from './ForSale';
import { stockTotal } from './shop-stock';
import { useInventoryOverview } from './use-inventory-overview';

// The scan panel while your own shop is open (docs/selling-plan.md): the item you last hovered in
// your inventory or storage, with what it goes for, and the shop you mean to set up. You type it
// into the game's To sell box yourself; the app only watches.

export type Focus = { itemId: number; name: string };

type Props = {
  focus: Focus | null; // the item last hovered; it stays after the tooltip goes
  hover: HoverState;
  stock: ShopStock | null; // what the shop has for sale; null until it's read
  onOpen: (item: ItemRef) => void; // show an item in Prices
};

// A price each: two decimals below 10 mesos, whole mesos above, as the Inventory tab writes them.
const each = (mesos: number) =>
  mesos < 10 ? mesos.toFixed(2) : formatMesosShort(Math.round(mesos));

const per = (bundle: number) => (bundle > 1 ? `per ${bundle}` : 'each');

// What to type in the To sell box: "3 × 100" bundles, or "12 items".
const countText = (line: Pick<ShopLine, 'bundle' | 'bundles' | 'quantity'>) =>
  line.bundle > 1
    ? `${line.bundles} × ${line.bundle}`
    : `${line.quantity.toLocaleString('en-GB')} ${line.quantity === 1 ? 'item' : 'items'}`;

export function SellingView({ focus, hover, stock, onOpen }: Props) {
  const { overview, error, saveLine } = useInventoryOverview();
  const rows = overview ? sellRows(overview.items) : [];
  const rowOf = new Map(rows.map((row) => [row.itemId, row]));
  const lines = overview ? shopLines(overview.shopList, rows) : [];
  const { earns } = shopTotal(lines);
  const onList = `${lines.length} of ${SHOP_SIZE} on your list`;
  // Once the shop holds something, that comes first; your list follows, for what's still to go in.
  const selling = stock !== null && stock.rows.length > 0;
  const forSale = stockTotal(stock?.rows ?? []);
  const focusLine = focus ? (lines.find((line) => line.itemId === focus.itemId) ?? null) : null;

  return (
    <section className="scan-shop selling" aria-label="Your shop">
      <div className="shop-head">
        <h1 className="shop-title">Your shop</h1>
        <p className="shop-meta">
          {selling ? (
            <>
              <span className="num">{forSale.count} for sale</span>
              <span className="num">{formatMesos(forSale.earns)} if everything sells</span>
            </>
          ) : (
            <>
              <span className="num">{onList}</span>
              {earns > 0 ? (
                <span className="num">{formatMesos(earns)} if everything sells</span>
              ) : null}
            </>
          )}
        </p>
      </div>
      <HoverLine hover={hover} />
      <FocusedItem
        focus={focus}
        row={focus ? (rowOf.get(focus.itemId) ?? null) : null}
        line={focusLine}
        full={lines.length >= SHOP_SIZE}
        loaded={overview !== null}
        onOpen={onOpen}
        onSave={(line) => void saveLine(line)}
      />
      {error ? <p className="scan-empty error">{error}</p> : null}
      {overview && lines.length === 0 && !selling ? (
        <p className="scan-empty muted-text">
          Nothing on your list yet. Add the item you hover, or tick items in the Inventory tab.
        </p>
      ) : (
        <div className="sell-lists">
          {selling ? <ForSale stock={stock} onOpen={onOpen} /> : null}
          {selling && lines.length > 0 ? (
            <h2 className="sell-heading">
              Your list <span className="num">{onList}</span>
            </h2>
          ) : null}
          <ol className="scan-rows" aria-label="Your list">
            {lines.map((line) => (
              <ListLine
                key={line.itemId}
                line={line}
                focused={line.itemId === focus?.itemId}
                onOpen={onOpen}
              />
            ))}
          </ol>
        </div>
      )}
    </section>
  );
}

// One line, always there, so the block under it never moves. A miss is said plainly in Ink with
// the Warning mark; a good read is a Muted tick, as a good read is in the shop's rows.
function HoverLine({ hover }: { hover: HoverState }) {
  const { text, miss } = hoverLine(hover);
  return (
    <p className={`sell-hover${miss ? ' miss' : ''}`} title={text} aria-live="polite">
      {miss ? (
        <WarningIcon size={14} aria-hidden />
      ) : hover.kind === 'item' ? (
        <CheckIcon size={14} aria-hidden />
      ) : null}
      <span>{text}</span>
    </p>
  );
}

type FocusedItemProps = {
  focus: Focus | null;
  row: SellRow | null; // what you have of it, with this week's prices; null when not read yet
  line: ShopLine | null; // its line on your list
  full: boolean; // the list has all 18
  loaded: boolean;
  onOpen: (item: ItemRef) => void;
  onSave: (line: ShopListItem) => void;
};

// One fixed-height block, whatever is hovered, so hovering never moves the list under it.
function FocusedItem({ focus, row, line, full, loaded, onOpen, onSave }: FocusedItemProps) {
  if (!focus) {
    return (
      <div className="sell-focus empty">
        <p className="muted-text">Hover an item in your inventory to see what it goes for.</p>
      </div>
    );
  }
  const bundle = line?.bundle ?? row?.bundle ?? 1;
  const suggested = row?.suggested ?? null;
  const have = row ? haveText(row) : loaded ? 'Not read from your inventory yet' : '';
  return (
    <div className="sell-focus" aria-live="polite">
      <ItemIcon itemId={focus.itemId} />
      <span className="sell-focus-name">
        <button
          className="row-name-link"
          title={`Open ${focus.name} in Prices`}
          onClick={() => onOpen({ itemId: focus.itemId, name: focus.name })}
        >
          <span className="name-text">{focus.name}</span>
        </button>
      </span>
      <span className="sell-focus-have">{have}</span>
      <span className="row-figure sell-focus-price" title={suggestionTitle(row)}>
        {suggested !== null ? (
          <>
            <MesoGlyph mesos={suggested} size={18} />
            <span className="price num">{each(suggested)}</span>
            <span className="sr-only"> mesos each, suggested</span>
          </>
        ) : (
          <span className="muted-text">no price yet</span>
        )}
      </span>
      <span className="sell-focus-each">{suggested !== null ? 'suggested, each' : ''}</span>
      <span className="sell-focus-facts">{row ? <Facts row={row} /> : null}</span>
      <span className="sell-focus-list">
        {line ? (
          <ListedLine line={line} row={row} onSave={onSave} />
        ) : row ? (
          <AddLine row={row} full={full} bundle={bundle} onSave={onSave} />
        ) : null}
      </span>
    </div>
  );
}

function haveText(row: SellRow): string {
  if (row.stored === 0) return `${row.carrying.toLocaleString('en-GB')} carrying`;
  if (row.carrying === 0) return `${row.stored.toLocaleString('en-GB')} in storage`;
  return `${row.carrying.toLocaleString('en-GB')} carrying · ${row.stored.toLocaleString('en-GB')} in storage`;
}

function suggestionTitle(row: SellRow | null): string | undefined {
  if (!row || row.suggested === null) return 'Nobody listed it this week';
  if (row.atNpcPrice) return 'What an NPC pays: the market is below it';
  if (row.oddlyCheap) return 'Just under the next cheapest: the cheapest stands alone';
  return 'Just under the cheapest this week';
}

// This week's figures each, as the Inventory tab gives them, then what the price rests on.
function Facts({ row }: { row: SellRow }) {
  const npc = row.context.npcPrice;
  const figures = [
    { label: 'cheapest', value: row.cheapest },
    { label: 'typical', value: row.typical },
    { label: 'sold', value: row.soldFor },
    { label: 'NPC pays', value: npc !== null && npc > 0 ? npc : null },
  ].filter((figure) => figure.value !== null);
  const { asking } = row.context;
  return (
    <>
      {row.strength === 'low' ? (
        <span className="sell-low" title={`Low data: ${countLabel('asking', asking.count)}`}>
          <WarningIcon size={14} />
          Low data
        </span>
      ) : null}
      {row.oddlyCheap ? (
        <span className="sell-low" title="A listing far below the rest was left out">
          <WarningIcon size={14} />
          Odd low price left out
        </span>
      ) : null}
      {figures.length === 0 ? <span>Nobody listed it this week</span> : null}
      {figures.map(({ label, value }) => (
        <span key={label}>
          {label} <span className="num">{each(value!)}</span>
        </span>
      ))}
    </>
  );
}

// Its line on your list: the quantity, and the price per bundle, set the way the Inventory tab
// sets it.
function ListedLine({
  line,
  row,
  onSave,
}: {
  line: ShopLine;
  row: SellRow | null;
  onSave: (line: ShopListItem) => void;
}) {
  const npc = npcFloor(line, row?.context.npcPrice ?? null);
  const count = countText(line);
  return (
    <>
      <span className="sell-listed">
        On your list: <span className="num">{count}</span>
        {npc?.under ? (
          <span className="sell-npc"> · NPC pays more: {formatMesosShort(npc.price)}</span>
        ) : null}
      </span>
      <PriceEditor
        className="inventory-price-editor"
        value={line.price}
        suffix={line.bundle > 1 ? ` ${per(line.bundle)}` : ''}
        empty="set a price"
        buttonTitle="Change the price"
        panelTitle={line.bundle > 1 ? `Price per ${line.bundle}` : 'Price, each'}
        ariaLabel={`Price for ${line.name}`}
        presets={row ? sellPresets(row, line.bundle) : []}
        onSave={async (price) => {
          if (price !== null) onSave({ ...line, price });
        }}
      />
    </>
  );
}

// Not on your list: add it the way ticking it in the Inventory tab does, with everything you have
// at the suggested price.
function AddLine({
  row,
  full,
  bundle,
  onSave,
}: {
  row: SellRow;
  full: boolean;
  bundle: number;
  onSave: (line: ShopListItem) => void;
}) {
  const entry = newEntry(row);
  const why = full
    ? `Your list has all ${SHOP_SIZE}`
    : !entry
      ? `You have less than a bundle of ${bundle}`
      : null;
  // "2 × 100 for 410,000", "412 at 179 each", or "1, price to set".
  const comes = !entry
    ? null
    : entry.price === null
      ? `${countText({ ...entry, bundles: entry.quantity / entry.bundle })}, price to set`
      : entry.bundle > 1
        ? `${entry.quantity / entry.bundle} × ${entry.bundle} for ${formatMesos(entry.price)}`
        : `${entry.quantity.toLocaleString('en-GB')} at ${formatMesos(entry.price)} each`;
  return (
    <>
      <span className="sell-listed muted-text">{why ?? (comes ? `Comes in as ${comes}` : '')}</span>
      <button
        disabled={why !== null}
        title={why ?? undefined}
        onClick={() => entry && onSave(entry)}
      >
        Add to shop
      </button>
    </>
  );
}

const STATUS_TEXT: Record<ShopLine['status'], ((line: ShopLine) => string) | null> = {
  gone: () => 'No longer in your inventory',
  short: (line) => `You have ${line.have.toLocaleString('en-GB')}`,
  fetch: (line) => `${line.stored.toLocaleString('en-GB')} in storage: fetch them first`,
  ready: null,
};

// A list line as a ledger row: what to type into the To sell box, the price on the right.
function ListLine({
  line,
  focused,
  onOpen,
}: {
  line: ShopLine;
  focused: boolean;
  onOpen: (item: ItemRef) => void;
}) {
  const ref = useRef<HTMLLIElement>(null);
  // The line you're hovering comes into view, without moving the panel when it already shows.
  useEffect(() => {
    if (focused) ref.current?.scrollIntoView({ block: 'nearest' });
  }, [focused]);
  const status = STATUS_TEXT[line.status]?.(line) ?? null;
  const count = countText(line);
  return (
    <li
      ref={ref}
      className={focused ? 'scan-row sell-line focused' : 'scan-row sell-line'}
      aria-current={focused ? 'true' : undefined}
    >
      <ItemIcon itemId={line.itemId} />
      <span className="row-name">
        <button
          className="row-name-link"
          title={`Open ${line.name} in Prices`}
          onClick={() => onOpen({ itemId: line.itemId, name: line.name })}
        >
          <span className="name-text">{line.name}</span>
        </button>
      </span>
      <span className="row-figure">
        {line.price === null ? (
          <span className="muted-text">no price</span>
        ) : (
          <>
            <MesoGlyph mesos={line.price} size={16} />
            <span className="price num">{formatMesos(line.price)}</span>
            <span className="sr-only"> mesos {per(line.bundle)}</span>
          </>
        )}
      </span>
      <span className="row-details">
        <span className="num">{count}</span>
        {status ? (
          <span className={line.status === 'fetch' ? undefined : 'row-doubt'}>
            {line.status !== 'fetch' ? <WarningIcon size={14} /> : null}
            {status}
          </span>
        ) : null}
      </span>
      <span className="row-each">
        {line.price !== null && line.bundle > 1 ? per(line.bundle) : ''}
      </span>
    </li>
  );
}
