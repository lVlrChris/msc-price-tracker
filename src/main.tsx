import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import './App.css';
import App from './App.tsx';
import { Overlay } from './Overlay.tsx';
import { GamePanel } from './game/GamePanel.tsx';
import { followTheme } from './settings/theme.ts';

followTheme();

// The game panel and the overlay are more windows running this same app, opened at #scan and
// #overlay.
const screenFor = {
  '#scan': <GamePanel />,
  '#overlay': <Overlay />,
}[window.location.hash];

createRoot(document.getElementById('root')!).render(
  <StrictMode>{screenFor ?? <App />}</StrictMode>,
);
