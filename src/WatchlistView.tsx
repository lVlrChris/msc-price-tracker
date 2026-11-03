import { useEffect, useId, useRef, useState } from 'react';
import type { ItemRef, WatchlistEntry } from '../shared/types';
import { dataStrength } from './data-strength';
import {
  formatAgo,
  formatAgoShort,
  formatMesos,
  formatMesosShort,
  formatPlace,
  parseMesos,
} from './format';
import { countLabel } from './headline';
import { WarningIcon } from './icons';
import { ItemIcon } from './ItemIcon';
import { MesoGlyph } from './MesoGlyph';
import { atOrBelowTarget, orderWatchlist } from './watchlist-order';

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

type Props = {
  onOpen: (item: ItemRef) => void; // show the item in Lookup
  onLookup: () => void; // go to Lookup, to find something to watch
};

// Everything you watch, with the cheapest price per unit this week and where it was.
// Items you could buy at your target now come first, under their own heading.
export function WatchlistView({ onOpen, onLookup }: Props) {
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
            Open an item in Lookup and press Watch on its card. It shows up here with the cheapest
            price this week and where to find it.
          </p>
          <button className="link" onClick={onLookup}>
            Go to Lookup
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
  // The row isn't one big button (unlike Lookup's): the target gets its own control.
  return (
    <li className="watch-row">
      <button
        className="watch-open"
        onClick={() => onOpen({ itemId, name })}
        title={`Open ${name} in Lookup`}
      >
        <ItemIcon itemId={itemId} />
        <span className="item-name">{name}</span>
      </button>
      <TargetCell
        name={name}
        targetPrice={targetPrice}
        lowest={cheapest?.unitPrice ?? null}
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

// What the price rests on, like Lookup's list: the apricot mark when it's too little.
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

// The target, edited in place: click it, type a price ("1.5m"), Enter saves, Esc cancels.
// Clicking away saves a valid price and drops anything else. Empty clears the target.
function TargetCell({
  name,
  targetPrice,
  lowest,
  onSave,
  requestFocus,
  takeFocus,
}: {
  name: string;
  targetPrice: number | null;
  lowest: number | null; // the cheapest price each this week, offered as a first target
  onSave: (targetPrice: number | null) => Promise<void>;
  requestFocus: () => void;
  takeFocus: () => boolean;
}) {
  // null while not editing; otherwise what's in the input.
  const [draft, setDraft] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  // A ref, not state: Enter and then the blur from clicking away can both arrive before a
  // re-render, and the second must see that a save is already running.
  const saving = useRef(false);
  const button = useRef<HTMLButtonElement>(null);
  const hintId = useId();

  // Back to the target button when an edit ended from the keyboard. Also runs when the row
  // was just drawn anew in the other group.
  useEffect(() => {
    if (draft === null && takeFocus()) button.current?.focus();
  }, [draft, takeFocus]);

  // Ends editing. `keyboard`: it ended with Enter or Esc, so the focus comes back here.
  // Not after a click elsewhere: that click put the focus where it wanted it.
  const stop = (keyboard: boolean) => {
    if (keyboard) requestFocus();
    setDraft(null);
    setProblem(null);
  };

  const save = async (fromBlur: boolean) => {
    if (draft === null || saving.current) return;
    const text = draft.trim();
    const value = text === '' ? null : parseMesos(text);
    if (text !== '' && value === null) {
      if (fromBlur) stop(false);
      else setProblem('Not a price: try 800 or 1.5m');
      return;
    }
    if (value === targetPrice) return stop(!fromBlur);
    saving.current = true;
    try {
      // Set before saving: the save re-sorts the list, which may draw this row anew.
      if (!fromBlur) requestFocus();
      await onSave(value);
      stop(!fromBlur);
    } catch (err) {
      setProblem(errorText(err));
    } finally {
      saving.current = false;
    }
  };

  if (draft === null) {
    return (
      <span className="watch-target">
        <button
          ref={button}
          className="target-button"
          onClick={() => setDraft(startingText(targetPrice, lowest))}
          title={targetPrice === null ? 'Set a target price' : 'Change the target price'}
        >
          {targetPrice === null ? (
            <span className="muted-text">no target</span>
          ) : (
            <>
              <span className="muted-text">target </span>
              <span className="num">{formatMesosShort(targetPrice)}</span>
            </>
          )}
        </button>
      </span>
    );
  }

  return (
    <span className="watch-target editing">
      <input
        className="target-input num"
        value={draft}
        autoFocus
        onFocus={(e) => e.target.select()}
        onChange={(e) => {
          setDraft(e.target.value);
          setProblem(null);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') void save(false);
          if (e.key === 'Escape') stop(true);
        }}
        onBlur={() => void save(true)}
        placeholder="e.g. 1.5m"
        aria-label={`Target price for ${name}, per unit`}
        aria-invalid={problem !== null}
        aria-describedby={hintId}
      />
      <span id={hintId} className={problem ? 'target-hint problem' : 'target-hint'} role="status">
        {problem ?? 'Enter saves · Esc cancels'}
      </span>
    </span>
  );
}

// What the input starts with: the target to change, or else this week's lowest price, so
// "buy at today's price" is one Enter away. Exact, not "13.5k": the short form of 13,499
// would save as 13,500. Rounded up to whole mesos, since targets are whole and a target
// just above the lowest still counts it as at target.
function startingText(targetPrice: number | null, lowest: number | null): string {
  if (targetPrice !== null) return formatMesos(targetPrice);
  if (lowest !== null) return formatMesos(Math.max(1, Math.ceil(lowest)));
  return '';
}
