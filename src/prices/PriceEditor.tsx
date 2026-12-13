import { useEffect, useId, useRef, useState } from 'react';
import { formatMesos, formatMesosShort, parseMesos } from '../ui/format';
import { CheckIcon } from '../ui/icons';
import type { TargetPreset } from './target-presets';

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export type PriceEditorProps = {
  value: number | null;
  // How the button reads: the prefix and suffix around the value ("target 13.5k", "159 each"),
  // or `empty` without one ("no target").
  prefix?: string;
  suffix?: string;
  empty: string;
  buttonTitle: string;
  panelTitle: string; // above the buttons: "Target price, each"
  ariaLabel: string; // the panel's name: "Target price for Elixir"
  inputLabel?: string; // the input's, when it says more: "Target price for Elixir, per unit"
  presets: TargetPreset[];
  // The button that takes the price away ("Clear target"), or none where a price is required.
  clearLabel?: string;
  onSave: (value: number | null) => Promise<void>;
  // Open the panel as soon as the editor appears.
  openOnMount?: boolean;
  // For a list that draws the row anew after a save: requestFocus before saving, and the new
  // editor takes the focus back once (takeFocus says yes once, and only to the row that asked).
  requestFocus?: () => void;
  takeFocus?: () => boolean;
  className?: string;
};

// A price picked from this week's prices or typed the way players write them. It reads as text;
// a click opens a panel below it with the prices as buttons, a box to type one, and an optional
// clear. Esc or a click elsewhere closes it without saving. The watch target (TargetEditor) and
// the shop list's prices both use it, so setting a price works the same everywhere.
// The panel is a native popover: the browser closes it on Esc and on clicks outside, and draws it
// above everything, so a scrolling panel can't cut it off.
export function PriceEditor({
  value,
  prefix = '',
  suffix = '',
  empty,
  buttonTitle,
  panelTitle,
  ariaLabel,
  presets,
  clearLabel,
  inputLabel = ariaLabel,
  onSave,
  openOnMount = false,
  requestFocus,
  takeFocus,
  className = 'watch-target',
}: PriceEditorProps) {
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

  // A row drawn anew after a save takes the focus here. Runs on every render while closed;
  // takeFocus says yes only once, and only to the row that asked.
  useEffect(() => {
    if (!open && takeFocus?.()) button.current?.focus();
  }, [open, takeFocus]);

  // Opens once, when the editor appears. openOnMount doesn't change while it's shown, so
  // later redraws don't open it again.
  useEffect(() => {
    // Already open when development mode runs this effect a second time.
    if (openOnMount && !panel.current?.matches(':popover-open')) panel.current?.showPopover();
  }, [openOnMount]);

  const close = () => {
    if (panel.current?.matches(':popover-open')) panel.current.hidePopover();
  };

  const save = async (next: number | null) => {
    if (saving.current) return;
    if (next === value) return close();
    saving.current = true;
    try {
      // Before saving: the save may re-sort a list, which may draw this row anew.
      requestFocus?.();
      await onSave(next);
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
    const typed = parseMesos(text);
    if (typed === null) setProblem('Not a price: try 800 or 1.5m');
    else void save(typed);
  };

  return (
    <span className={className}>
      <button
        ref={button}
        className="target-button"
        popoverTarget={panelId}
        style={{ anchorName: anchor }}
        title={buttonTitle}
      >
        {value === null ? (
          <span className="muted-text">{empty}</span>
        ) : (
          <>
            {prefix ? <span className="muted-text">{prefix}</span> : null}
            <span className="num">{formatMesosShort(value)}</span>
            {suffix ? <span className="muted-text">{suffix}</span> : null}
          </>
        )}
      </button>
      <div
        ref={panel}
        id={panelId}
        popover="auto"
        role="dialog"
        aria-label={ariaLabel}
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
        <p className="target-panel-title">{panelTitle}</p>
        {presets.length > 0 ? (
          <ul className="target-presets">
            {presets.map((preset) => (
              <li key={preset.label}>
                <button
                  className="target-preset"
                  aria-pressed={preset.price === value}
                  onClick={() => void save(preset.price)}
                >
                  <span className="target-preset-check">
                    {preset.price === value ? <CheckIcon size={14} /> : null}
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
            aria-label={inputLabel}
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
        {clearLabel && value !== null ? (
          <button className="target-clear" onClick={() => void save(null)}>
            {clearLabel}
          </button>
        ) : null}
      </div>
    </span>
  );
}
