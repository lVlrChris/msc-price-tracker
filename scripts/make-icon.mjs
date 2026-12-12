// Makes the app icon files from the drawings in build/ (npm run icon):
//   build/icon.ico      every size Windows asks for, for the installer, the program and the
//                       taskbar (electron-builder.yml, electron/app/app-icon.ts)
//   public/favicon.svg  the big drawing, for the page and the top bar's mark
// It runs in Electron so Chromium draws the SVGs, the same as the app would. Pass
// `--png <folder>` to also write each size as a PNG, to look at them.
import { app, BrowserWindow } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const big = fs.readFileSync(path.join(root, 'build/icon.svg'), 'utf8');
const small = fs.readFileSync(path.join(root, 'build/icon-small.svg'), 'utf8');

// Windows picks from these for each place and display scaling (16 in lists and the title bar
// at 100%, 24 in the taskbar, 32 and 48 on the desktop, 256 for large icons). The small
// drawing is for the sizes where the big one's detail blurs.
const SIZES = [16, 20, 24, 32, 40, 48, 64, 128, 256];
const SMALL_UP_TO = 24;

const pngFolder = process.argv.includes('--png')
  ? path.resolve(process.argv[process.argv.indexOf('--png') + 1])
  : null;

// Chromium draws the SVG onto a canvas at exactly `size` pixels and exports that as a PNG,
// with its transparency. No screen capture, so the display's scaling can't resample it.
async function render(window, svg, size) {
  const url = `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`;
  const dataUrl = await window.webContents.executeJavaScript(`(async () => {
    const image = new Image();
    image.src = ${JSON.stringify(url)};
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = ${size};
    canvas.getContext('2d').drawImage(image, 0, 0, ${size}, ${size});
    return canvas.toDataURL('image/png');
  })()`);
  return Buffer.from(dataUrl.slice(dataUrl.indexOf(',') + 1), 'base64');
}

// An .ico is a small directory followed by the images. Since Windows Vista each image may be
// a whole PNG file, which keeps the transparency exactly as rendered.
function ico(images) {
  const header = Buffer.alloc(6 + 16 * images.length);
  header.writeUInt16LE(0, 0); // reserved
  header.writeUInt16LE(1, 2); // 1 = icon
  header.writeUInt16LE(images.length, 4);
  let offset = header.length;
  images.forEach(({ size, png }, i) => {
    const entry = 6 + 16 * i;
    header.writeUInt8(size >= 256 ? 0 : size, entry); // width; 0 means 256
    header.writeUInt8(size >= 256 ? 0 : size, entry + 1); // height
    header.writeUInt8(0, entry + 2); // no palette
    header.writeUInt8(0, entry + 3); // reserved
    header.writeUInt16LE(1, entry + 4); // colour planes
    header.writeUInt16LE(32, entry + 6); // bits per pixel
    header.writeUInt32LE(png.length, entry + 8);
    header.writeUInt32LE(offset, entry + 12);
    offset += png.length;
  });
  return Buffer.concat([header, ...images.map(({ png }) => png)]);
}

// Not a top-level await: in an ES module entry, Electron is only ready after the file has run.
app.whenReady().then(async () => {
  try {
    const window = new BrowserWindow({ show: false });
    await window.loadURL('about:blank');
    const images = [];
    for (const size of SIZES) {
      images.push({ size, png: await render(window, size <= SMALL_UP_TO ? small : big, size) });
    }
    fs.writeFileSync(path.join(root, 'build/icon.ico'), ico(images));
    fs.copyFileSync(path.join(root, 'build/icon.svg'), path.join(root, 'public/favicon.svg'));
    if (pngFolder) {
      fs.mkdirSync(pngFolder, { recursive: true });
      for (const { size, png } of images) {
        fs.writeFileSync(path.join(pngFolder, `icon-${size}.png`), png);
      }
    }
    console.log(`build/icon.ico: ${SIZES.join(', ')}px; public/favicon.svg updated`);
    app.exit(0);
  } catch (error) {
    console.error(error);
    app.exit(1);
  }
});
