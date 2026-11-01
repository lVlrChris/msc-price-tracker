import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import './App.css';
import App from './App.tsx';
import { ScanPanel } from './ScanPanel.tsx';

// The scan panel is a second window running this same app, opened at #scan.
const isScanPanel = window.location.hash === '#scan';

createRoot(document.getElementById('root')!).render(
  <StrictMode>{isScanPanel ? <ScanPanel /> : <App />}</StrictMode>,
);
