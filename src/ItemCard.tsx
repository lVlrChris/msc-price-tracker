import { useEffect, useState } from 'react';
import type { ChartRange, ItemListing, ItemOverview, ItemRef, ListingVisit } from '../shared/types';
import { formatAgo, formatAgoShort, formatMesos, formatMesosShort, roundMesos } from './format';
import { CloseIcon } from './icons';
import { ItemFigures } from './ItemFigures';
import { ItemIcon } from './ItemIcon';
import { MesoGlyph } from './MesoGlyph';
import { PriceChart } from './PriceChart';
import { LOW_CONFIDENCE } from './ocr-confidence';
import { SoldCoin } from './SoldCoin';
import { WatchButton } from './WatchButton';

// The card's window for figures and listings: a week.
const DAYS = 7;
// What getItemListings returns at most; at the cap, the table says so.
const LISTINGS_CAP = 500;

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

type Props = {
  item: ItemRef;
  watched: boolean;
  onToggleWatch: () => void;
};

type Loaded = {
  overview: ItemOverview;
  listings: ItemListing[];
  at: Date;
};

// Lookup's answer card: everything about one item (docs/wireframes.md, Item detail) on
// one screen beside the list: its figures, the chart, and every listing behind them. Lookup keys it by item, so another item starts it fresh.
export function ItemCard({ item, watched, onToggleWatch }: Props) {
  const { itemId, name } = item;
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [error, setError] = useState<string | null>(null);
  // The listing whose drawer is open (its row is selected in the table).
  const [open, setOpen] = useState<ItemListing | null>(null);

  // Two questions at once: Promise.all waits for both, and fails if one does.
  useEffect(() => {
    let current = true;
    const ref = { itemId, name };
    Promise.all([window.shellApi.getItemOverview(ref), window.shellApi.getItemListings(ref, DAYS)])
      .then(([overview, listings]) => {
        if (current) setLoaded({ overview, listings, at: new Date() });
      })
      .catch((err) => {
        if (current) setError(errorText(err));
      });
    return () => {
      current = false;
    };
  }, [itemId, name]);

  // Escape closes the listing drawer.
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  return (
    <article className="item-card">
      <div className="item-heading">
        <ItemIcon itemId={itemId} large />
        <h2 className="item-title">{name}</h2>
        {itemId !== null ? <WatchButton watched={watched} onToggle={onToggleWatch} /> : null}
      </div>
      {error ? <p className="error">{error}</p> : null}
      {loaded === null ? (
        <div className="card-skeleton" aria-busy="true" />
      ) : (
        <>
          <ItemFigures
            overview={loaded.overview}
            now={loaded.at}
            moreFacts={<RangeFact listings={loaded.listings} />}
            chart={<RangeChart item={item} week={loaded.overview} weekAt={loaded.at} />}
          />
          <ListingsTable listings={loaded.listings} open={open} onOpen={setOpen} />
        </>
      )}
      {open ? <ListingDrawer key={open.id} listing={open} onClose={() => setOpen(null)} /> : null}
    </article>
  );
}

const RANGES: { range: ChartRange; label: string; long: string }[] = [
  { range: '24h', label: '24h', long: '24 hours' },
  { range: '7d', label: '7d', long: '7 days' },
  { range: '30d', label: '30d', long: '30 days' },
];

// The chart with its range: the week by default (already loaded with the figures), or the
// last 24 hours by the hour, or 30 days, loaded when chosen. The figures above stay on
// the week either way.
function RangeChart({ item, week, weekAt }: { item: ItemRef; week: ItemOverview; weekAt: Date }) {
  const { itemId, name } = item;
  const [range, setRange] = useState<ChartRange>('7d');
  const [loaded, setLoaded] = useState<{
    range: ChartRange;
    overview: ItemOverview;
    at: Date;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (range === '7d') return;
    let current = true;
    window.shellApi
      .getItemOverview({ itemId, name }, range)
      .then((overview) => {
        if (current) setLoaded({ range, overview, at: new Date() });
      })
      .catch((err) => {
        if (current) setError(errorText(err));
      });
    return () => {
      current = false;
    };
  }, [range, itemId, name]);

  const shown =
    range === '7d' ? { overview: week, at: weekAt } : loaded?.range === range ? loaded : null;
  const long = RANGES.find((r) => r.range === range)!.long;

  return (
    <div className="range-chart">
      <div className="range-buttons" role="group" aria-label="Chart range">
        {RANGES.map((r) => (
          <button
            key={r.range}
            className={r.range === range ? 'active' : undefined}
            aria-pressed={r.range === range}
            title={`The last ${r.long}`}
            onClick={() => {
              setError(null);
              setRange(r.range);
            }}
          >
            {r.label}
          </button>
        ))}
      </div>
      {error ? (
        <p className="error">{error}</p>
      ) : shown === null ? (
        <div className="chart-skeleton" aria-busy="true" />
      ) : shown.overview.daily.length > 0 || shown.overview.soldPrices.length > 0 ? (
        <PriceChart overview={shown.overview} now={shown.at} />
      ) : (
        <p className="muted-text chart-wait">No listings in the last {long}.</p>
      )}
    </div>
  );
}

// Cheapest to dearest asking price this week, beside the other figures: each, like them.
function RangeFact({ listings }: { listings: ItemListing[] }) {
  const prices = listings.filter((l) => !l.soldOut).map((l) => l.price / (l.bundle ?? 1));
  if (prices.length < 2) return null;
  const low = roundMesos(Math.min(...prices));
  const high = roundMesos(Math.max(...prices));
  if (low === high) return null;
  return (
    <div>
      <dt>Range</dt>
      <dd className="num">
        {formatMesosShort(low)} – {formatMesosShort(high)}
      </dd>
    </div>
  );
}

type Filters = { forSale: boolean; sold: boolean; lowConfidence: boolean };

// Every listing behind the figures, newest first. All of them count in the figures, so all
// show by default; low-confidence ones carry an apricot score and can be hidden. (OCR's
// score is a weak signal: most low-scored readings in real scans are right.)
type ListingsTableProps = {
  listings: ItemListing[];
  open: ItemListing | null; // the listing whose drawer is open
  onOpen: (listing: ItemListing) => void;
};

function ListingsTable({ listings, open, onOpen }: ListingsTableProps) {
  const [show, setShow] = useState<Filters>({ forSale: true, sold: true, lowConfidence: true });
  const isLow = (l: ItemListing) => l.confidence < LOW_CONFIDENCE;
  const counts = {
    forSale: listings.filter((l) => !l.soldOut).length,
    sold: listings.filter((l) => l.soldOut).length,
    lowConfidence: listings.filter(isLow).length,
  };
  const visible = listings.filter(
    (l) => (l.soldOut ? show.sold : show.forSale) && (show.lowConfidence || !isLow(l)),
  );

  const toggle = (key: keyof Filters, label: string) => (
    <button
      className={show[key] ? 'active' : undefined}
      aria-pressed={show[key]}
      onClick={() => setShow((prev) => ({ ...prev, [key]: !prev[key] }))}
    >
      {label} <span className="num muted-text">{counts[key]}</span>
    </button>
  );

  return (
    <section className="listings" aria-labelledby="listings-heading">
      <div className="listings-head">
        <h3 id="listings-heading">Listings · last {DAYS} days</h3>
        <div className="filters" role="group" aria-label="Show">
          {toggle('forSale', 'For sale')}
          {toggle('sold', 'Sold')}
          {toggle('lowConfidence', 'Low confidence')}
        </div>
      </div>

      {listings.length === 0 ? (
        <p className="muted-text">No listings in the last {DAYS} days.</p>
      ) : visible.length === 0 ? (
        <p className="muted-text">No listings match these filters.</p>
      ) : (
        <table className="listings-table">
          {/* Fixed widths, so the shop (the one long text) takes what's left and is cut off. */}
          <colgroup>
            <col className="col-price" />
            <col />
            <col className="col-seen" />
            <col className="col-conf" />
          </colgroup>
          <thead>
            <tr>
              <th className="num-col">Price</th>
              <th>Shop</th>
              <th>Seen</th>
              <th className="num-col">
                <abbr title="OCR confidence, 0 to 100">Conf.</abbr>
              </th>
            </tr>
          </thead>
          <tbody>
            {visible.map((l) => (
              <ListingRow
                key={l.id}
                listing={l}
                low={isLow(l)}
                selected={open?.id === l.id}
                onOpen={() => onOpen(l)}
              />
            ))}
          </tbody>
        </table>
      )}
      {listings.length >= LISTINGS_CAP ? (
        <p className="muted-text small">Showing the newest {LISTINGS_CAP}.</p>
      ) : null}
    </section>
  );
}

// A listing's price as the table and drawer show it: the drop (or the sold coin), the
// price, "N for ... · N/ea" for a stack, and "sold".
// `compact` (the table): a stack shows its price each, "60,000/ea", like the figures and the
// list. In full (the drawer): "5 for 300,000 · 60k/ea".
function ListingPrice({
  listing: l,
  compact = false,
}: {
  listing: ItemListing;
  compact?: boolean;
}) {
  const stack = l.bundle !== null && l.bundle > 1;
  const each = roundMesos(l.price / (l.bundle ?? 1));
  return (
    <span className="listing-price">
      {l.soldOut ? <SoldCoin /> : <MesoGlyph mesos={each} size={16} />}
      {compact ? (
        <span className="num" title={stack ? `${l.bundle} for ${formatMesos(l.price)}` : undefined}>
          <span className="price">
            {formatMesos(each)}
            {stack ? <span className="per-unit">/ea</span> : null}
          </span>
        </span>
      ) : (
        <span className="num">
          {stack ? <span className="muted-text">{l.bundle} for </span> : null}
          <span className="price">{formatMesos(l.price)}</span>
          {stack ? <span className="muted-text"> · {formatMesosShort(each)}/ea</span> : null}
        </span>
      )}
      {l.soldOut ? <span className="sold-tag">sold</span> : null}
    </span>
  );
}

type ListingRowProps = {
  listing: ItemListing;
  low: boolean;
  selected: boolean;
  onOpen: () => void;
};

// A row opens its drawer: a click anywhere on it, or its price button from the keyboard.
function ListingRow({ listing: l, low, selected, onOpen }: ListingRowProps) {
  const from = l.seller || 'an unknown seller';
  return (
    <tr
      className={l.soldOut ? 'listing-row sold' : 'listing-row'}
      aria-selected={selected}
      onClick={onOpen}
    >
      <td className="num-col">
        <button
          className="row-open-button"
          onClick={(e) => {
            e.stopPropagation();
            onOpen();
          }}
          aria-label={`Where the ${formatMesos(l.price)} listing from ${from} came from`}
        >
          <ListingPrice listing={l} compact />
        </button>
      </td>
      {/* The seller first: it's how you find the shop in the game. The title may be cut off. */}
      <td title={`${l.seller || 'Unknown seller'} · ${l.shopTitle || 'untitled shop'}`}>
        {l.seller || 'Unknown seller'}
        <span className="muted-text"> · {l.shopTitle || 'untitled shop'}</span>
      </td>
      <td className="muted-text" title={formatWhen(l.seenAt)}>
        {formatAgoShort(l.seenAt)}
      </td>
      <td className={low ? 'num-col num warn-text' : 'num-col num muted-text'}>
        {Math.round(l.confidence)}
      </td>
    </tr>
  );
}

// How the scanned name became this item, in words.
const NAME_SOURCES: Record<NonNullable<ItemListing['nameSource']>, string> = {
  tooltip: 'from the hover tooltip',
  exact: 'matched exactly',
  prefix: 'a cut-off name, completed from the item list',
  fuzzy: 'a misread name, corrected',
  manual: 'matched by you',
};

function formatWhen(date: Date): string {
  return date.toLocaleString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  });
}

function formatTime(date: Date): string {
  return date.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
}

// Where one listing came from (docs/wireframes.md, Listing provenance): what OCR read, how
// the name became the item, the shop, the scan and the visit. Fixing or excluding a reading
// comes with the To fix list.
function ListingDrawer({ listing: l, onClose }: { listing: ItemListing; onClose: () => void }) {
  const [visit, setVisit] = useState<ListingVisit | null | 'loading'>('loading');
  const low = l.confidence < LOW_CONFIDENCE;

  useEffect(() => {
    let current = true;
    window.shellApi
      .getListingVisit(l.visitId)
      .then((found) => {
        if (current) setVisit(found);
      })
      .catch(() => {
        if (current) setVisit(null);
      });
    return () => {
      current = false;
    };
  }, [l.visitId]);

  return (
    <aside className="listing-drawer" role="dialog" aria-labelledby="listing-drawer-title">
      <div className="drawer-head">
        <h3 id="listing-drawer-title">Listing</h3>
        <button className="icon-button" title="Close (Esc)" onClick={onClose} autoFocus>
          <CloseIcon size={18} />
          <span className="sr-only">Close</span>
        </button>
      </div>
      <div className="drawer-price">
        <ListingPrice listing={l} />
      </div>
      <dl className="drawer-facts">
        <div>
          <dt>Price line</dt>
          <dd>
            OCR read “{l.rawPrice}”
            <span className={low ? 'drawer-note warn-text' : 'drawer-note'}>
              confidence {Math.round(l.confidence)}
              {low ? ', worth checking' : ''}
            </span>
          </dd>
        </div>
        <div>
          <dt>Name</dt>
          <dd>
            OCR read “{l.nameRaw}”
            <span className="drawer-note">
              {l.nameSource ? NAME_SOURCES[l.nameSource] : 'not matched to an item'}
            </span>
          </dd>
        </div>
        <div>
          <dt>Shop</dt>
          <dd>
            {l.shopTitle || 'Untitled shop'}
            <span className="drawer-note">by {l.seller || 'an unknown seller'}</span>
          </dd>
        </div>
        <div>
          <dt>Seen</dt>
          <dd>
            {formatWhen(l.seenAt)}
            <span className="drawer-note">
              {formatAgo(l.seenAt)} · scan session #{l.sessionId}
            </span>
          </dd>
        </div>
        <div>
          <dt>Visit</dt>
          <dd>
            {visit === 'loading' ? (
              <span className="muted-text">Loading…</span>
            ) : visit === null ? (
              <span className="muted-text">No longer stored</span>
            ) : (
              <>
                {visit.rows} {visit.rows === 1 ? 'row' : 'rows'} read in this shop
                <span className="drawer-note">
                  {formatTime(visit.startedAt) === formatTime(visit.lastSeenAt)
                    ? `at ${formatTime(visit.startedAt)}`
                    : `${formatTime(visit.startedAt)}–${formatTime(visit.lastSeenAt)}`}
                </span>
              </>
            )}
          </dd>
        </div>
      </dl>
      <p className="drawer-later muted-text">
        Correcting a misread or leaving a reading out of the prices comes with the To fix list.
      </p>
    </aside>
  );
}
