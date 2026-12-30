#!/usr/bin/env node
// Render the recap page to travel_recap.mp4 (1080×1920) with Playwright.
//
//   cd recap-video/render
//   npm install
//   npx playwright install chromium
//   node render.mjs                      # FFmpeg + libx264 (needs ffmpeg on PATH)
//   node render.mjs --fps 60             # 60 fps
//   node render.mjs --encoder webcodecs  # no FFmpeg: encode inside Chromium (WebCodecs H.264)
//   node render.mjs --out ./my.mp4
//
// Frames are rendered one by one (not screen-recorded), so the video never drops or duplicates frames.
import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const opt = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback;
};
const fps = Number(opt('fps', '30')) === 60 ? 60 : 30;
const encoder = opt('encoder', 'ffmpeg');
const out = path.resolve(opt('out', path.join(here, '..', 'travel_recap.mp4')));
const pageUrl = pathToFileURL(path.join(here, '..', 'index.html')).href + `?render=1&fps=${fps}`;

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 540, height: 960 }, acceptDownloads: true });
page.on('pageerror', (e) => console.error('[page]', e.message));
await page.goto(pageUrl);
await page.waitForFunction(() => document.body.dataset.ready === '1', null, { timeout: 60_000 });
const { totalFrames, duration } = await page.evaluate(() => ({ totalFrames: Recap.totalFrames, duration: Recap.duration }));
console.log(`Rendering ${totalFrames} frames (${duration.toFixed(1)} s @ ${fps} fps) with ${encoder} → ${out}`);

const t0 = Date.now();
if (encoder === 'webcodecs') {
  const downloadPromise = page.waitForEvent('download', { timeout: 30 * 60_000 });
  await page.evaluate(() => Recap.exportAndDownload());
  await (await downloadPromise).saveAs(out);
} else {
  const ff = spawn(
    'ffmpeg',
    ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(fps), '-c:v', 'png', '-i', '-',
      '-c:v', 'libx264', '-preset', 'slow', '-crf', '18', '-pix_fmt', 'yuv420p', '-r', String(fps),
      '-movflags', '+faststart', out],
    { stdio: ['pipe', 'inherit', 'inherit'] },
  );
  ff.on('error', (e) => {
    console.error('Could not start ffmpeg. Install it or use --encoder webcodecs.', e.message);
    process.exit(1);
  });
  for (let i = 0; i < totalFrames; i++) {
    const b64 = await page.evaluate((n) => Recap.framePng(n), i);
    if (!ff.stdin.write(Buffer.from(b64, 'base64'))) await once(ff.stdin, 'drain');
    if (i % 30 === 0) process.stdout.write(`\r  frame ${i}/${totalFrames}`);
  }
  ff.stdin.end();
  const [code] = await once(ff, 'close');
  if (code !== 0) throw new Error(`ffmpeg exited with ${code}`);
}
await browser.close();
console.log(`\nDone in ${((Date.now() - t0) / 1000).toFixed(0)} s: ${out}`);
