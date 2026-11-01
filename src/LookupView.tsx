import { useEffect, useState } from 'react';
import type { DataSummary, ItemOverview, ItemRef, ItemSummary } from '../shared/types';
import { dataStrength } from './data-strength';
import { formatAgo, formatAgoShort, formatMesos, formatMesosShort } from './format';
import { SearchIcon, WarningIcon } from './icons';
import { ItemIcon } from './ItemIcon';
import { MesoGlyph } from './MesoGlyph';
import { PriceChart } from './PriceChart';

const SEARCH_DELAY_MS = 200;

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

// Tells list lines apart: an item, or a raw name with no item. The prefixes keep an item
// id from ever equalling a name.
function itemKey(item: ItemRef): string {
  return item.itemId !== null ? `item:${item.itemId}` : `name:${item.name}`;
}

type Props = {
  onScan: () => void;
};

export function LookupView({ onScan }: Props) {
  const [search, setSearch] = useState('');
  const [items, setItems] = useState<ItemSummary[] | null>(null);
  const [selected, setSelected] = useState<ItemRef | null>(null);
  const [summary, setSummary] = useState<DataSummary | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    window.shellApi
      .getDataSummary()
      .then(setSummary)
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
                    </span>
                    <span className="price-cell">
                      <MesoGlyph mesos={item.lowest} />
                      <span className="price num">{formatMesosShort(item.lowest)}</span>
                    </span>
                    <span className="evidence">{listEvidence(item)}</span>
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
            <ItemCard item={selected} />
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

// The evidence column: how many for-sale listings the last 7 days hold, and whether
// that's too few to trust. The asking price leads until the low-data plan's step 3.
function listEvidence(item: ItemSummary): string {
  const { count } = item.asking;
  switch (dataStrength(item.asking)) {
    case 'enough':
      return `${count} listings`;
    case 'low':
      return `${count} · too few`;
    case 'stale':
      return 'none this week';
    case 'none':
      return 'only sold';
  }
}

function ItemCard({ item }: { item: ItemRef }) {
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
      </div>
      {error ? <p className="error">{error}</p> : null}
      {overview === null ? (
        <div className="card-skeleton" aria-busy="true" />
      ) : overview.listings === 0 ? (
        <p className="muted-text">Not seen in the last {overview.days} days.</p>
      ) : (
        <>
          <p className="evidence-line">
            {overview.listings} {overview.listings === 1 ? 'listing' : 'listings'} ·{' '}
            {overview.shops} {overview.shops === 1 ? 'shop' : 'shops'} · seen on {overview.daysSeen}{' '}
            of the last {overview.days} days
          </p>
          {dataStrength(overview.asking) === 'low' ? (
            <p className="thin-note">
              <WarningIcon size={16} /> Only {overview.asking.count}{' '}
              {overview.asking.count === 1 ? 'listing' : 'listings'} for sale from{' '}
              {overview.asking.sellers} {overview.asking.sellers === 1 ? 'seller' : 'sellers'}:
              treat these numbers as a rough guide.
            </p>
          ) : null}

          <div className="headline">
            {overview.lowest !== null ? (
              <div className="lowest">
                <MesoGlyph mesos={overview.lowest} size={44} />
                <div>
                  <strong className="num">{formatMesos(overview.lowest)}</strong>
                  <span>cheapest for sale</span>
                </div>
              </div>
            ) : (
              <div className="lowest">
                <div>
                  <strong className="none">None for sale</strong>
                  <span>only sold listings this week</span>
                </div>
              </div>
            )}
            <dl className="facts">
              {overview.median !== null ? (
                <div>
                  <dt>Typical</dt>
                  <dd className="num">{formatMesos(Math.round(overview.median))}</dd>
                </div>
              ) : null}
              <div>
                <dt>Sold</dt>
                <dd className="num">
                  {overview.sold === 0
                    ? 'none seen'
                    : `${overview.sold} ${overview.sold === 1 ? 'listing' : 'listings'}`}
                </dd>
              </div>
            </dl>
          </div>

          {overview.daysSeen >= 2 ? (
            <PriceChart overview={overview} now={current!.at} />
          ) : (
            <p className="muted-text chart-wait">
              A price chart appears once this item has been seen on two different days.
            </p>
          )}
        </>
      )}
    </article>
  );
}

function FirstRun({ onScan }: Props) {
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
