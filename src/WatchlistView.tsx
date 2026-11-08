import { useEffect, useRef, useState } from 'react';
import type { ItemRef, WatchlistEntry } from '../shared/types';
import { dataStrength } from './data-strength';
import { formatAgo, formatAgoShort, formatMesosShort, formatPlace } from './format';
import { countLabel } from './headline';
import { WarningIcon } from './icons';
import { ItemIcon } from './ItemIcon';
import { MesoGlyph } from './MesoGlyph';
import { TargetEditor } from './TargetEditor';
import { atOrBelowTarget, orderWatchlist } from './watchlist-order';

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

type Props = {
  onOpen: (item: ItemRef) => void; // show the item in Prices
  onGoToPrices: () => void; // go to Prices, to find something to watch
};

// Everything you watch, with the cheapest price per unit this week and where it was.
// Items you could buy at your target now come first, under their own heading.
export function WatchlistView({ onOpen, onGoToPrices }: Props) {
  const [entries, setEntries] = useState<WatchlistEntry[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    window.shellApi
      .getWatchlistOverview()
      .then((result) => setEntries(orderWatchlist(result)))
      .catch((err) => setError(errorText(err)));
  }, []);

  // Saves a target (null clears it). The list sorts again, so a row that now reaches its
  // target moves up under "At or below your target" straight away.
  const setTarget = async (itemId: number, targetPrice: number | null) => {
    await window.shellApi.watchItem(itemId, { targetPrice });
    setEntries(
      (prev) =>
        prev && orderWatchlist(prev.map((e) => (e.itemId === itemId ? { ...e, targetPrice } : e))),
    );
  };
  // Whose target gets the keyboard focus back after an edit ends with Enter or Esc. Kept
  // here, not in the row: saving can move a row to the other group, where React draws it
  // anew, and the new row picks the focus up from this.
  const refocus = useRef<number | null>(null);
  const actions: RowActions = {
    onOpen,
    onSetTarget: setTarget,
    requestFocus: (itemId) => {
      refocus.current = itemId;
    },
    takeFocus: (itemId) => {
      if (refocus.current !== itemId) return false;
      refocus.current = null;
      return true;
    },
  };

  const atTarget = entries?.filter(atOrBelowTarget) ?? [];
  const rest = entries?.filter((entry) => !atOrBelowTarget(entry)) ?? [];

  return (
    <section className="watchlist" aria-labelledby="watchlist-title">
      <header className="watchlist-heading">
        <h2 id="watchlist-title">Watchlist</h2>
        {entries && entries.length > 0 ? (
          <span className="muted-text num">
            {entries.length} {entries.length === 1 ? 'item' : 'items'}
          </span>
        ) : null}
      </header>
      {error ? <p className="error">{error}</p> : null}
      {entries === null && !error ? (
        <ul className="item-list" aria-busy="true">
          {[0, 1, 2].map((i) => (
            <li key={i} className="row-skeleton" />
          ))}
        </ul>
      ) : entries && entries.length === 0 ? (
        <div className="watchlist-empty">
          <p>Nothing on your watchlist yet.</p>
          <p className="muted-text">
            Open an item in Prices and press Watch on its card. It shows up here with the cheapest
            price this week and where to find it.
          </p>
          <button className="link" onClick={onGoToPrices}>
            Go to Prices
          </button>
        </div>
      ) : entries ? (
        <>
          {atTarget.length > 0 ? (
            <WatchGroup title="At or below your target" entries={atTarget} actions={actions} />
          ) : null}
          <WatchGroup
            title={atTarget.length > 0 ? 'Watching' : null}
            entries={rest}
            actions={actions}
          />
        </>
      ) : null}
    </section>
  );
}

type RowActions = {
  onOpen: (item: ItemRef) => void;
  onSetTarget: (itemId: number, targetPrice: number | null) => Promise<void>;
  requestFocus: (itemId: number) => void; // this row's target gets the focus next
  takeFocus: (itemId: number) => boolean; // true once, if this row's target should take it
};

function WatchGroup({
  title,
  entries,
  actions,
}: {
  title: string | null;
  entries: WatchlistEntry[];
  actions: RowActions;
}) {
  if (entries.length === 0) return null;
  return (
    <>
      {title ? <h3 className="watch-group">{title}</h3> : null}
      <ul className="item-list">
        {entries.map((entry) => (
          <WatchRow key={entry.itemId} entry={entry} actions={actions} />
        ))}
      </ul>
    </>
  );
}

function WatchRow({ entry, actions }: { entry: WatchlistEntry; actions: RowActions }) {
  const { onOpen, onSetTarget, requestFocus, takeFocus } = actions;
  const { itemId, name, targetPrice, cheapest, asking } = entry;
  const place = cheapest ? formatPlace(cheapest.mapName, cheapest.channel) : null;
  // The row isn't one big button (unlike a Prices row): the target gets its own control.
  return (
    <li className="watch-row">
      <button
        className="watch-open"
        onClick={() => onOpen({ itemId, name })}
        title={`Open ${name} in Prices`}
      >
        <ItemIcon itemId={itemId} />
        <span className="item-name">{name}</span>
      </button>
      <TargetEditor
        name={name}
        targetPrice={targetPrice}
        prices={{ lowest: cheapest?.unitPrice ?? null }}
        onSave={(target) => onSetTarget(itemId, target)}
        requestFocus={() => requestFocus(itemId)}
        takeFocus={() => takeFocus(itemId)}
      />
      {cheapest ? (
        <span
          className="price-cell"
          title={
            cheapest.bundleSize !== null && cheapest.bundleSize > 1
              ? `${cheapest.bundleSize} for ${formatMesosShort(cheapest.price)}`
              : undefined
          }
        >
          <MesoGlyph mesos={cheapest.unitPrice} />
          <span className="price num">{formatMesosShort(cheapest.unitPrice)}</span>
          {cheapest.bundleSize !== null && cheapest.bundleSize > 1 ? (
            <span className="per-unit">/ea</span>
          ) : null}
        </span>
      ) : (
        <span className="price-cell" />
      )}
      <Evidence asking={asking} />
      <span
        className="watch-where"
        title={
          cheapest
            ? `${[cheapest.seller, place].filter(Boolean).join(', ')}: ${cheapest.shopTitle}`
            : undefined
        }
      >
        {cheapest ? (
          <>
            {cheapest.seller}
            <span aria-hidden="true"> · </span>
            <span className="sr-only">{place ? ', at ' : ', shop '}</span>
            {place ?? cheapest.shopTitle}
          </>
        ) : null}
      </span>
      <Age at={cheapest?.at ?? asking.lastSeen} />
    </li>
  );
}

// What the price rests on, like the Prices list: the apricot mark when it's too little.
function Evidence({ asking }: { asking: WatchlistEntry['asking'] }) {
  const strength = dataStrength(asking);
  if (strength === 'none') return <span className="evidence">never seen</span>;
  if (strength === 'stale') return <span className="evidence">none this week</span>;
  const label = countLabel('asking', asking.count);
  if (strength === 'low') {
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

function Age({ at }: { at: Date | null }) {
  if (!at) return <span className="age" />;
  return (
    <span className="age">
      <span className="age-long">{formatAgo(at)}</span>
      <span className="age-short">{formatAgoShort(at)}</span>
    </span>
  );
}
