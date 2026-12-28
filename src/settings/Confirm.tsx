import { useState } from 'react';
import { errorText } from './error-text';

// A button that asks once more in its own place, for what can't be undone with a click.
export function Confirm({
  label,
  question,
  onConfirm,
  quiet = false,
  disabled = false,
}: {
  label: string;
  question: string;
  quiet?: boolean; // a link, for one that's repeated in a list
  disabled?: boolean;
  onConfirm: () => Promise<void>;
}) {
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!asking) {
    return (
      <button
        className={quiet ? 'link' : undefined}
        onClick={() => setAsking(true)}
        disabled={disabled}
      >
        {label}
      </button>
    );
  }
  return (
    <div className="setting-confirm">
      <span className="setting-help">{error ?? question}</span>
      <div className="sync-form-actions">
        <button
          autoFocus
          disabled={busy}
          onClick={() => {
            setBusy(true);
            onConfirm()
              .then(() => setAsking(false))
              .catch((err) => setError(errorText(err)))
              .finally(() => setBusy(false));
          }}
        >
          {label}
        </button>
        <button className="link" onClick={() => setAsking(false)}>
          Cancel
        </button>
      </div>
    </div>
  );
}
