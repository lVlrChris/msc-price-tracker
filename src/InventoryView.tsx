import { useState, useEffect } from 'react';
import type { InventoryOverview, ItemRef, NeedsLook, ShopListItem, TabRead } from '../shared/types';
import { formatAgo, formatAgoShort, formatMesos, formatMesosShort } from './format';
import { countLabel } from './headline';
import { CloseIcon, WarningIcon } from './icons';
import { ItemIcon } from './ItemIcon';
import { MesoGlyph } from './MesoGlyph';
import { PriceEditor } from './PriceEditor';
import { sellPresets, sellRows, TYPES, type SellRow } from './sell-list';
import {
  newEntry,
  npcFloor,
  parseQuantity,
  SHOP_SIZE,
  shopLines,
  shopTotal,
  type ShopLine,
} from './shop-list';

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

// A price each: two decimals below 10 mesos, whole mesos above, as the rest of the app writes them.
const each = (mesos: number) =>
  mesos < 10 ? mesos.toFixed(2) : formatMesosShort(Math.round(mesos));

type Props = { onOpen: (item: ItemRef) => void }; // show an item in Prices

// What you have, best earners first, and the shop you mean to set up from it. You type the shop
// into the game yourself: the app only watches the game. See docs/inventory-plan.md.
export function InventoryView({ onOpen }: Props) {
  const [overview, setOverview] = useState<InventoryOverview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showCaptured, setShowCaptured] = useState(false);
  const [type, setType] = useState<string | null>(null); // an item category, or all

  // Loads again whenever the window comes back to the front: a scan may have read more meanwhile.
  useEffect(() => {
    let current = true;
    const load = () =>
      window.shellApi
        .getInventoryOverview()
        .then((result) => {
          if (current) setOverview(result);
        })
        .catch((err) => {
          if (current) setError(errorText(err));
        });
    void load();
    window.addEventListener('focus', load);
    return () => {
      current = false;
      window.removeEventListener('focus', load);
    };
  }, []);

  // Saves a shop line and shows it at once. A refused save puts the list back as it was.
  const saveLine = async (line: ShopListItem) => {
    const before = overview;
    setOverview(
      (prev) =>
        prev && {
          ...prev,
          shopList: prev.shopList.some((e) => e.itemId === line.itemId)
            ? prev.shopList.map((e) => (e.itemId === line.itemId ? line : e))
            : [...prev.shopList, line],
        },
    );
    try {
      setError(null);
      await window.shellApi.setShopListEntry({
        itemId: line.itemId,
        quantity: line.quantity,
        bundle: line.bundle,
        price: line.price,
      });
    } catch (err) {
      setOverview(before);
      setError(errorText(err));
    }
  };

  // Takes lines out at once, one call each: a shop holds 18, so there's no need for a batch.
  const removeLines = async (itemIds: number[]) => {
    const gone = new Set(itemIds);
    setOverview(
      (prev) => prev && { ...prev, shopList: prev.shopList.filter((e) => !gone.has(e.itemId)) },
    );
    try {
      setError(null);
      await Promise.all(itemIds.map((itemId) => window.shellApi.removeShopListEntry(itemId)));
    } catch (err) {
      setError(errorText(err));
    }
  };
  const removeLine = (itemId: number) => removeLines([itemId]);

  if (!overview) {
    return (
      <section className="inventory-page" aria-busy={!error}>
        <InventoryHeading count={null} tabs={[]} />
        {error ? <p className="error">{error}</p> : <div className="row-skeleton" />}
      </section>
    );
  }

  const all = sellRows(overview.items);
  // Only the item rows: the shop panel and Needs a look stay as they are, as in Prices.
  const rows = type === null ? all : all.filter((row) => row.category === type);
  const lines = shopLines(overview.shopList, all);
  const rowOf = new Map(all.map((row) => [row.itemId, row]));
  const listed = new Set(lines.map((line) => line.itemId));
  const full = lines.length >= SHOP_SIZE;
  const nothingRead = overview.tabs.length === 0;

  return (
    <section className="inventory-page" aria-labelledby="inventory-title">
      <InventoryHeading count={all.length} tabs={overview.tabs} />
      {error ? <p className="error">{error}</p> : null}
      {nothingRead ? (
        <div className="inventory-empty">
          <p>Nothing read from your inventory yet.</p>
          <p className="muted-text">
            Start a scan and open your inventory, then click through the Equip, Use, Set Up and Etc
            tabs. Open storage too, and leave it a moment. What you have shows up here, with a price
            to sell it at.
          </p>
        </div>
      ) : (
        <div className="inventory">
          <div className="inventory-list">
            <div className="inventory-filters">
              <div className="filters" role="group" aria-label="Type">
                <button
                  className={type === null ? 'active' : undefined}
                  aria-pressed={type === null}
                  onClick={() => setType(null)}
                >
                  All
                </button>
                {TYPES.map(({ label, category }) => (
                  <button
                    key={category}
                    className={type === category ? 'active' : undefined}
                    aria-pressed={type === category}
                    onClick={() => setType(type === category ? null : category)}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <div className="filters" role="group" aria-label="Show">
                <button
                  className={showCaptured ? 'active' : undefined}
                  aria-pressed={showCaptured}
                  onClick={() => setShowCaptured((on) => !on)}
                  title="Each item's slot as the scan saw it, beside the icon it was matched to"
                >
                  Show captured
                </button>
              </div>
            </div>
            <div className={showCaptured ? 'list-scroll captured' : 'list-scroll'}>
              <div className="inventory-head" role="presentation">
                <span aria-hidden="true" />
                <h3>Can sell</h3>
                <span className="num-head">Have</span>
                <span className="num-head">This week</span>
                <span className="num-head">Suggested</span>
                <span className="num-head">Earns</span>
                <span className="num-head">Evidence</span>
              </div>
              <ul className="item-list">
                {rows.map((row) => (
                  <SellLine
                    key={row.itemId}
                    row={row}
                    listed={listed.has(row.itemId)}
                    full={full}
                    showCaptured={showCaptured}
                    onOpen={onOpen}
                    onAdd={(line) => void saveLine(line)}
                    onRemove={(itemId) => void removeLine(itemId)}
                  />
                ))}
              </ul>
              {rows.length === 0 ? (
                <p className="muted-text empty-line">
                  {all.length === 0
                    ? 'No items recognised yet.'
                    : 'None of your items are this type.'}
                </p>
              ) : null}
              <NeedsALook slots={overview.needsLook} />
            </div>
          </div>
          <ShopPanel
            lines={lines}
            rowOf={rowOf}
            onSave={(line) => void saveLine(line)}
            onRemove={(itemId) => void removeLine(itemId)}
            onRemoveAll={(itemIds) => void removeLines(itemIds)}
          />
        </div>
      )}
    </section>
  );
}

const TAB_ORDER = ['Equip', 'Use', 'Set Up', 'Etc'];

// "Use 2m ago · Etc 5m ago · Equip not read yet · Storage 3m ago": how fresh each part is.
function InventoryHeading({ count, tabs }: { count: number | null; tabs: TabRead[] }) {
  const readAt = (owner: string, tab: string) =>
    tabs.find((t) => t.owner === owner && t.tab === tab)?.readAt ?? null;
  const parts = [
    ...TAB_ORDER.map((tab) => ({ label: tab, at: readAt('character', tab) })),
    { label: 'Storage', at: readAt('storage', 'All') },
  ];
  return (
    <header className="inventory-heading">
      <h2 id="inventory-title">Inventory</h2>
      {count !== null ? (
        <span className="muted-text num">
          {count} {count === 1 ? 'item' : 'items'}
        </span>
      ) : null}
      {tabs.length > 0 ? (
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
      ) : null}
    </header>
  );
}

type SellLineProps = {
  row: SellRow;
  listed: boolean;
  full: boolean;
  showCaptured: boolean;
  onOpen: (item: ItemRef) => void;
  onAdd: (line: ShopListItem) => void;
  onRemove: (itemId: number) => void;
};

function SellLine({ row, listed, full, showCaptured, onOpen, onAdd, onRemove }: SellLineProps) {
  const { itemId, name, carrying, stored, quantity, suggested, bundle, bundlePrice, worth } = row;
  const entry = newEntry(row);
  const why =
    entry === null
      ? bundle > 1
        ? `Fewer than one bundle of ${bundle}`
        : 'How many you have isn’t known yet'
      : full && !listed
        ? `Your shop is full: it holds ${SHOP_SIZE} items`
        : undefined;
  return (
    <li className={listed ? 'inventory-row listed' : 'inventory-row'}>
      <input
        type="checkbox"
        checked={listed}
        disabled={!listed && (entry === null || full)}
        title={why}
        aria-label={listed ? `Take ${name} out of your shop` : `Put ${name} in your shop`}
        onChange={() => (listed ? onRemove(itemId) : entry && onAdd(entry))}
      />
      <span className="inventory-pictures">
        <ItemIcon itemId={itemId} />
        {showCaptured ? <Captured picture={row.picture} label={`${name} as captured`} /> : null}
      </span>
      <span className="item-text">
        <button
          className="inventory-name"
          onClick={() => onOpen({ itemId, name })}
          title={`Open ${name} in Prices`}
        >
          {name}
        </button>
        <span className="inventory-where muted-text">
          {stored === 0
            ? 'carrying'
            : carrying === 0
              ? 'in storage · fetch it first'
              : `${carrying} carrying · ${stored} in storage`}
        </span>
        {row.oddlyCheap && row.context.farBelow !== null ? (
          <span className="inventory-odd">
            <WarningIcon size={14} />
            One listing at {each(row.context.farBelow)} stands alone, so this goes by the next one.
          </span>
        ) : null}
        {row.atNpcPrice ? (
          <span className="inventory-npc muted-text">
            Sell to an NPC: it pays <span className="num">{each(row.context.npcPrice!)}</span>
            {row.bundle > 1 ? ' each' : ''}
          </span>
        ) : null}
      </span>
      <span className="num inventory-have">{quantity.toLocaleString('en-GB')}</span>
      <Market row={row} />
      {suggested !== null && bundlePrice !== null ? (
        <span className="inventory-price">
          <span className="price-cell">
            <MesoGlyph mesos={suggested} size={20} />
            <span className="price num">{each(suggested)}</span>
            {bundle > 1 ? <span className="per-unit">/ea</span> : null}
          </span>
          {bundle > 1 ? (
            <span className="muted-text small num">
              {bundle} for {formatMesos(bundlePrice)}
            </span>
          ) : null}
        </span>
      ) : (
        <span className="inventory-price muted-text small">no price yet</span>
      )}
      <span className="num inventory-earns">{worth !== null ? formatMesosShort(worth) : ''}</span>
      <Evidence row={row} />
    </li>
  );
}

// This week's prices each, as the Prices item panel gives them: a seller wants all three.
function Market({ row }: { row: SellRow }) {
  const figures = [
    { label: 'cheapest', value: row.cheapest },
    { label: 'typical', value: row.typical },
    { label: 'sold', value: row.soldFor },
  ].filter((figure) => figure.value !== null);
  if (figures.length === 0) return <span className="inventory-market" />;
  return (
    <span className="inventory-market">
      {figures.map(({ label, value }) => (
        <span key={label}>
          <span className="muted-text">{label} </span>
          <span className="num">{each(value!)}</span>
        </span>
      ))}
    </span>
  );
}

// What the price rests on, as the Prices view and the Watchlist say it.
function Evidence({ row }: { row: SellRow }) {
  const { asking } = row.context;
  if (row.strength === 'none') return <span className="evidence">never seen</span>;
  if (row.strength === 'stale') return <span className="evidence">none this week</span>;
  const label = countLabel('asking', asking.count);
  if (row.strength === 'low') {
    const sellers = `${asking.sellers} ${asking.sellers === 1 ? 'seller' : 'sellers'}`;
    return (
      <span className="evidence low" title={`Low data: ${label} from ${sellers}`}>
        <WarningIcon size={14} />
        <span className="sr-only">Low data: </span>
        {label}
      </span>
    );
  }
  return <span className="evidence">{label}</span>;
}

// A slot as the scan captured it, number and all, drawn at twice its size.
function Captured({ picture, label }: { picture: string; label: string }) {
  return (
    <span className="inventory-captured">
      <img src={picture} alt={label} draggable={false} />
    </span>
  );
}

const PLACES: Record<string, string> = { All: 'Storage' };

function NeedsALook({ slots }: { slots: NeedsLook[] }) {
  if (slots.length === 0) return null;
  return (
    <details className="unidentified inventory-needs" open>
      <summary>
        Needs a look <span className="muted-text num">{slots.length}</span>
      </summary>
      <p className="muted-text small">
        Slots the scan couldn't name, so they stay off the list. Hover a scroll in the game for a
        second and it gets its name. The others match no item the app knows.
      </p>
      <ul className="item-list">
        {slots.map((slot) => (
          <li key={`${slot.owner} ${slot.tab} ${slot.slot}`} className="inventory-look">
            <Captured picture={slot.picture} label="The slot as captured" />
            <span>
              {slot.state === 'shared'
                ? `One of ${slot.possible} items with this icon`
                : 'Not recognised'}
            </span>
            <span className="muted-text small">
              {PLACES[slot.tab] ?? `${slot.tab} tab`}
              {slot.quantity !== null ? ` · ${slot.quantity}` : ''}
            </span>
            <span className="age">
              <span className="age-long">{formatAgo(slot.seenAt)}</span>
              <span className="age-short">{formatAgoShort(slot.seenAt)}</span>
            </span>
          </li>
        ))}
      </ul>
    </details>
  );
}

function ShopPanel({
  lines,
  rowOf,
  onSave,
  onRemove,
  onRemoveAll,
}: {
  lines: ShopLine[];
  rowOf: Map<number, SellRow>;
  onSave: (line: ShopListItem) => void;
  onRemove: (itemId: number) => void;
  onRemoveAll: (itemIds: number[]) => void;
}) {
  const { earns: total, unpriced } = shopTotal(lines);
  const toFetch = lines.filter((line) => line.status === 'fetch').length;
  const gone = lines.filter((line) => line.status === 'gone').map((line) => line.itemId);
  return (
    <aside className="inventory-shop" aria-labelledby="shop-title">
      <header className="inventory-shop-heading">
        <h3 id="shop-title">My shop</h3>
        <span className="muted-text num">
          {lines.length} of {SHOP_SIZE}
        </span>
      </header>
      {lines.length === 0 ? (
        <p className="muted-text">
          Tick what you want to sell. Each one comes in at the suggested price, with everything you
          have, and you can change both here. Something nobody listed this week comes in without a
          price, for you to set.
        </p>
      ) : (
        <>
          <p className="muted-text small">
            Type each line into the game's To sell box: the number of items, the price and the items
            per bundle.
          </p>
          {gone.length > 0 ? (
            <p className="inventory-gone small">
              <WarningIcon size={14} />
              <span>
                {gone.length === 1 ? '1 item is' : `${gone.length} items are`} no longer in your
                inventory.{' '}
                <button className="link" onClick={() => onRemoveAll(gone)}>
                  {gone.length === 1 ? 'Take it out' : 'Take them out'}
                </button>
              </span>
            </p>
          ) : null}
          <ul className="item-list">
            {lines.map((line) => (
              <ShopLineRow
                key={line.itemId}
                line={line}
                row={rowOf.get(line.itemId) ?? null}
                onSave={onSave}
                onRemove={onRemove}
              />
            ))}
          </ul>
          <div className="inventory-total">
            <span>If everything sells</span>
            <span className="price-cell">
              <MesoGlyph mesos={total} />
              <strong className="price num">{formatMesos(total)}</strong>
            </span>
          </div>
          {unpriced > 0 ? (
            <p className="muted-text small">
              {unpriced === 1 ? '1 item' : `${unpriced} items`} without a price yet, left out of
              this.
            </p>
          ) : null}
          {toFetch > 0 ? (
            <p className="muted-text small">
              {toFetch === 1 ? '1 item' : `${toFetch} items`} to fetch from storage first.
            </p>
          ) : null}
        </>
      )}
    </aside>
  );
}

const STATUS_TEXT: Record<ShopLine['status'], ((line: ShopLine) => string) | null> = {
  gone: () => 'No longer in your inventory',
  short: (line) => `You have ${line.have.toLocaleString('en-GB')}`,
  fetch: (line) => `${line.stored.toLocaleString('en-GB')} in storage: fetch them first`,
  ready: null,
};

function ShopLineRow({
  line,
  row,
  onSave,
  onRemove,
}: {
  line: ShopLine;
  row: SellRow | null; // what you have of it now, with this week's prices; null when it's gone
  onSave: (line: ShopListItem) => void;
  onRemove: (itemId: number) => void;
}) {
  const status = STATUS_TEXT[line.status]?.(line) ?? null;
  const npc = npcFloor(line, row?.context.npcPrice ?? null);
  return (
    <li className="inventory-line">
      <ItemIcon itemId={line.itemId} />
      <span className="item-text">
        <span className="item-name">{line.name}</span>
        {status ? (
          <span className={line.status === 'fetch' ? 'muted-text small' : 'inventory-status small'}>
            {line.status !== 'fetch' ? <WarningIcon size={14} /> : null}
            {status}
          </span>
        ) : null}
      </span>
      <span className="inventory-fields">
        <Field
          key={`items ${line.quantity}`}
          label={line.bundle > 1 ? `Items, in bundles of ${line.bundle}` : 'Items'}
          value={line.quantity.toLocaleString('en-GB')}
          parse={(text) => parseQuantity(text, line.bundle)}
          refusal={line.bundle > 1 ? `Whole bundles of ${line.bundle}` : 'A whole number'}
          onSave={(quantity) => onSave({ ...line, quantity })}
        />
        <span className="inventory-field">
          <span className="muted-text">
            {line.bundle > 1 ? `Price per ${line.bundle}` : 'Price each'}
          </span>
          <PriceEditor
            className="inventory-price-editor"
            value={line.price}
            empty="set a price"
            buttonTitle="Change the price"
            panelTitle={line.bundle > 1 ? `Price per ${line.bundle}` : 'Price, each'}
            ariaLabel={`Price for ${line.name}`}
            presets={row ? sellPresets(row, line.bundle) : []}
            onSave={async (price) => {
              if (price !== null) onSave({ ...line, price });
            }}
          />
          {/* For the bundle, like the price above it. Under it, an NPC pays more than your
              buyer would: said in Ink at 600, as the scan panel says it, with no mark. */}
          {npc ? (
            <span className={npc.under ? 'inventory-npc under' : 'inventory-npc'}>
              {npc.under ? 'NPC pays more: ' : 'NPC pays '}
              <span className="num">{formatMesosShort(npc.price)}</span>
            </span>
          ) : null}
        </span>
      </span>
      <button
        className="icon-button"
        aria-label={`Take ${line.name} out of your shop`}
        title="Take out of your shop"
        onClick={() => onRemove(line.itemId)}
      >
        <CloseIcon size={16} />
      </button>
    </li>
  );
}

// A small input that saves on Enter or when you leave it, and says so when it can't read you. Its
// parent gives it the saved value as its key, so a new value starts it afresh.
function Field({
  label,
  value,
  parse,
  refusal,
  onSave,
}: {
  label: string;
  value: string;
  parse: (text: string) => number | null;
  refusal: string;
  onSave: (value: number) => void;
}) {
  const [text, setText] = useState(value);
  const [refused, setRefused] = useState(false);

  const commit = () => {
    if (text === value) return;
    const parsed = parse(text);
    if (parsed === null) {
      setRefused(true);
      return;
    }
    setRefused(false);
    onSave(parsed);
  };

  return (
    <label className="inventory-field">
      <span className="muted-text">{label}</span>
      <input
        className={refused ? 'num refused' : 'num'}
        value={text}
        inputMode="decimal"
        aria-invalid={refused}
        onChange={(e) => {
          setText(e.target.value);
          setRefused(false);
        }}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') commit();
          if (e.key === 'Escape') {
            setText(value);
            setRefused(false);
          }
        }}
      />
      {refused ? <span className="inventory-refusal">{refusal}</span> : null}
    </label>
  );
}
