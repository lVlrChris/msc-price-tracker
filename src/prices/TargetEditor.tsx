import { PriceEditor } from './PriceEditor';
import { targetPresets, type PresetPrices } from './target-presets';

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
// them, and Clear. The panel itself is PriceEditor's, which the shop list shares.
export function TargetEditor({
  name,
  targetPrice,
  prices,
  onSave,
  openOnMount,
  requestFocus,
  takeFocus,
}: Props) {
  return (
    <PriceEditor
      value={targetPrice}
      prefix="target "
      empty="no target"
      buttonTitle={targetPrice === null ? 'Set a target price' : 'Change the target price'}
      panelTitle="Target price, each"
      ariaLabel={`Target price for ${name}`}
      inputLabel={`Target price for ${name}, per unit`}
      presets={targetPresets(prices)}
      clearLabel="Clear target"
      onSave={onSave}
      openOnMount={openOnMount}
      requestFocus={requestFocus}
      takeFocus={takeFocus}
    />
  );
}
