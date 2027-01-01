import { memo, useCallback, useEffect, useRef, useState } from 'react';
import type { DataSummary, ItemRef, ItemSummary, UnidentifiedName } from '../../shared/types';
import { cardLoader, PREFETCH_DELAY_MS } from './card-data';
import { formatAgo, formatMesosShort } from '../ui/format';
import { countLabel, headline, sellerLabel, type Headline } from './headline';
import { CloseIcon, SearchIcon, WarningIcon } from '../ui/icons';
import { ItemCard } from './ItemCard';
import { ItemIcon } from '../ui/ItemIcon';
import { itemKey } from './item-ref';
import { MesoGlyph } from '../ui/MesoGlyph';
import { Sparkline } from './Sparkline';
import { formatPercent, MIN_TREND_DAYS, priceTrend } from './trend';
import { SkeletonRows } from '../ui/Skeleton';
import { UnidentifiedList } from './UnidentifiedList';
import { WatchedMark } from '../ui/WatchButton';
import { useSyncedData } from '../use-synced-data';

const SEARCH_DELAY_MS = 200;
const LIST_LIMIT = 200; // how many items listItems sends (electron/prices/prices.ts)

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

type Props = {
  // Opened from the scan panel: searched for by name, so it's in the list, and selected.
  initialItem: ItemRef | null;
  onScan: () => void;
};

export function PricesView({ initialItem, onScan }: Props) {
  const [search, setSearch] = useState(initialItem?.name ?? '');
  const [items, setItems] = useState<ItemSummary[] | null>(null);
  const [unidentified, setUnidentified] = useState<UnidentifiedName[]>([]);
  const [selected, setSelected] = useState<ItemRef | null>(initialItem);
  const [summary, setSummary] = useState<DataSummary | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Watched items by id, with their target price (null: no target). Kept here, not in the
  // card, so the list's marks and the card's button always agree.
  const [watched, setWatched] = useState<Map<number, number | null>>(new Map());
  const [watchedOnly, setWatchedOnly] = useState(false);
  const [hideLowData, setHideLowData] = useState(false);
  // Bumped when prices arrive from another device, so what's on screen loads again.
  const [arrivals, setArrivals] = useState(0);
  useSyncedData(['visit', 'price-fix'], () => {
    cardLoader.outdate();
    setArrivals((n) => n + 1);
  });
  const searchInput = useRef<HTMLInputElement>(null);
  const prefetchTimer = useRef<number | undefined>(undefined);

  // Resting the pointer on a row starts loading its card ahead of the preload, so the click
  // finds it ready. A failed load is left for the click, which tries again and shows the error.
  // useCallback with no dependencies keeps these the same functions on every render, so
  // memo on ItemRow sees unchanged props (docs/learning/r13-use-memo-and-use-callback.md).
  const prefetch = useCallback((item: ItemRef) => {
    clearTimeout(prefetchTimer.current);
    prefetchTimer.current = window.setTimeout(
      () => cardLoader.load(item).catch(() => {}),
      PREFETCH_DELAY_MS,
    );
  }, []);
  const cancelPrefetch = useCallback(() => clearTimeout(prefetchTimer.current), []);

  const isWatched = (item: ItemRef) => item.itemId !== null && watched.has(item.itemId);

  // Updates go through `prev`: a reply can arrive after another click changed the map.
  const toggleWatch = (item: ItemRef) => {
    // A const, unlike item.itemId, stays narrowed to number inside the callbacks below.
    const { itemId } = item;
    if (itemId === null) return; // a cut-off name with no item can't be watched
    if (watched.has(itemId)) {
      window.shellApi
        .unwatchItem(itemId)
        // false means it was already gone; either way it isn't watched now.
        .then(() =>
          setWatched((prev) => {
            const next = new Map(prev);
            next.delete(itemId);
            return next;
          }),
        )
        .catch((err) => setError(errorText(err)));
    } else {
      window.shellApi
        .watchItem(itemId)
        .then((watch) => setWatched((prev) => new Map(prev).set(itemId, watch.targetPrice)))
        .catch((err) => setError(errorText(err)));
    }
  };

  // Saves a watched item's target (null clears it). Errors go back to the editor, which
  // shows them beside the input rather than over the whole list.
  const setTarget = async (itemId: number, targetPrice: number | null) => {
    const watch = await window.shellApi.watchItem(itemId, { targetPrice });
    setWatched((prev) => new Map(prev).set(itemId, watch.targetPrice));
  };

  useEffect(() => {
    window.shellApi
      .getDataSummary()
      .then(setSummary)
      .catch((err) => setError(errorText(err)));
  }, [arrivals]);

  const loadWatched = useCallback(() => {
    window.shellApi
      .listWatchlist()
      .then((list) => setWatched(new Map(list.map((w) => [w.itemId, w.targetPrice]))))
      .catch((err) => setError(errorText(err)));
  }, []);
  useEffect(loadWatched, [loadWatched]);
  useSyncedData(['watchlist'], loadWatched);

  // Search once typing pauses, not on every keystroke. The cleanup runs when `search`
  // changes again: it cancels the pending timer, and marks this search as outdated so
  // a slow answer for an old search can't overwrite the answer for the newest one.
  useEffect(() => {
    let current = true;
    const timer = setTimeout(() => {
      const query = search.trim() || null;
      Promise.all([window.shellApi.listItems(query), window.shellApi.listUnidentified(query)])
        .then(([result, names]) => {
          if (!current) return;
          setItems(result);
          setUnidentified(names);
          setError(null);
          // Every listed card loads now, top first, so a click doesn't wait for one.
          void cardLoader.preload([...result, ...names]);
          // Keep the selection while it's still listed; otherwise show the first item.
          const listed = [...result, ...names];
          setSelected((prev) =>
            prev && listed.some((i) => itemKey(i) === itemKey(prev)) ? prev : (listed[0] ?? null),
          );
        })
        .catch((err) => {
          if (current) setError(errorText(err));
        });
    }, SEARCH_DELAY_MS);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [search, arrivals]);

  // The focus goes back to the input: the button is about to vanish, and you'll likely type next.
  const clearSearch = () => {
    setSearch('');
    searchInput.current?.focus();
  };

  const searching = search.trim() !== '';
  const noDataYet = summary !== null && summary.listings === 0;
  const filtering = watchedOnly || hideLowData;
  // The list holds the most recent items, so some watched ones may not be in it.
  const watchedElsewhere = watched.size - (items?.filter(isWatched).length ?? 0);
  const shownItems = items?.filter(
    (item) => (!watchedOnly || isWatched(item)) && !(hideLowData && isLowData(item)),
  );

  return (
    <div className="prices-page">
      <div className="prices">
        <section className="prices-list" aria-label="Items">
          <div className="search">
            <label className="search-field">
              <SearchIcon size={20} />
              <input
                ref={searchInput}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search an item…"
                aria-label="Search an item"
                autoFocus
              />
            </label>
            {search !== '' ? (
              <button className="icon-button" title="Clear search" onClick={clearSearch}>
                <CloseIcon />
                <span className="sr-only">Clear search</span>
              </button>
            ) : null}
          </div>

          {error ? (
            <div className="notice notice-error" role="alert">
              <WarningIcon />
              <div>
                <strong>Can't load prices.</strong> Is the database running? Start it with{' '}
                <code>docker compose up -d</code>, then come back to this tab.
                <div className="muted-text small">{error}</div>
              </div>
            </div>
          ) : null}

          <div className="filters list-filters" role="group" aria-label="Show">
            <button
              className={filtering ? undefined : 'active'}
              aria-pressed={!filtering}
              onClick={() => {
                setWatchedOnly(false);
                setHideLowData(false);
              }}
            >
              All
            </button>
            <button
              className={watchedOnly ? 'active' : undefined}
              aria-pressed={watchedOnly}
              onClick={() => setWatchedOnly((on) => !on)}
            >
              Watched
            </button>
            <button
              className={hideLowData ? 'active' : undefined}
              aria-pressed={hideLowData}
              onClick={() => setHideLowData((on) => !on)}
            >
              Hide low data
            </button>
          </div>

          <div className="list-scroll">
            <div className="list-head">
              <h2>{searching ? `Results for “${search.trim()}”` : 'Recent'}</h2>
              <span className="num-head">Price</span>
              <span className="list-head-trend">Trend</span>
              <span className="num-head list-head-change">7d</span>
              <span className="num-head">Evidence</span>
            </div>
            {items === null && !error ? (
              <SkeletonRows count={8} label="Loading prices" />
            ) : items && items.length === 0 ? (
              <p className="muted-text empty-line">
                {emptyText(searching, unidentified.length > 0)}
              </p>
            ) : shownItems && shownItems.length === 0 ? (
              <p className="muted-text empty-line">No items match these filters.</p>
            ) : shownItems ? (
              <ul className="item-list">
                {shownItems.map((item) => (
                  <ItemRow
                    key={itemKey(item)}
                    item={item}
                    selected={selected !== null && itemKey(item) === itemKey(selected)}
                    watched={isWatched(item)}
                    onSelect={setSelected}
                    onPrefetch={prefetch}
                    onCancelPrefetch={cancelPrefetch}
                  />
                ))}
              </ul>
            ) : null}

            {watchedOnly && !searching && watchedElsewhere > 0 ? (
              <p className="list-cap">
                {watchedElsewhere === 1
                  ? '1 more watched item isn’t'
                  : `${watchedElsewhere} more watched items aren’t`}{' '}
                in this list. The Watchlist has them all.
              </p>
            ) : null}

            {items?.length === LIST_LIMIT ? (
              <p className="list-cap">
                Showing the {LIST_LIMIT} most recent. Search to find others.
              </p>
            ) : null}

            {unidentified.length > 0 ? (
              <UnidentifiedList
                names={unidentified}
                selected={selected}
                open={searching || items?.length === 0}
                onSelect={setSelected}
              />
            ) : null}
          </div>
        </section>

        <section className="prices-card" aria-live="polite">
          {noDataYet ? (
            <FirstRun onScan={onScan} />
          ) : selected ? (
            <ItemCard
              key={itemKey(selected)}
              item={selected}
              arrivals={arrivals}
              watched={isWatched(selected)}
              targetPrice={selected.itemId !== null ? (watched.get(selected.itemId) ?? null) : null}
              onToggleWatch={() => toggleWatch(selected)}
              onSetTarget={setTarget}
              onOpenItem={setSelected}
            />
          ) : null}
        </section>
      </div>

      <footer className="data-bar">
        {summary && summary.lastScan ? (
          <>
            <span>
              <b className="num">{summary.listings.toLocaleString('en-US')}</b> listings
            </span>
            <span>
              <b className="num">{summary.shops}</b> shops
            </span>
            <span>
              last scan <b>{formatAgo(summary.lastScan)}</b>
            </span>
          </>
        ) : (
          <span>No scans yet</span>
        )}
      </footer>
    </div>
  );
}

type ItemRowProps = {
  item: ItemSummary;
  selected: boolean;
  watched: boolean;
  onSelect: (item: ItemRef) => void;
  onPrefetch: (item: ItemRef) => void;
  onCancelPrefetch: () => void;
};

// One line of the list. memo: a click changes the selection, and only the two rows whose
// `selected` changed draw again, instead of all 200. Every other prop stays the same
// between clicks: the same item object, setSelected (React keeps it the same), and the
// two useCallback functions.
const ItemRow = memo(function ItemRow({
  item,
  selected,
  watched,
  onSelect,
  onPrefetch,
  onCancelPrefetch,
}: ItemRowProps) {
  return (
    <li>
      <button
        className="item-row"
        aria-current={selected ? 'true' : undefined}
        onClick={() => onSelect(item)}
        onPointerEnter={() => onPrefetch(item)}
        onPointerLeave={onCancelPrefetch}
      >
        <span className="item-label">
          <ItemIcon itemId={item.itemId} />
          <span className="item-text">
            <span className="item-title-line">
              <span className="item-name" title={item.name}>
                {item.name}
              </span>
              {watched ? <WatchedMark /> : null}
            </span>
            <span className="age">{formatAgo(item.lastSeen)}</span>
          </span>
        </span>
        <ListFigure lead={headline(item)} each={item.stacked} points={item.trend} />
      </button>
    </li>
  );
});

// Too little to trust, as the Low data mark says. An item not seen this week isn't low
// data: it has no figure at all, and says so.
function isLowData(item: ItemSummary): boolean {
  const lead = headline(item);
  return (lead.kind === 'asking' || lead.kind === 'sold') && lead.strength === 'low';
}

function emptyText(searching: boolean, unidentified: boolean): string {
  if (searching) {
    return unidentified
      ? 'No identified item with that name.'
      : 'No item with that name has been scanned yet.';
  }
  return unidentified ? 'Nothing identified yet.' : 'Nothing scanned yet.';
}

// The trend line and the change beside it. Too few days say so, rather than drawing a
// line through two readings.
function TrendCells({ points }: { points: (number | null)[] }) {
  const trend = priceTrend(points);
  if (trend === null) {
    return (
      <span className="trend-cells">
        <span className="trend-none" title={`Needs listings on at least ${MIN_TREND_DAYS} days`}>
          too few days
        </span>
        <span className="trend-change muted-text">–</span>
      </span>
    );
  }
  return (
    <span className="trend-cells">
      <span className="trend-line" title="Typical asking price over the last 7 days">
        <Sparkline trend={trend} />
      </span>
      <span className="trend-change num">
        <span className="sr-only">Last 7 days: </span>
        {formatPercent(trend.percent)}
      </span>
    </span>
  );
}

// The list row's columns after the name, for the figure the item leads with. A low-data
// figure carries the warning mark; an old one goes out of live colour.
// `each`: the item comes in stacks, so its price is per unit ("60k/ea").
type ListFigureProps = { lead: Headline; each: boolean; points: (number | null)[] };

function ListFigure({ lead, each, points }: ListFigureProps) {
  if (lead.kind === 'none') {
    return (
      <>
        <span className="price-cell" />
        <TrendCells points={points} />
        <span className="evidence" />
      </>
    );
  }
  if (lead.kind === 'last') {
    return (
      <>
        <span className="price-cell old">
          <MesoGlyph mesos={lead.price} />
          <span className="price num">
            {formatMesosShort(lead.price)}
            {each ? <span className="per-unit">/ea</span> : null}
          </span>
        </span>
        <TrendCells points={points} />
        <span className="evidence">none this week</span>
      </>
    );
  }
  const label = countLabel(lead.kind, lead.counts.count);
  const low = lead.strength === 'low';
  return (
    <>
      <span className="price-cell">
        <MesoGlyph mesos={lead.price} />
        <span className="price num">
          {formatMesosShort(lead.price)}
          {each ? <span className="per-unit">/ea</span> : null}
        </span>
      </span>
      <TrendCells points={points} />
      {low ? (
        <span
          className="evidence low"
          title={`Low data: ${label} from ${sellerLabel(lead.counts.sellers)}`}
        >
          <WarningIcon size={14} />
          <span className="sr-only">Low data: </span>
          {label}
        </span>
      ) : (
        <span className="evidence">{label}</span>
      )}
    </>
  );
}

function FirstRun({ onScan }: Pick<Props, 'onScan'>) {
  return (
    <article className="item-card first-run">
      <MesoGlyph mesos={20_000_000} size={48} />
      <h2>No prices yet</h2>
      <p className="muted-text">
        Prices come from shops you browse in the game. To collect your first ones:
      </p>
      <ol>
        <li>
          Run MapleStory in a window and open any player shop, then{' '}
          <button className="link" onClick={onScan}>
            start a scan
          </button>
          .
        </li>
        <li>The first time, show the tracker which window is the game and where the shop sits.</li>
        <li>
          Browse the Free Market and scroll through shops. The scan panel beside the game shows what
          it reads; prices appear here.
        </li>
      </ol>
    </article>
  );
}
