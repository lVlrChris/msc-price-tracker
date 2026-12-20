import { useEffect, useId, useMemo, useReducer, useRef, useState } from 'react';
import type { CraftingOverview, ItemRef, Recipe } from '../../shared/types';
import { craftNeeds, type NeedLine } from './craft-needs';
import { clampTimes, craftPlan, MAX_TIMES } from './craft-plan';
import { formatMesos, formatMesosShort } from '../ui/format';
import { Freshness } from '../ui/Freshness';
import {
  BellIcon,
  CheckIcon,
  ChevronDownIcon,
  CloseIcon,
  MinusIcon,
  PlusIcon,
  SearchIcon,
} from '../ui/icons';
import { ItemIcon } from '../ui/ItemIcon';
import { MesoGlyph } from '../ui/MesoGlyph';
import { findRecipes, PROFESSIONS } from './recipe-search';
import { SkeletonRows } from '../ui/Skeleton';
import { useSyncedData } from '../use-synced-data';

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

const count = (n: number) => n.toLocaleString('en-GB');

type Props = { onOpen: (item: ItemRef) => void }; // show an item in Prices

// Recipes from the game's Crafting Journal, the ones you mean to craft, and what they need
// against what the scan saw in your inventory and storage. See docs/crafting-plan.md.
export function CraftingView({ onOpen }: Props) {
  const [overview, setOverview] = useState<CraftingOverview | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Loads again when a scan saves a change to your inventory or storage, so what you have keeps
  // up while you play, and when the window comes back to the front. The craft list itself lives
  // in the planner below and stays as it is; only the counts and freshness change.
  useEffect(() => {
    let current = true;
    let latest = 0; // only the newest answer counts: an older one can arrive after it
    let timer: ReturnType<typeof setTimeout> | null = null;
    const load = () => {
      const request = ++latest;
      window.shellApi
        .getCraftingOverview()
        .then((result) => {
          if (current && request === latest) setOverview(result);
        })
        .catch((err) => {
          if (current && request === latest) setError(errorText(err));
        });
    };
    // Scrolling your inventory saves many changes in a row: a load half a second after the first
    // covers the ones that follow it, and a change after that load started asks for the next. So
    // the page keeps up while you scroll, at most twice a second, and always shows the last one.
    const soon = () => {
      if (timer !== null) return;
      timer = setTimeout(() => {
        timer = null;
        load();
      }, 500);
    };
    load();
    window.addEventListener('focus', load);
    const stopListening = window.shellApi.onInventoryChanged(soon);
    const stopSynced = window.shellApi.onSyncedData(soon);
    return () => {
      current = false;
      if (timer !== null) clearTimeout(timer);
      window.removeEventListener('focus', load);
      stopListening();
      stopSynced();
    };
  }, []);

  if (!overview) {
    return (
      <section className="crafting-page" aria-busy={!error}>
        <header className="inventory-heading">
          <h2>Crafting</h2>
        </header>
        {error ? (
          <p className="error">{error}</p>
        ) : (
          <SkeletonRows count={8} label="Loading recipes" className="item-list ghost-frame" />
        )}
      </section>
    );
  }

  if (overview.recipes.length === 0) {
    return (
      <section className="crafting-page">
        <header className="inventory-heading">
          <h2>Crafting</h2>
        </header>
        <div className="inventory-empty">
          <p>No recipes yet.</p>
          <p className="muted-text">
            The app downloads the Crafting Journal's recipes from maplestory.io when it starts. It
            couldn't this time: check the connection, then restart the app.
          </p>
        </div>
      </section>
    );
  }

  return (
    <CraftPlanner
      overview={overview}
      onOpen={onOpen}
      onWatched={(itemIds, on) =>
        setOverview(
          (prev) =>
            prev && {
              ...prev,
              watched: on
                ? [...prev.watched, ...itemIds.filter((id) => !prev.watched.includes(id))]
                : prev.watched.filter((id) => !itemIds.includes(id)),
            },
        )
      }
    />
  );
}

function CraftPlanner({
  overview,
  onOpen,
  onWatched,
}: {
  overview: CraftingOverview;
  onOpen: (item: ItemRef) => void;
  onWatched: (itemIds: number[], on: boolean) => void; // watched (on) or unwatched now
}) {
  const { recipes, owned, tabs } = overview;
  // The craft list (lesson R16): every change goes through craftPlan, the reducer, which
  // only works out the new plan. Saving it is this component's job, in the effect below.
  const [plan, dispatch] = useReducer(craftPlan, overview.plan);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [profession, setProfession] = useState<string | null>(null);
  const searchInput = useRef<HTMLInputElement>(null);

  // After each change, the whole plan goes to the database. The plan it started from is
  // already there: the ref says what was saved last, so that one (and a redraw that changed
  // nothing) isn't sent again.
  const saved = useRef(overview.plan);
  useEffect(() => {
    if (plan === saved.current) return;
    saved.current = plan;
    window.shellApi
      .saveCraftPlan(plan)
      .then(() => setSaveError(null))
      .catch((err) => setSaveError(`Your craft list wasn't saved: ${errorText(err)}`));
  }, [plan]);

  // The plan changed on another device. A change you make while it loads is the later one, and is
  // saved already: that one stays.
  useSyncedData(['craft-plan'], () => {
    const before = saved.current;
    window.shellApi
      .getCraftingOverview()
      .then((arrived) => {
        if (saved.current !== before) return;
        saved.current = arrived.plan; // it came from the database: nothing to save
        dispatch({ type: 'replace', plan: arrived.plan });
      })
      .catch((err) => setSaveError(errorText(err)));
  });

  const recipeOf = useMemo(() => new Map(recipes.map((recipe) => [recipe.id, recipe])), [recipes]);
  const needs = useMemo(() => craftNeeds(plan, recipes, owned), [plan, recipes, owned]);
  const found = useMemo(
    () => findRecipes(recipes, search, profession),
    [recipes, search, profession],
  );
  const timesOf = new Map(plan.entries.map((entry) => [entry.recipeId, entry.times]));
  const entries = plan.entries.flatMap((entry) => {
    const recipe = recipeOf.get(entry.recipeId);
    return recipe ? [{ recipe, times: entry.times, additive: entry.additive }] : [];
  });

  const clearSearch = () => {
    setSearch('');
    searchInput.current?.focus();
  };

  return (
    <section className="crafting-page" aria-labelledby="crafting-title">
      <header className="inventory-heading">
        <h2 id="crafting-title">Crafting</h2>
        <span className="muted-text num">{count(recipes.length)} recipes</span>
        <Freshness tabs={tabs} />
      </header>
      <div className="crafting">
        <section className="crafting-recipes" aria-label="Recipes">
          <div className="search">
            <label className="search-field">
              <SearchIcon size={20} />
              <input
                ref={searchInput}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search a recipe or an ingredient…"
                aria-label="Search a recipe or an ingredient"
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
          <div className="filters crafting-filters" role="group" aria-label="Profession">
            <button
              className={profession === null ? 'active' : undefined}
              aria-pressed={profession === null}
              onClick={() => setProfession(null)}
            >
              All
            </button>
            {PROFESSIONS.map((name) => (
              <button
                key={name}
                className={profession === name ? 'active' : undefined}
                aria-pressed={profession === name}
                onClick={() => setProfession(profession === name ? null : name)}
              >
                {name}
              </button>
            ))}
          </div>
          <div className="list-scroll">
            <div className="craft-recipe-head" role="presentation">
              <h3>{search.trim() ? `Results for “${search.trim()}”` : 'Recipes'}</h3>
              <span className="craft-uses-head">Uses</span>
              <span className="num-head">Mesos</span>
              <span aria-hidden="true" />
            </div>
            <ul className="item-list">
              {found.map((recipe) => (
                <RecipeRow
                  key={recipe.id}
                  recipe={recipe}
                  times={timesOf.get(recipe.id) ?? 0}
                  onOpen={onOpen}
                  onAdd={() => dispatch({ type: 'add', recipeId: recipe.id })}
                />
              ))}
            </ul>
            {found.length === 0 ? (
              <p className="muted-text empty-line">
                No recipe makes or uses “{search.trim()}”{profession ? ` in ${profession}` : ''}.
              </p>
            ) : null}
          </div>
        </section>

        <aside className="crafting-panel" aria-labelledby="craft-list-title">
          <header className="inventory-shop-heading">
            <h3 id="craft-list-title">Craft list</h3>
            <span className="muted-text num">
              {entries.length} {entries.length === 1 ? 'recipe' : 'recipes'}
            </span>
          </header>
          {saveError ? <p className="error small">{saveError}</p> : null}
          {entries.length === 0 ? (
            <p className="muted-text">
              Add the recipes you mean to craft. Their ingredients add up below, against what the
              scan saw in your inventory and storage, so you know what you still have to get.
            </p>
          ) : (
            <>
              <ul className="item-list craft-entries">
                {entries.map(({ recipe, times, additive }) => (
                  <EntryRow
                    key={recipe.id}
                    recipe={recipe}
                    times={times}
                    additive={additive}
                    onOpen={onOpen}
                    onTimes={(next) =>
                      dispatch({ type: 'setTimes', recipeId: recipe.id, times: next })
                    }
                    onAdditive={(on) =>
                      dispatch({ type: 'setAdditive', recipeId: recipe.id, additive: on })
                    }
                    onRemove={() => dispatch({ type: 'remove', recipeId: recipe.id })}
                  />
                ))}
              </ul>
              <NeedsList
                lines={needs.lines}
                loops={needs.loops}
                meso={needs.meso}
                recipeOf={recipeOf}
                watched={overview.watched}
                onOpen={onOpen}
                onCraft={(itemId, recipeId) => dispatch({ type: 'craftItself', itemId, recipeId })}
                onGet={(itemId) => dispatch({ type: 'getIt', itemId })}
                onWatched={onWatched}
              />
            </>
          )}
        </aside>
      </div>
    </section>
  );
}

const professionLine = (recipe: Recipe) => `${recipe.profession} · Level ${recipe.tier}`;

function RecipeRow({
  recipe,
  times,
  onOpen,
  onAdd,
}: {
  recipe: Recipe;
  times: number; // on the craft list; 0 when it isn't
  onOpen: (item: ItemRef) => void;
  onAdd: () => void;
}) {
  const { result } = recipe;
  return (
    <li className={times > 0 ? 'craft-recipe on-list' : 'craft-recipe'}>
      <ItemIcon itemId={result.itemId} />
      <span className="item-text">
        <button
          className="inventory-name"
          onClick={() => onOpen({ itemId: result.itemId, name: result.name })}
          title={`Open ${result.name} in Prices`}
        >
          {result.name}
          {result.count > 1 ? (
            <span className="craft-yield num"> ×{count(result.count)}</span>
          ) : null}
        </button>
        <span className="muted-text small">
          {professionLine(recipe)}
          {times > 0 ? (
            <span className="craft-on-list">
              {' · '}on your list{times > 1 ? `, ${count(times)} times` : ''}
            </span>
          ) : null}
        </span>
      </span>
      <Uses recipe={recipe} />
      <span className="craft-meso num">
        <span className="sr-only">Mesos each craft: </span>
        {recipe.meso > 0 ? formatMesosShort(recipe.meso) : <span className="muted-text">none</span>}
      </span>
      <button
        className="craft-add"
        onClick={onAdd}
        aria-label={`Add ${result.name} to the craft list`}
        title={times > 0 ? 'Craft it once more' : undefined}
      >
        <PlusIcon size={16} />
        Add
      </button>
    </li>
  );
}

// What one craft uses, as the journal shows it: each ingredient's icon with how many.
function Uses({ recipe }: { recipe: Recipe }) {
  const label = recipe.ingredients
    .map(
      (part) => `${count(part.count)} ${part.name}${part.additive ? ' (additive, optional)' : ''}`,
    )
    .join(', ');
  return (
    <span className="craft-uses" title={label}>
      <span className="sr-only">Uses {label}</span>
      {recipe.ingredients.map((part) => (
        <span
          key={part.itemId}
          className={part.additive ? 'craft-use optional' : 'craft-use'}
          aria-hidden="true"
        >
          <ItemIcon itemId={part.itemId} />
          <span className="num">{count(part.count)}</span>
        </span>
      ))}
    </span>
  );
}

function EntryRow({
  recipe,
  times,
  additive,
  onOpen,
  onTimes,
  onAdditive,
  onRemove,
}: {
  recipe: Recipe;
  times: number;
  additive: boolean; // use the recipe's Additive
  onOpen: (item: ItemRef) => void;
  onTimes: (times: number) => void;
  onAdditive: (on: boolean) => void;
  onRemove: () => void;
}) {
  const { result } = recipe;
  const catalyst = recipe.ingredients.find((part) => part.additive) ?? null;
  return (
    <li className="craft-entry">
      <ItemIcon itemId={result.itemId} />
      <span className="item-text">
        <button
          className="inventory-name"
          onClick={() => onOpen({ itemId: result.itemId, name: result.name })}
          title={`Open ${result.name} in Prices`}
        >
          {result.name}
        </button>
        <span className="muted-text small">
          {professionLine(recipe)}
          {result.count > 1 ? ` · ${count(result.count)} a craft` : ''}
        </span>
        {/* The journal's Additive is optional, so it's off until ticked; on, its catalyst joins
            what you need. */}
        {catalyst ? (
          <label className="craft-additive small" title={`${catalyst.name}, optional`}>
            <input
              type="checkbox"
              checked={additive}
              onChange={(e) => onAdditive(e.target.checked)}
            />
            <span>
              Use the additive<span className="muted-text">: {catalyst.name}</span>
            </span>
          </label>
        ) : null}
      </span>
      <span className="craft-times" role="group" aria-label={`Times to craft ${result.name}`}>
        <button
          className="icon-button"
          onClick={() => onTimes(times - 1)}
          disabled={times <= 1}
          aria-label="One time fewer"
          title="One time fewer"
        >
          <MinusIcon size={16} />
        </button>
        <TimesField key={times} times={times} name={result.name} onTimes={onTimes} />
        <button
          className="icon-button"
          onClick={() => onTimes(times + 1)}
          disabled={times >= MAX_TIMES}
          aria-label="One time more"
          title="One time more"
        >
          <PlusIcon size={16} />
        </button>
      </span>
      <button
        className="icon-button"
        aria-label={`Take ${result.name} off the craft list`}
        title="Take off the craft list"
        onClick={onRemove}
      >
        <CloseIcon size={16} />
      </button>
    </li>
  );
}

// The box between − and +, for a number the buttons would take long to reach. Saves on Enter or
// when you leave it; Escape, or something that isn't a number, puts it back. What you typed is
// rounded and kept within 1 to 9,999 as the list does it, and the box shows that, since its
// parent keys it by the saved value and an unchanged value doesn't start it afresh.
function TimesField({
  times,
  name,
  onTimes,
}: {
  times: number;
  name: string;
  onTimes: (times: number) => void;
}) {
  const [text, setText] = useState(String(times));
  const commit = () => {
    const typed = Number(text.replace(/[,\s]/g, ''));
    if (text.trim() === '' || !Number.isFinite(typed)) {
      setText(String(times));
      return;
    }
    const next = clampTimes(typed);
    setText(String(next));
    if (next !== times) onTimes(next);
  };
  return (
    <input
      className="num"
      value={text}
      inputMode="numeric"
      aria-label={`Times to craft ${name}`}
      onChange={(e) => setText(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') commit();
        if (e.key === 'Escape') setText(String(times));
      }}
    />
  );
}

function NeedsList({
  lines,
  loops,
  meso,
  recipeOf,
  watched,
  onOpen,
  onCraft,
  onGet,
  onWatched,
}: {
  lines: NeedLine[];
  loops: number[];
  meso: number;
  recipeOf: Map<number, Recipe>;
  watched: number[];
  onOpen: (item: ItemRef) => void;
  onCraft: (itemId: number, recipeId: number) => void;
  onGet: (itemId: number) => void;
  onWatched: (itemIds: number[], on: boolean) => void;
}) {
  const missing = lines.filter((line) => line.missing > 0);
  const fetch = lines.filter(
    (line) => line.crafting === null && line.missing === 0 && line.carrying < line.need,
  );
  const watchedSet = new Set(watched);
  const unwatched = missing.filter((line) => !watchedSet.has(line.itemId));
  const [watching, setWatching] = useState(false);
  // Rows whose bell is waiting for its answer, so a second click can't send a second request.
  const [toggling, setToggling] = useState<ReadonlySet<number>>(new Set());
  const [watchError, setWatchError] = useState<string | null>(null);

  // One row's bell: watches it without a target, or stops watching it (target and all, as the
  // Prices toggle does).
  const toggleWatch = async (itemId: number) => {
    const on = !watchedSet.has(itemId);
    setToggling((prev) => new Set(prev).add(itemId));
    setWatchError(null);
    try {
      if (on) await window.shellApi.watchItem(itemId);
      else await window.shellApi.unwatchItem(itemId); // false: already gone, which is fine
      onWatched([itemId], on);
    } catch (err) {
      setWatchError(errorText(err));
    } finally {
      setToggling((prev) => {
        const next = new Set(prev);
        next.delete(itemId);
        return next;
      });
    }
  };

  // Watches each missing item that isn't yet, keeping any target it had. The scan then marks it
  // in shops, as it does every watched item.
  const watchMissing = async () => {
    setWatching(true);
    setWatchError(null);
    const done: number[] = [];
    try {
      for (const line of unwatched) {
        await window.shellApi.watchItem(line.itemId);
        done.push(line.itemId);
      }
    } catch (err) {
      setWatchError(errorText(err));
    } finally {
      onWatched(done, true);
      setWatching(false);
    }
  };

  const loopNames = loops.flatMap((itemId) => {
    const name = [...recipeOf.values()].find((recipe) => recipe.result.itemId === itemId)?.result
      .name;
    return name ? [name] : [];
  });

  return (
    <section className="craft-needs" aria-labelledby="craft-needs-title">
      <header className="craft-needs-heading">
        <h4 id="craft-needs-title">What you need</h4>
        <span className="muted-text small">
          {missing.length === 0 ? (
            <>
              <CheckIcon size={14} /> You have everything
            </>
          ) : (
            `${missing.length} to get`
          )}
          {fetch.length > 0 ? ` · ${fetch.length} to fetch from storage` : ''}
        </span>
      </header>
      <div className="craft-need-head" role="presentation">
        <span>Ingredient</span>
        <span className="num-head">Need</span>
        <span className="num-head">Have</span>
        <span className="num-head">To get</span>
        <span aria-hidden="true" />
      </div>
      <ul className="item-list">
        {lines.map((line) => (
          <NeedRow
            key={line.itemId}
            line={line}
            watched={watchedSet.has(line.itemId)}
            toggling={watching || toggling.has(line.itemId)}
            onOpen={onOpen}
            onWatch={() => void toggleWatch(line.itemId)}
            onCraft={onCraft}
            onGet={onGet}
          />
        ))}
      </ul>
      {loopNames.length > 0 ? (
        <p className="muted-text small craft-loop">
          {loopNames.join(', ')}: crafting {loopNames.length === 1 ? 'it' : 'them'} would go round
          in a circle, back to what {loopNames.length === 1 ? 'it' : 'they'} would make, so{' '}
          {loopNames.length === 1 ? 'it stays' : 'they stay'} something to get.
        </p>
      ) : null}
      <footer className="craft-foot">
        {missing.length > 0 && unwatched.length === 0 ? (
          // Done, not unavailable: said as text with the filled bell, as Watch says "Watching".
          <span className="craft-watching muted-text">
            <BellIcon size={16} filled />
            Watching all {missing.length}
          </span>
        ) : missing.length > 0 ? (
          <button
            className="craft-watch"
            onClick={() => void watchMissing()}
            disabled={watching}
            title="Watched items are marked in shops while you scan"
          >
            <BellIcon size={16} />
            {unwatched.length === missing.length
              ? `Watch the ${missing.length} missing`
              : `Watch the other ${unwatched.length}`}
          </button>
        ) : (
          <span />
        )}
        <span className="craft-total">
          <span className="muted-text">Mesos for all crafts</span>
          {meso > 0 ? <MesoGlyph mesos={meso} size={20} /> : null}
          <strong className="num">{formatMesos(meso)}</strong>
        </span>
      </footer>
      {watchError ? <p className="error small">{watchError}</p> : null}
    </section>
  );
}

function NeedRow({
  line,
  watched,
  toggling,
  onOpen,
  onWatch,
  onCraft,
  onGet,
}: {
  line: NeedLine;
  watched: boolean;
  toggling: boolean; // a watch change is on its way
  onOpen: (item: ItemRef) => void;
  onWatch: () => void;
  onCraft: (itemId: number, recipeId: number) => void;
  onGet: (itemId: number) => void;
}) {
  const { itemId, name, need, carrying, stored, missing, additive, makers, crafting, depth } = line;
  const craftable = crafting !== null || makers.length > 0;
  return (
    <li
      className={depth > 0 ? 'craft-need nested' : 'craft-need'}
      style={{ '--depth': depth } as React.CSSProperties}
    >
      <ItemIcon itemId={itemId} />
      {/* The name is the way into Prices, as in the recipe list; it wraps rather than cut off. */}
      <button
        className="inventory-name craft-need-name"
        onClick={() => onOpen({ itemId, name })}
        title={`Open ${name} in Prices`}
      >
        {name}
      </button>
      <span className="num craft-need-count">
        <span className="sr-only">Need </span>
        {count(need)}
      </span>
      <span className="num craft-have">
        <span className="sr-only">Have </span>
        {count(carrying)}
      </span>
      <span className="craft-missing">
        <span className="sr-only">To get: </span>
        {crafting ? (
          <span className="muted-text small">crafting</span>
        ) : missing > 0 ? (
          <strong className="num">{count(missing)}</strong>
        ) : (
          <span className="craft-enough" title="You have enough">
            <CheckIcon size={16} />
            <span className="sr-only">Enough</span>
          </span>
        )}
      </span>
      {/* The Watch toggle at the row's end, so the watched ones read straight down a column: an
          outline bell in Muted when not, filled in Ink when watched, as the item panel's Watch. */}
      <button
        className="icon-button craft-need-watch"
        aria-pressed={watched}
        aria-label={`Watch ${name}`}
        title={
          watched ? `Watching ${name}: click to stop` : 'Watch: marked in shops while you scan'
        }
        disabled={toggling}
        onClick={onWatch}
      >
        <BellIcon size={16} filled={watched} />
      </button>
      {/* The detail line, under the name and the numbers: the row's whole width, so it never
          squeezes the name. With some in storage, that count takes the line's place under Have,
          so the first line stays one line high. */}
      {stored > 0 ? (
        <span
          className="craft-stored muted-text small num"
          title={`${count(stored)} more in storage`}
        >
          +{count(stored)} stored
        </span>
      ) : null}
      {additive || craftable ? (
        <span
          className={stored > 0 ? 'craft-need-note beside-stored small' : 'craft-need-note small'}
        >
          {additive ? <span className="muted-text">Additive</span> : null}
          {additive && craftable ? <span aria-hidden="true"> · </span> : null}
          {crafting ? (
            <>
              <span
                className="muted-text"
                title={`${professionLine(crafting.recipe)}: ${usesText(crafting.recipe)}`}
              >
                {crafting.crafts === 0
                  ? 'You craft it, but you have enough'
                  : `You craft it ${count(crafting.crafts)} ${crafting.crafts === 1 ? 'time' : 'times'} · ${crafting.recipe.profession} Level ${crafting.recipe.tier}`}
              </span>
              <span aria-hidden="true"> · </span>
              {makers.length > 1 ? (
                <>
                  <RecipePicker
                    label="Other recipe"
                    name={name}
                    makers={makers}
                    current={crafting.recipe.id}
                    onPick={(recipeId) => onCraft(itemId, recipeId)}
                  />
                  <span aria-hidden="true"> · </span>
                </>
              ) : null}
              <button className="link" onClick={() => onGet(itemId)}>
                Get it instead
              </button>
            </>
          ) : makers.length === 1 ? (
            <button
              className="link"
              onClick={() => onCraft(itemId, makers[0].id)}
              title={`${professionLine(makers[0])}: ${usesText(makers[0])}`}
            >
              Craft it yourself
            </button>
          ) : makers.length > 1 ? (
            <RecipePicker
              label="Craft it yourself"
              name={name}
              makers={makers}
              current={null}
              onPick={(recipeId) => onCraft(itemId, recipeId)}
            />
          ) : null}
        </span>
      ) : null}
    </li>
  );
}

const usesText = (recipe: Recipe) =>
  recipe.ingredients.map((part) => `${count(part.count)} ${part.name}`).join(', ') +
  (recipe.result.count > 1 ? `, makes ${count(recipe.result.count)}` : '');

// Several recipes make it (Processed Wood has four): a link that opens them as buttons, in the
// target panel's popover, with a tick on the one in use.
function RecipePicker({
  label,
  name,
  makers,
  current,
  onPick,
}: {
  label: string;
  name: string;
  makers: Recipe[];
  current: number | null;
  onPick: (recipeId: number) => void;
}) {
  const panel = useRef<HTMLDivElement>(null);
  const id = useId();
  const panelId = `${id}-recipes`;
  const anchor = `--recipes-${id.replace(/[^\w-]/g, '')}`;
  const pick = (recipeId: number) => {
    onPick(recipeId);
    panel.current?.hidePopover();
  };
  return (
    <>
      {/* The chevron says this one opens a list, where a plain link acts at once. */}
      <button
        className="link craft-picker-link"
        popoverTarget={panelId}
        aria-haspopup="dialog"
        style={{ anchorName: anchor }}
      >
        {label}
        <ChevronDownIcon size={12} />
      </button>
      <div
        ref={panel}
        id={panelId}
        popover="auto"
        role="dialog"
        aria-label={`Recipes that make ${name}`}
        className="target-panel craft-picker"
        style={{ positionAnchor: anchor }}
      >
        <p className="target-panel-title">Craft {name} from</p>
        <ul className="target-presets">
          {makers.map((recipe) => (
            <li key={recipe.id}>
              <button
                className="target-preset craft-pick"
                aria-pressed={recipe.id === current}
                onClick={() => pick(recipe.id)}
              >
                <span className="target-preset-check">
                  {recipe.id === current ? <CheckIcon size={14} /> : null}
                </span>
                <span className="craft-pick-text">
                  <span>{usesText(recipe)}</span>
                  <span className="muted-text">{professionLine(recipe)}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </>
  );
}
