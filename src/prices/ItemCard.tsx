import { useDeferredValue, useEffect, useState } from 'react';
import type {
  ChartRange,
  ItemListing,
  ItemOverview,
  ItemRef,
  ListingVisit,
} from '../../shared/types';
import { cardLoader, DAYS, type CardData } from './card-data';
import {
  formatAgo,
  formatPlace,
  formatAgoShort,
  formatMesos,
  formatMesosShort,
  parseMesos,
  roundMesos,
} from '../ui/format';
import { CloseIcon } from '../ui/icons';
import { ItemFigures } from './ItemFigures';
import { ItemIcon } from '../ui/ItemIcon';
import { MesoGlyph } from '../ui/MesoGlyph';
import { NameCandidates } from './NameCandidates';
import { PriceChart } from './PriceChart';
import { LOW_CONFIDENCE } from '../scan/ocr-confidence';
import { SoldCoin } from '../ui/SoldCoin';
import { TargetEditor } from './TargetEditor';
import { WatchButton } from '../ui/WatchButton';
import { SkeletonCard, SkeletonChart, SkeletonText } from '../ui/Skeleton';

// What getItemListings returns at most; at the cap, the table says so.
const LISTINGS_CAP = 500;

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

type Props = {
  item: ItemRef;
  arrivals: number; // goes up when prices arrive from another device: load again
  watched: boolean;
  targetPrice: number | null; // the watch's target, each; null when unwatched or unset
  onToggleWatch: () => void;
  onSetTarget: (itemId: number, targetPrice: number | null) => Promise<void>;
  onOpenItem: (item: ItemRef) => void; // one of the items a name with no item could be
};

// The Prices answer card: everything about one item on
// one screen beside the list: its figures, the chart, and every listing behind them. PricesView keys it by item, so another item starts it fresh.
export function ItemCard({
  item,
  arrivals,
  watched,
  targetPrice,
  onToggleWatch,
  onSetTarget,
  onOpenItem,
}: Props) {
  const { itemId, name } = item;
  // The list preloads every card, so this is almost always here before the click. The load
  // below then brings it up to date.
  const [loaded, setLoaded] = useState<CardData | null>(() => cardLoader.peek(item));
  // The heading (icon, name, Watch) draws on the click. The figures, chart and listings are
  // most of the card's work, so they draw just after, in the background, with the
  // placeholder until then: React pauses that drawing whenever you click or hover, and
  // drops it if you pick another item first. A fresh load later swaps in the same way,
  // keeping the old figures on screen until the new ones are drawn.
  // useDeferredValue(value, null): null on the first draw, then `loaded`, drawn in the background.
  const shown = useDeferredValue(loaded, null);
  const [error, setError] = useState<string | null>(null);
  // The listing whose drawer is open (its row is selected in the table).
  const [open, setOpen] = useState<ItemListing | null>(null);
  // The drawer you just closed, kept on the page while it slides out: React would otherwise
  // remove it at once, and a removed element can't play anything. It goes when its animation
  // says it has finished.
  const [leaving, setLeaving] = useState<ItemListing | null>(null);
  const close = () => {
    setLeaving(open);
    setOpen(null);
  };
  // Opening a listing cuts a leaving drawer short, so two drawers never stack.
  const show = (listing: ItemListing) => {
    setLeaving(null);
    setOpen(listing);
  };
  const drawer = open ?? leaving;
  // Bumped after you correct or exclude a reading, so the card loads again and every
  // figure, the chart and the table show the change.
  const [fixes, setFixes] = useState(0);
  const version = fixes + arrivals;
  // True once you press Watch: the new watch's target panel then opens by itself, so
  // watching and setting a price is one flow. Unwatching sets it back.
  const [askTarget, setAskTarget] = useState(false);

  // A recent load is reused, and gives back the same data, so the card doesn't draw again.
  // An older one is loaded again, and the new figures replace the shown ones.
  useEffect(() => {
    let current = true;
    cardLoader
      .load({ itemId, name })
      .then((data) => {
        if (!current) return;
        setLoaded(data);
        // Keep the drawer on the same reading, now with its new values.
        setOpen((prev) => (prev ? (data.listings.find((l) => l.id === prev.id) ?? null) : null));
      })
      .catch((err) => {
        if (current) setError(errorText(err));
      });
    return () => {
      current = false;
    };
  }, [itemId, name, version]);

  // Escape closes the listing drawer.
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      // close(), inline: it only reads `open`, which this effect already depends on.
      setLeaving(open);
      setOpen(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  return (
    <article className="item-card">
      <div className="item-heading">
        {itemId !== null ? <ItemIcon itemId={itemId} large /> : null}
        <h2 className="item-title">{name}</h2>
        {itemId !== null ? (
          <div className="watch-controls">
            {/* Only once watched: a target belongs to a watch, and unwatching drops it. */}
            {watched ? (
              <TargetEditor
                name={name}
                targetPrice={targetPrice}
                prices={{
                  lowest: loaded?.overview.lowestAsking ?? null,
                  typical: loaded?.overview.medianAsking ?? null,
                  sold: loaded?.overview.medianSold ?? null,
                  npc: loaded?.overview.npcPrice ?? null,
                }}
                onSave={(target) => onSetTarget(itemId, target)}
                openOnMount={askTarget}
              />
            ) : null}
            <WatchButton
              watched={watched}
              onToggle={() => {
                setAskTarget(!watched);
                onToggleWatch();
              }}
            />
          </div>
        ) : null}
      </div>
      {error ? <p className="error">{error}</p> : null}
      {shown === null ? (
        error ? null : (
          <SkeletonCard />
        )
      ) : (
        <>
          {itemId === null ? (
            <NameCandidates name={name} onOpenItem={onOpenItem} />
          ) : (
            <ItemFigures
              overview={shown.overview}
              now={shown.at}
              moreFacts={<RangeFact listings={shown.listings} />}
              chart={
                <RangeChart
                  item={item}
                  target={watched ? targetPrice : null}
                  week={shown.overview}
                  weekAt={shown.at}
                  version={version}
                />
              }
            />
          )}
          <ListingsTable listings={shown.listings} open={open} onOpen={show} />
        </>
      )}
      {/* The same key while open and while leaving, so closing keeps the same drawer (and what
          it loaded) and only switches it to leaving. Another listing's key is a new drawer,
          which slides in again. */}
      {drawer ? (
        <ListingDrawer
          key={drawer.id}
          listing={drawer}
          leaving={!open}
          onLeft={() => setLeaving(null)}
          onClose={close}
          onChanged={() => {
            cardLoader.forget(item);
            setFixes((n) => n + 1);
          }}
        />
      ) : null}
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
type RangeChartProps = {
  item: ItemRef;
  week: ItemOverview;
  weekAt: Date;
  version: number; // the card's: a fix loads the chosen range again too
  target: number | null; // the watch's target, drawn on the chart
};

function RangeChart({ item, week, weekAt, version, target }: RangeChartProps) {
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
  }, [range, itemId, name, version]);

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
        <SkeletonChart />
      ) : shown.overview.daily.length > 0 || shown.overview.soldPrices.length > 0 ? (
        <PriceChart overview={shown.overview} now={shown.at} target={target} />
      ) : (
        <p className="muted-text chart-wait">No listings in the last {long}.</p>
      )}
    </div>
  );
}

// Cheapest to dearest asking price this week, beside the other figures: each, like them.
function RangeFact({ listings }: { listings: ItemListing[] }) {
  const prices = listings
    .filter((l) => !l.soldOut && !l.excluded && !l.far)
    .map((l) => l.price / l.pricedBundle);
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
  const stack = l.pricedBundle > 1; // a star stack is one item: no "/ea"
  const each = roundMesos(l.price / l.pricedBundle);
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
  const title = l.shopTitle || 'untitled shop';
  const place = formatPlace(l.mapName, l.channel);
  return (
    <tr
      className={[
        'listing-row',
        l.soldOut ? 'sold' : '',
        l.excluded ? 'excluded' : '',
        l.far ? 'far' : '',
      ]
        .filter(Boolean)
        .join(' ')}
      title={l.far ? FAR_NOTE : undefined}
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
      {/* The seller and where they stand: it's how you find the shop in the game. The shop's
          title, which may be cut off, is only for shops from before places were recorded. */}
      <td title={[l.seller || 'Unknown seller', place, title].filter(Boolean).join(' · ')}>
        {l.seller || 'Unknown seller'}
        <span className="muted-text"> · {place ?? title}</span>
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

// Why a far listing's price is grey: it's still listed, but no figure goes by it.
const FAR_NOTE = 'Far off the other prices this week, so the figures and the chart leave it out';

// How the scanned name became this item, in words.
const NAME_SOURCES: Record<NonNullable<ItemListing['nameSource']>, string> = {
  tooltip: 'from the hover tooltip',
  icon: 'a cut-off or misread name, settled by its icon',
  disputed: 'its icon is a different item, so it waits for a hover',
  exact: 'matched exactly',
  prefix: 'a cut-off name, completed from the item list',
  fuzzy: 'a misread name, corrected',
};

// Made once, like the price formats in format.ts: each listing row formats its time.
const WHEN = new Intl.DateTimeFormat('en-US', {
  weekday: 'short',
  month: 'short',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});
const TIME = new Intl.DateTimeFormat('en-US', {
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

function formatWhen(date: Date): string {
  return WHEN.format(date);
}

function formatTime(date: Date): string {
  return TIME.format(date);
}

type ListingDrawerProps = {
  listing: ItemListing;
  leaving: boolean; // closed, sliding out
  onLeft: () => void; // the slide-out finished: take it off the page
  onClose: () => void;
  onChanged: () => void; // after a correction or exclusion was saved
};

// Where one listing came from: what OCR read, how
// the name became the item, the shop, the scan and the visit. And the two fixes for a bad
// reading: correct its price, or leave it out of the prices.
function ListingDrawer({ listing: l, leaving, onLeft, onClose, onChanged }: ListingDrawerProps) {
  const [visit, setVisit] = useState<ListingVisit | null | 'loading'>('loading');
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const low = l.confidence < LOW_CONFIDENCE;

  // A fix, then the card loads again. The button stays disabled while it's saving.
  const save = async (fix: () => Promise<boolean>) => {
    setBusy(true);
    setError(null);
    try {
      if (!(await fix())) setError('This reading is no longer stored.');
      else {
        setEditing(false);
        onChanged();
      }
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };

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
    // While leaving it is inert: no clicks, no focus, gone from screen readers. Only the
    // drawer's own slide-out ends it; the slide-in, and any animation inside it, also send
    // animationend, which bubbles up to here.
    <aside
      className={leaving ? 'listing-drawer leaving' : 'listing-drawer'}
      role="dialog"
      aria-labelledby="listing-drawer-title"
      inert={leaving}
      onAnimationEnd={(event) => {
        if (leaving && event.target === event.currentTarget) onLeft();
      }}
    >
      <div className="drawer-head">
        <h3 id="listing-drawer-title">Listing</h3>
        <button className="icon-button" title="Close (Esc)" onClick={onClose} autoFocus>
          <CloseIcon size={18} />
          <span className="sr-only">Close</span>
        </button>
      </div>
      <div
        className={
          l.excluded ? 'drawer-price excluded' : l.far ? 'drawer-price far' : 'drawer-price'
        }
      >
        <ListingPrice listing={l} />
      </div>
      {l.excluded ? (
        <p className="drawer-state">Left out of the prices.</p>
      ) : l.far ? (
        <p className="drawer-state">{FAR_NOTE}.</p>
      ) : null}
      <dl className="drawer-facts">
        <div>
          <dt>Price line</dt>
          <dd>
            OCR read “{l.rawPrice}”
            <span className={low ? 'drawer-note warn-text' : 'drawer-note'}>
              confidence {Math.round(l.confidence)}
              {low ? ', worth checking' : ''}
            </span>
            {l.priceSource === 'manual' ? (
              <span className="drawer-note">price corrected by you</span>
            ) : null}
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
          <dt>Where</dt>
          <dd>
            {formatPlace(l.mapName, l.channel) ?? <span className="muted-text">Not recorded</span>}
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
              <SkeletonText width="12rem" label="Loading the visit" />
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
      {editing ? (
        <CorrectForm
          listing={l}
          busy={busy}
          onSave={(price, bundle) =>
            save(() => window.shellApi.correctListing(l.id, price, bundle))
          }
          onCancel={() => {
            setEditing(false);
            setError(null);
          }}
        />
      ) : (
        <div className="drawer-actions">
          <button onClick={() => setEditing(true)} disabled={busy}>
            Correct the price
          </button>
          <button
            onClick={() => save(() => window.shellApi.setListingExcluded(l.id, !l.excluded))}
            disabled={busy}
          >
            {l.excluded ? 'Count it again' : 'Leave out of prices'}
          </button>
        </div>
      )}
      {error ? (
        <p className="error small" role="alert">
          {error}
        </p>
      ) : null}
    </aside>
  );
}

type CorrectFormProps = {
  listing: ItemListing;
  busy: boolean;
  onSave: (price: number, bundle: number) => void;
  onCancel: () => void;
};

// The price as the shop asked it: the whole bundle's price and the bundle, typed the way
// players write prices. What OCR read stays beside it, so a correction never hides it.
function CorrectForm({ listing: l, busy, onSave, onCancel }: CorrectFormProps) {
  const [priceText, setPriceText] = useState(formatMesos(l.price));
  const [bundleText, setBundleText] = useState(String(l.bundle ?? 1));
  const [problem, setProblem] = useState<string | null>(null);

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    const price = parseMesos(priceText);
    const bundle = Number(bundleText.trim());
    if (price === null) setProblem('Type the price as a whole number, like 45,000 or 45k.');
    else if (!Number.isInteger(bundle) || bundle < 1 || bundle > 10_000)
      setProblem('The bundle is how many for that price, a whole number from 1.');
    else {
      setProblem(null);
      onSave(price, bundle);
    }
  };

  // Escape leaves the form, not the drawer: stop it before the card's listener sees it.
  const onKeyDown = (event: React.KeyboardEvent) => {
    if (event.key === 'Escape') {
      event.stopPropagation();
      onCancel();
    }
  };

  return (
    <form className="correct-form" onSubmit={submit} onKeyDown={onKeyDown}>
      <div className="correct-fields">
        <label>
          <span>Price</span>
          <input
            id="correct-price"
            value={priceText}
            onChange={(e) => setPriceText(e.target.value)}
            inputMode="decimal"
            autoComplete="off"
            autoFocus
          />
        </label>
        <label className="correct-bundle">
          <span>For</span>
          <input
            id="correct-bundle"
            value={bundleText}
            onChange={(e) => setBundleText(e.target.value)}
            inputMode="numeric"
            autoComplete="off"
          />
        </label>
      </div>
      <p className="drawer-note">The price for the whole bundle, as the shop showed it.</p>
      {problem ? <p className="drawer-note warn-text">{problem}</p> : null}
      <div className="drawer-actions">
        <button type="submit" disabled={busy}>
          Save
        </button>
        <button type="button" onClick={onCancel} disabled={busy}>
          Cancel
        </button>
      </div>
    </form>
  );
}
