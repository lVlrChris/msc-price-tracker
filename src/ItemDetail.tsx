import { useEffect, useState } from 'react';
import type {
  ChartRange,
  ItemListing,
  ItemOverview,
  ItemRef,
  ListingVisit,
  PriceContext,
} from '../shared/types';
import { dataStrength } from './data-strength';
import { formatAgo, formatMesos, formatMesosShort, parseMesos } from './format';
import { countLabel, sellerLabel } from './headline';
import { BackIcon, CloseIcon, WarningIcon } from './icons';
import { ItemFigures } from './ItemFigures';
import { ItemIcon } from './ItemIcon';
import { MesoGlyph } from './MesoGlyph';
import { PriceChart } from './PriceChart';
import { LOW_CONFIDENCE } from './ocr-confidence';
import { SoldCoin } from './SoldCoin';
import { cheaperThan, verdict } from './verdict';
import { VerdictMark } from './VerdictMark';
import { WatchButton } from './WatchButton';

// The item screen's window: the same week as the Lookup card.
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
  onBack: () => void;
};

type Loaded = {
  overview: ItemOverview;
  listings: ItemListing[];
  context: PriceContext; // this week's for-sale prices per unit, for the price check
  at: Date;
};

// Everything about one item (docs/wireframes.md, Item detail): its figures, "is this a
// good price?", the chart, and every listing behind them.
export function ItemDetail({ item, watched, onToggleWatch, onBack }: Props) {
  const { itemId, name } = item;
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [error, setError] = useState<string | null>(null);
  // The listing whose drawer is open (its row is selected in the table).
  const [open, setOpen] = useState<ItemListing | null>(null);

  // Three questions at once: Promise.all waits for all of them, and fails if one does.
  useEffect(() => {
    let current = true;
    const ref = { itemId, name };
    Promise.all([
      window.shellApi.getItemOverview(ref),
      window.shellApi.getItemListings(ref, DAYS),
      window.shellApi.getPriceContext([ref], null),
    ])
      .then(([overview, listings, [context]]) => {
        if (current) setLoaded({ overview, listings, context, at: new Date() });
      })
      .catch((err) => {
        if (current) setError(errorText(err));
      });
    return () => {
      current = false;
    };
  }, [itemId, name]);

  // Escape closes the listing drawer, or else goes back, like the arrow. (In a filled price
  // box it clears the box instead, and stops the key there: see PriceCheck.)
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      if (open) setOpen(null);
      else onBack();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onBack]);

  return (
    <div className="detail-page">
      <article className="item-card detail-card">
        <div className="item-heading">
          <button className="icon-button back" title="Back to Lookup (Esc)" onClick={onBack}>
            <BackIcon size={20} />
            <span className="sr-only">Back to Lookup</span>
          </button>
          <ItemIcon itemId={itemId} large />
          <h2 className="item-title">{name}</h2>
          {itemId !== null ? <WatchButton watched={watched} onToggle={onToggleWatch} /> : null}
        </div>
        {error ? <p className="error">{error}</p> : null}
        {loaded === null ? (
          <div className="card-skeleton" aria-busy="true" />
        ) : (
          <ItemFigures
            overview={loaded.overview}
            now={loaded.at}
            moreFacts={<RangeFact listings={loaded.listings} />}
            chart={<RangeChart item={item} week={loaded.overview} weekAt={loaded.at} />}
          >
            <PriceCheck context={loaded.context} />
          </ItemFigures>
        )}
      </article>

      {loaded ? <ListingsTable listings={loaded.listings} open={open} onOpen={setOpen} /> : null}
      {open ? <ListingDrawer key={open.id} listing={open} onClose={() => setOpen(null)} /> : null}
    </div>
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

// Cheapest to dearest asking price this week, beside the other figures. Whole listing
// prices, like the figures beside it (per-unit prices for stacks are a later step).
function RangeFact({ listings }: { listings: ItemListing[] }) {
  const prices = listings.filter((l) => !l.soldOut).map((l) => l.price);
  if (prices.length < 2) return null;
  const low = Math.round(Math.min(...prices));
  const high = Math.round(Math.max(...prices));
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

// "Is this a good price?": type a price, see where it falls among this week's listings.
// Same rule as the scan panel's arrows: no answer on low data.
function PriceCheck({ context }: { context: PriceContext }) {
  const [text, setText] = useState('');
  const price = parseMesos(text);
  const enough = dataStrength(context.asking) === 'enough';

  let answer: React.ReactNode;
  if (!enough) {
    answer = (
      <span className="check-answer">
        <span className="low-data">
          <WarningIcon size={16} />
          Too few listings to judge
        </span>{' '}
        · {countLabel('asking', context.asking.count)} from {sellerLabel(context.asking.sellers)}{' '}
        this week
      </span>
    );
  } else if (text.trim() === '') {
    answer = (
      <span className="check-answer muted-text">
        Compared with {countLabel('asking', context.asking.count)} for sale this week.
      </span>
    );
  } else if (price === null) {
    answer = (
      <span className="check-answer muted-text">Type a price like 1,300,000, 1.3m or 300k.</span>
    );
  } else {
    const share = cheaperThan(price, context.unitPrices)!;
    const found = verdict(price, context);
    const percent = Math.round(share * 100);
    const sentence =
      share === 1
        ? 'Cheaper than every listing this week'
        : share === 0
          ? 'Not cheaper than any listing this week'
          : `Cheaper than ${percent}% of listings this week`;
    answer = (
      <span className="check-answer" aria-live="polite">
        {found ? (
          <VerdictMark verdict={found} label={found === 'cheap' ? 'Cheap' : 'Pricey'} />
        ) : null}
        <strong>{sentence}</strong>
      </span>
    );
  }

  return (
    <div className="price-check">
      <label htmlFor="price-check-input">Is this a good price?</label>
      <input
        id="price-check-input"
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          // React handles keys on its root element, below the window, and has re-rendered
          // by the time the key reaches the window. So stop it here, not check it there.
          if (e.key === 'Escape' && text !== '') {
            setText('');
            e.stopPropagation();
          }
        }}
        placeholder="Price each, e.g. 1.3m"
        inputMode="decimal"
        disabled={!enough}
        autoComplete="off"
      />
      {answer}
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
          <thead>
            <tr>
              <th className="num-col">Price</th>
              <th>Seller</th>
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
function ListingPrice({ listing: l }: { listing: ItemListing }) {
  const stack = l.bundle !== null && l.bundle > 1;
  return (
    <span className="listing-price">
      {l.soldOut ? <SoldCoin /> : <MesoGlyph mesos={l.price} size={16} />}
      <span className="num">
        {stack ? <span className="muted-text">{l.bundle} for </span> : null}
        <span className="price">{formatMesos(l.price)}</span>
        {stack ? (
          <span className="muted-text">
            {' '}
            · {formatMesosShort(Math.round(l.price / l.bundle!))}/ea
          </span>
        ) : null}
      </span>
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
          <ListingPrice listing={l} />
        </button>
      </td>
      <td>{l.seller || <span className="muted-text">unknown</span>}</td>
      <td className="shop-cell" title={l.shopTitle}>
        {l.shopTitle || <span className="muted-text">untitled</span>}
      </td>
      <td className="muted-text">{formatAgo(l.seenAt)}</td>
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
