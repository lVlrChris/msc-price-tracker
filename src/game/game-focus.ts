import type { GameFocusMode } from '../../shared/types';
import { loadTemplate, loadWindowName } from './scan-settings';

// Settings → Scanning → "When the game comes to the front". The choice lives in
// localStorage with the other settings; the main process acts on it, so the main window
// sends it there (sendGameFocus) at start, after setup, and when you change it.

const KEY = 'gameFocus';
const DEFAULT_MODE: GameFocusMode = 'raise';

export const GAME_FOCUS_MODES: { id: GameFocusMode; label: string; help: string }[] = [
  {
    id: 'off',
    label: 'Do nothing',
    help: 'The scan panel stays where it is when you switch to the game.',
  },
  {
    id: 'raise',
    label: 'Bring the scan panel up',
    help: 'An open scan panel comes up beside the game. The game keeps the keyboard.',
  },
  {
    id: 'open',
    label: 'Bring it up, or start a scan',
    help: 'Also opens the scan panel and starts scanning when it is closed. The game keeps the keyboard.',
  },
];

function toMode(value: string | null): GameFocusMode {
  return GAME_FOCUS_MODES.find((m) => m.id === value)?.id ?? DEFAULT_MODE;
}

export function loadGameFocus(): GameFocusMode {
  return toMode(localStorage.getItem(KEY));
}

export function saveGameFocus(mode: GameFocusMode) {
  localStorage.setItem(KEY, mode);
  sendGameFocus(false);
}

// Main window only. `inSetup`: picking the window or calibrating, when a scan mustn't start
// on its own (calibrating means switching to the game to open a shop).
export function sendGameFocus(inSetup: boolean) {
  window.shellApi
    .setGameFocus({
      mode: loadGameFocus(),
      windowName: loadWindowName(),
      canStartScan: !inSetup && loadTemplate() !== null,
    })
    .catch((error) => console.error('Could not send the game focus setting:', error));
}
