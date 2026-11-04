// Saves whole frames of the game's video stream, for making fixtures of screens the scan
// doesn't keep (Keep captures only saves shops). Screenshots won't do: the stream's colours
// differ, and that's what the pixel code has to cope with.
//
// Run with `npm run grab:frames` while the game is open, and click through the screens you
// want. Read-only: it watches the window and never sends the game any input. The frames land
// next to the kept captures, outside the repo, because they show your character and mesos.
import { app, BrowserWindow, desktopCapturer } from 'electron';
import fs from 'node:fs';
import path from 'node:path';

const WINDOW_NAME = 'MapleStory';
const EVERY_MS = 2000;
const FOR_MS = Number(process.argv[2] ?? 180) * 1000;

// Runs in the hidden page. Opens the stream once; `grabFrame` then reads its latest frame.
const openStream = (sourceId) => `(async () => {
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: false,
    video: { mandatory: { chromeMediaSource: 'desktop', chromeMediaSourceId: '${sourceId}' } },
  });
  const video = document.createElement('video');
  video.srcObject = stream;
  video.muted = true;
  await video.play();
  await new Promise((resolve) => video.requestVideoFrameCallback(resolve));
  const canvas = document.createElement('canvas');
  window.grabFrame = () => {
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    canvas.getContext('2d').drawImage(video, 0, 0);
    return canvas.toDataURL('image/png');
  };
})()`;

function fail(message) {
  console.error(message);
  app.exit(1);
}

app.whenReady().then(async () => {
  const sources = await desktopCapturer.getSources({ types: ['window'] });
  const game = sources.find((source) => source.name === WINDOW_NAME);
  if (!game) return fail(`No window called ${WINDOW_NAME}. Is the game open, and not minimised?`);

  const page = new BrowserWindow({ show: false, webPreferences: { backgroundThrottling: false } });
  // A file:// page, because getUserMedia needs a secure context and about:blank isn't one.
  await page.loadFile(path.join(import.meta.dirname, 'grab-frames.html'));
  await page.webContents.executeJavaScript(openStream(game.id));

  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const folder = path.join(app.getPath('appData'), 'ms-price-tracker', 'captures', 'frames', stamp);
  fs.mkdirSync(folder, { recursive: true });
  console.log(`Saving a frame every ${EVERY_MS / 1000} s for ${FOR_MS / 1000} s to ${folder}`);

  const end = Date.now() + FOR_MS;
  for (let count = 1; Date.now() < end; count++) {
    const url = await page.webContents.executeJavaScript('grabFrame()');
    const name = `${String(count).padStart(3, '0')}.png`;
    fs.writeFileSync(path.join(folder, name), Buffer.from(url.split(',')[1], 'base64'));
    await new Promise((resolve) => setTimeout(resolve, EVERY_MS));
  }
  console.log('Done.');
  app.exit(0);
});
