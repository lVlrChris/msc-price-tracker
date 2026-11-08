import { useEffect, useId, useRef, useState } from 'react';
import { formatMesos, formatMesosShort, parseMesos } from './format';
import { CheckIcon } from './icons';
import { targetPresets, type PresetPrices } from './target-presets';

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

type Props = {
  name: string;
  targetPrice: number | null;
  prices: PresetPrices; // this week's prices each, for the buttons
  onSave: (targetPrice: number | null) => Promise<void>;
  // Open the panel as soon as the editor appears: the item card sets it when you've just
  // pressed Watch, so the target is one more click rather than a second step.
  openOnMount?: boolean;
  // Only the Watchlist passes these: saving can move its row to the other group, where
  // React draws a new editor, and that one takes the focus back. Anywhere else the
  // browser gives the focus back to the target when the panel closes.
  requestFocus?: () => void;
  takeFocus?: () => boolean;
};

// A watch's target price. It reads as text ("target 13.5k"); a click opens a panel below
// it with this week's prices as buttons, a box to type a price the way players write
// them, and Clear. Esc or a click elsewhere closes it without saving.
// The panel is a native popover: the browser closes it on Esc and on clicks outside, and
// draws it above everything, so the card's scrolling can't cut it off.
export function TargetEditor({
  name,
  targetPrice,
  prices,
  onSave,
  openOnMount = false,
  requestFocus,
  takeFocus,
}: Props) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  // A ref, not state: a second click can arrive before the re-render that a first one
  // causes, and it must see that a save is already running.
  const saving = useRef(false);
  const button = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const id = useId();
  const panelId = `${id}-panel`;
  const hintId = `${id}-hint`;
  // CSS anchor positioning ties the panel to its button by a name like "--target-r1".
  const anchor = `--target-${id.replace(/[^\w-]/g, '')}`;
  const presets = targetPresets(prices);

  // A Watchlist row drawn anew after a save takes the focus here. Runs on every render
  // while closed; takeFocus says yes only once, and only to the row that asked.
  useEffect(() => {
    if (!open && takeFocus?.()) button.current?.focus();
  }, [open, takeFocus]);

  // Opens once, when the editor appears. openOnMount doesn't change while it's shown, so
  // later redraws don't open it again. Closing without a pick keeps the watch, untargeted.
  useEffect(() => {
    // Already open when development mode runs this effect a second time.
    if (openOnMount && !panel.current?.matches(':popover-open')) panel.current?.showPopover();
  }, [openOnMount]);

  const close = () => {
    if (panel.current?.matches(':popover-open')) panel.current.hidePopover();
  };

  const save = async (value: number | null) => {
    if (saving.current) return;
    if (value === targetPrice) return close();
    saving.current = true;
    try {
      // Before saving: the save re-sorts the Watchlist, which may draw this row anew.
      requestFocus?.();
      await onSave(value);
      close();
    } catch (err) {
      setProblem(errorText(err));
    } finally {
      saving.current = false;
    }
  };

  const saveTyped = () => {
    const text = draft.trim();
    if (text === '') return;
    const value = parseMesos(text);
    if (value === null) setProblem('Not a price: try 800 or 1.5m');
    else void save(value);
  };

  return (
    <span className="watch-target">
      <button
        ref={button}
        className="target-button"
        popoverTarget={panelId}
        style={{ anchorName: anchor }}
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
      <div
        ref={panel}
        id={panelId}
        popover="auto"
        role="dialog"
        aria-label={`Target price for ${name}`}
        className="target-panel"
        style={{ positionAnchor: anchor }}
        onToggle={(e) => {
          const nowOpen = e.newState === 'open';
          setOpen(nowOpen);
          setDraft('');
          setProblem(null);
          if (nowOpen) input.current?.focus();
        }}
        // Esc is the panel's: the item card's drawer listens for it on the window too.
        onKeyDown={(e) => {
          if (e.key === 'Escape') e.stopPropagation();
        }}
      >
        <p className="target-panel-title">Target price, each</p>
        {presets.length > 0 ? (
          <ul className="target-presets">
            {presets.map((preset) => (
              <li key={preset.label}>
                <button
                  className="target-preset"
                  aria-pressed={preset.price === targetPrice}
                  onClick={() => void save(preset.price)}
                >
                  <span className="target-preset-check">
                    {preset.price === targetPrice ? <CheckIcon size={14} /> : null}
                  </span>
                  <span>{preset.label}</span>
                  <span className="num">{formatMesos(preset.price)}</span>
                </button>
              </li>
            ))}
          </ul>
        ) : null}
        <div className="target-typed">
          <input
            ref={input}
            className="target-input num"
            value={draft}
            onChange={(e) => {
              setDraft(e.target.value);
              setProblem(null);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') saveTyped();
            }}
            placeholder={presets.length > 0 ? 'Or type one: 800, 1.5m' : 'Type one: 800, 1.5m'}
            aria-label={`Target price for ${name}, per unit`}
            aria-invalid={problem !== null}
            aria-describedby={hintId}
          />
          <span
            id={hintId}
            className={problem ? 'target-hint problem' : 'target-hint'}
            role="status"
          >
            {problem ?? 'Enter saves · Esc closes'}
          </span>
        </div>
        {targetPrice !== null ? (
          <button className="target-clear" onClick={() => void save(null)}>
            Clear target
          </button>
        ) : null}
      </div>
    </span>
  );
}
