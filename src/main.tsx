import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import './App.css';
import App from './App.tsx';
import { Overlay } from './Overlay.tsx';
import { ScanPanel } from './ScanPanel.tsx';
import { followTheme } from './theme.ts';

followTheme();

// The scan panel and the overlay are more windows running this same app, opened at #scan
// and #overlay.
const screenFor = { '#scan': <ScanPanel />, '#overlay': <Overlay /> }[window.location.hash];

createRoot(document.getElementById('root')!).render(
  <StrictMode>{screenFor ?? <App />}</StrictMode>,
);
