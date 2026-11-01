import { useEffect, useState } from 'react';
import type { DataSummary, ItemOverview, ItemRef, ItemSummary } from '../shared/types';
import { formatAgo, formatAgoShort, formatDay, formatMesos, formatMesosShort } from './format';
import { countLabel, headline, type Headline } from './headline';
import { SearchIcon, WarningIcon } from './icons';
import { ItemIcon } from './ItemIcon';
import { itemKey } from './item-ref';
import { MesoGlyph } from './MesoGlyph';
import { PriceChart } from './PriceChart';
import { WatchButton, WatchedMark } from './WatchButton';

const SEARCH_DELAY_MS = 200;

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

type Props = {
  // Opened from the scan panel: searched for by name, so it's in the list, and selected.
  initialItem: ItemRef | null;
  onScan: () => void;
};

export function LookupView({ initialItem, onScan }: Props) {
  const [search, setSearch] = useState(initialItem?.name ?? '');
  const [items, setItems] = useState<ItemSummary[] | null>(null);
  const [selected, setSelected] = useState<ItemRef | null>(initialItem);
  const [summary, setSummary] = useState<DataSummary | null>(null);
  const [error, setError] = useState<string | null>(null);
  // The ids of watched items. Kept here, not in the card, so the list's marks and the
  // card's button always agree.
  const [watchedIds, setWatchedIds] = useState<Set<number>>(new Set());

  const isWatched = (item: ItemRef) => item.itemId !== null && watchedIds.has(item.itemId);

  // Updates go through `prev`: a reply can arrive after another click changed the set.
  const toggleWatch = (item: ItemRef) => {
    // A const, unlike item.itemId, stays narrowed to number inside the callbacks below.
    const { itemId } = item;
    if (itemId === null) return; // a cut-off name with no item can't be watched
    if (watchedIds.has(itemId)) {
      window.shellApi
        .unwatchItem(itemId)
        // false means it was already gone; either way it isn't watched now.
        .then(() =>
          setWatchedIds((prev) => {
            const next = new Set(prev);
            next.delete(itemId);
            return next;
          }),
        )
        .catch((err) => setError(errorText(err)));
    } else {
      window.shellApi
        .watchItem(itemId)
        .then(() => setWatchedIds((prev) => new Set(prev).add(itemId)))
        .catch((err) => setError(errorText(err)));
    }
  };

  useEffect(() => {
    window.shellApi
      .getDataSummary()
      .then(setSummary)
      .catch((err) => setError(errorText(err)));
  }, []);

  useEffect(() => {
    window.shellApi
      .listWatchlist()
      .then((watched) => setWatchedIds(new Set(watched.map((w) => w.itemId))))
      .catch((err) => setError(errorText(err)));
  }, []);

  // Search once typing pauses, not on every keystroke. The cleanup runs when `search`
  // changes again: it cancels the pending timer, and marks this search as outdated so
  // a slow answer for an old search can't overwrite the answer for the newest one.
  useEffect(() => {
    let current = true;
    const timer = setTimeout(() => {
      window.shellApi
        .listItems(search.trim() || null)
        .then((result) => {
          if (!current) return;
          setItems(result);
          setError(null);
          // Keep the selection while it's still in the list; otherwise show the first item.
          setSelected((prev) =>
            prev && result.some((i) => itemKey(i) === itemKey(prev)) ? prev : (result[0] ?? null),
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
  }, [search]);

  const searching = search.trim() !== '';
  const noDataYet = summary !== null && summary.listings === 0;

  return (
    <div className="lookup-page">
      <div className="lookup">
        <section className="lookup-list" aria-label="Items">
          <label className="search">
            <SearchIcon size={20} />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search an item…"
              aria-label="Search an item"
              autoFocus
            />
          </label>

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

          <h2>{searching ? `Results for “${search.trim()}”` : 'Recent'}</h2>
          {items === null && !error ? (
            <ul className="item-list" aria-busy="true">
              {[0, 1, 2, 3].map((i) => (
                <li key={i} className="row-skeleton" />
              ))}
            </ul>
          ) : items && items.length === 0 ? (
            <p className="muted-text empty-line">
              {searching ? 'No item with that name has been scanned yet.' : 'Nothing scanned yet.'}
            </p>
          ) : items ? (
            <ul className="item-list">
              {items.map((item) => (
                <li key={itemKey(item)}>
                  <button
                    className="item-row"
                    aria-current={
                      selected && itemKey(item) === itemKey(selected) ? 'true' : undefined
                    }
                    onClick={() => setSelected(item)}
                  >
                    <span className="item-label">
                      <ItemIcon itemId={item.itemId} />
                      <span className="item-name">{item.name}</span>
                      {isWatched(item) ? <WatchedMark /> : null}
                    </span>
                    <ListFigure lead={headline(item)} />
                    <span className="age">
                      <span className="age-long">{formatAgo(item.lastSeen)}</span>
                      <span className="age-short">{formatAgoShort(item.lastSeen)}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
        </section>

        <section className="lookup-card" aria-live="polite">
          {noDataYet ? (
            <FirstRun onScan={onScan} />
          ) : selected ? (
            <ItemCard
              item={selected}
              watched={isWatched(selected)}
              onToggleWatch={() => toggleWatch(selected)}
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

// The list row's price and evidence columns, for the figure the item leads with. A
// low-data figure carries the apricot mark; an old one goes out of live colour.
function ListFigure({ lead }: { lead: Headline }) {
  if (lead.kind === 'none') {
    return (
      <>
        <span className="price-cell" />
        <span className="evidence" />
      </>
    );
  }
  if (lead.kind === 'last') {
    return (
      <>
        <span className="price-cell old">
          <MesoGlyph mesos={lead.price} />
          <span className="price num">{formatMesosShort(lead.price)}</span>
        </span>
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
        <span className="price num">{formatMesosShort(lead.price)}</span>
      </span>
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

function sellerLabel(sellers: number): string {
  return `${sellers} ${sellers === 1 ? 'seller' : 'sellers'}`;
}

type ItemCardProps = {
  item: ItemRef;
  watched: boolean;
  onToggleWatch: () => void;
};

function ItemCard({ item, watched, onToggleWatch }: ItemCardProps) {
  // Keyed by item: while a new item loads, the card shows its name, never the old numbers.
  const key = itemKey(item);
  const { itemId, name } = item;
  const [loaded, setLoaded] = useState<{ key: string; overview: ItemOverview; at: Date } | null>(
    null,
  );
  const [error, setError] = useState<string | null>(null);

  // Depends on itemId and name rather than `item`: a new search returns new objects
  // for the same line, which shouldn't reload the card.
  useEffect(() => {
    let current = true;
    const ref = { itemId, name };
    window.shellApi
      .getItemOverview(ref)
      .then((overview) => {
        if (current) setLoaded({ key: itemKey(ref), overview, at: new Date() });
      })
      .catch((err) => {
        if (current) setError(errorText(err));
      });
    return () => {
      current = false;
    };
  }, [itemId, name]);

  const current = loaded?.key === key ? loaded : null;
  const overview = current?.overview ?? null;

  return (
    <article className="item-card">
      <div className="item-heading">
        <ItemIcon itemId={itemId} large />
        <h2 className="item-title">{name}</h2>
        {itemId !== null ? <WatchButton watched={watched} onToggle={onToggleWatch} /> : null}
      </div>
      {error ? <p className="error">{error}</p> : null}
      {overview === null ? (
        <div className="card-skeleton" aria-busy="true" />
      ) : (
        <CardFigures overview={overview} now={current!.at} />
      )}
    </article>
  );
}

// The card below the name: what the figures rest on, the figure the item leads with
// (the same one as its list row), the other figures beside it, and the chart.
function CardFigures({ overview, now }: { overview: ItemOverview; now: Date }) {
  const lead = headline(overview);
  if (lead.kind === 'none' || lead.kind === 'last') {
    return (
      <>
        <p className="evidence-line">Not seen in the last {overview.days} days.</p>
        {lead.kind === 'last' ? (
          <div className="headline">
            <div className="lowest old">
              <MesoGlyph mesos={lead.price} size={44} />
              <div>
                <strong className="num">{formatMesos(lead.price)}</strong>
                <span>
                  {lead.sold ? 'sold for' : 'cheapest asking price'}, last seen {formatDay(lead.at)}
                </span>
              </div>
            </div>
          </div>
        ) : null}
      </>
    );
  }

  const { count, sellers } = lead.counts;
  const { medianAsking, medianSold, lowestAsking, sales } = overview;
  return (
    <>
      <p className="evidence-line">
        {lead.strength === 'low' ? (
          <>
            <span className="low-data">
              <WarningIcon size={16} />
              Low data
            </span>
            {' · '}
          </>
        ) : null}
        {countLabel(lead.kind, count)} · {sellerLabel(sellers)} · seen on {overview.daysSeen} of the
        last {overview.days} days
      </p>

      <div className="headline">
        <div className="lowest">
          <MesoGlyph mesos={lead.price} size={44} />
          <div>
            <strong className="num">{formatMesos(lead.price)}</strong>
            <span>
              {lead.kind === 'asking'
                ? 'cheapest asking price'
                : count === 1
                  ? 'sold for · 1 sale'
                  : `sold for · median of ${count} sales`}
            </span>
          </div>
        </div>
        <dl className="facts">
          {lead.kind === 'sold' ? (
            <div>
              <dt>Cheapest asking</dt>
              <dd className="num">
                {lowestAsking !== null ? formatMesos(lowestAsking) : 'none this week'}
              </dd>
            </div>
          ) : null}
          {medianAsking !== null ? (
            <div>
              <dt>Typical asking</dt>
              <dd className="num">{formatMesos(Math.round(medianAsking))}</dd>
            </div>
          ) : null}
          {lead.kind === 'asking' ? (
            <div>
              <dt>Sold for</dt>
              <dd className="num">
                {medianSold !== null ? (
                  <>
                    {formatMesos(Math.round(medianSold))}{' '}
                    <span className="fact-note">{countLabel('sold', sales.count)}</span>
                  </>
                ) : (
                  'none seen'
                )}
              </dd>
            </div>
          ) : null}
        </dl>
      </div>

      {overview.daysSeen >= 2 ? (
        <PriceChart overview={overview} now={now} />
      ) : (
        <p className="muted-text chart-wait">
          A price chart appears once this item has been seen on two different days.
        </p>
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
