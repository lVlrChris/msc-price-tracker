import { app } from 'electron';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// The icon a window shows in the taskbar and Alt+Tab. The installed program carries the icon
// itself (electron-builder.yml), and Windows uses it for every window, so none is needed then.
// Run from source, the program is electron.exe with Electron's icon, so the windows name ours
// (build/icon.ico, made by npm run icon).
export function windowIcon(): string | undefined {
  if (app.isPackaged) return undefined;
  return path.join(path.dirname(fileURLToPath(import.meta.url)), '../../build/icon.ico');
}
