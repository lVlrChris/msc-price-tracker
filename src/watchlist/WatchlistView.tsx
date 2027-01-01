import { useCallback, useEffect, useRef, useState } from 'react';
import type { ItemRef, WatchlistEntry } from '../../shared/types';
import { dataStrength } from '../prices/data-strength';
import { formatAgo, formatAgoShort, formatMesosShort, formatPlace } from '../ui/format';
import { countLabel } from '../prices/headline';
import { CloseIcon, WarningIcon } from '../ui/icons';
import { ItemIcon } from '../ui/ItemIcon';
import { MesoGlyph } from '../ui/MesoGlyph';
import { TargetEditor } from '../prices/TargetEditor';
import { atOrBelowTarget, orderWatchlist } from './watchlist-order';
import { SkeletonRows } from '../ui/Skeleton';
import { useSyncedData } from '../use-synced-data';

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

  const load = useCallback(() => {
    window.shellApi
      .getWatchlistOverview()
      .then((result) => setEntries(orderWatchlist(result)))
      .catch((err) => setError(errorText(err)));
  }, []);
  useEffect(load, [load]);
  useSyncedData(['watchlist', 'visit', 'price-fix'], load); // visits and fixes bring its prices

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

  // The watch you last took off, kept so Undo can put it back with its target. One at a
  // time: taking off another replaces it. It lasts until you leave the page, not on a timer,
  // so looking at the game for a minute doesn't cost you the undo.
  const [removed, setRemoved] = useState<WatchlistEntry | null>(null);
  const undoButton = useRef<HTMLButtonElement>(null);
  // Whose remove button gets the focus once Undo brings its row back.
  const refocusRemove = useRef<number | null>(null);

  const remove = async (entry: WatchlistEntry) => {
    try {
      await window.shellApi.unwatchItem(entry.itemId); // false: already gone, which is fine
    } catch (err) {
      setError(errorText(err));
      return;
    }
    setEntries((prev) => prev && prev.filter((e) => e.itemId !== entry.itemId));
    setRemoved(entry);
  };

  // The button you pressed is gone with its row, so the focus moves to Undo rather than
  // falling back to the top of the page.
  useEffect(() => {
    if (removed) undoButton.current?.focus();
  }, [removed]);

  // Watches it again with the same target and note. The row keeps the prices it had, which
  // are still this week's: nothing about the listings changed.
  const undo = async () => {
    if (!removed) return;
    const entry = removed;
    try {
      await window.shellApi.watchItem(entry.itemId, {
        targetPrice: entry.targetPrice,
        note: entry.note,
      });
    } catch (err) {
      setError(errorText(err));
      return;
    }
    refocusRemove.current = entry.itemId;
    setRemoved(null);
    setEntries(
      (prev) => prev && orderWatchlist([...prev.filter((e) => e.itemId !== entry.itemId), entry]),
    );
  };

  const actions: RowActions = {
    onOpen,
    onSetTarget: setTarget,
    onRemove: (entry) => void remove(entry),
    requestFocus: (itemId) => {
      refocus.current = itemId;
    },
    takeFocus: (itemId) => {
      if (refocus.current !== itemId) return false;
      refocus.current = null;
      return true;
    },
    takeRemoveFocus: (itemId) => {
      if (refocusRemove.current !== itemId) return false;
      refocusRemove.current = null;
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
        {/* Always there, even empty, so screen readers announce what goes into it. It sits
            in the heading's spare width, so it never pushes the rows down. */}
        <p className="watch-removed" role="status">
          {removed ? (
            <>
              <span className="watch-removed-text">
                Stopped watching <span className="watch-removed-name">{removed.name}</span>
              </span>
              <button ref={undoButton} className="link" onClick={() => void undo()}>
                Undo
              </button>
            </>
          ) : null}
        </p>
      </header>
      {error ? <p className="error">{error}</p> : null}
      {entries === null && !error ? (
        <SkeletonRows count={5} label="Loading your watchlist" />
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
  onRemove: (entry: WatchlistEntry) => void; // take it off the watchlist
  requestFocus: (itemId: number) => void; // this row's target gets the focus next
  takeFocus: (itemId: number) => boolean; // true once, if this row's target should take it
  takeRemoveFocus: (itemId: number) => boolean; // true once, after Undo brought this row back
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
  const { onOpen, onSetTarget, onRemove, requestFocus, takeFocus, takeRemoveFocus } = actions;
  const { itemId, name, targetPrice, cheapest, asking, npcPrice } = entry;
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
      {/* What an NPC pays sits under the target, so the two compare at a glance. */}
      <span className="watch-target-cell">
        <TargetEditor
          name={name}
          targetPrice={targetPrice}
          prices={{ lowest: cheapest?.unitPrice ?? null, npc: npcPrice }}
          onSave={(target) => onSetTarget(itemId, target)}
          requestFocus={() => requestFocus(itemId)}
          takeFocus={() => takeFocus(itemId)}
        />
        {npcPrice !== null && npcPrice > 0 ? (
          <span className="watch-npc">
            NPC pays <span className="num">{formatMesosShort(npcPrice)}</span>
          </span>
        ) : null}
      </span>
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
      <button
        // A ref callback runs when the button is drawn: a row Undo just brought back takes
        // the focus here, where you left it.
        ref={(button) => {
          if (button && takeRemoveFocus(itemId)) button.focus();
        }}
        className="icon-button watch-remove"
        aria-label={`Stop watching ${name}`}
        title="Stop watching"
        onClick={() => onRemove(entry)}
      >
        <CloseIcon size={16} />
      </button>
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
