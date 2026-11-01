import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';

// The dev server injects an inline script for React hot reload, which the
// Content-Security-Policy in index.html would block. Allow inline scripts in dev only.
const devCsp: Plugin = {
  name: 'dev-csp',
  apply: 'serve',
  transformIndexHtml: (html) =>
    html.replace("script-src 'self'", "script-src 'self' 'unsafe-inline'"),
};

// https://vite.dev/config/
export default defineConfig({
  // The built app is opened from a file (file://), so asset paths must be relative.
  base: './',
  plugins: [react(), devCsp],
});
