// Records a short demo of the app on the built-in sample photo and turns it into
// docs/images/demo.gif (for the README) and demo/demo.mp4 (kept out of the repo).
//   npm run demo      (needs ffmpeg on the PATH)
import { chromium } from '@playwright/test';
import { preview } from 'vite';
import { execFileSync } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const port = 5212;
const W = 1280;
const H = 800;
const server = await preview({ preview: { port, strictPort: true }, logLevel: 'warn' });
const url = `http://localhost:${port}/`;
const rawDir = join('demo', 'frames');
rmSync(rawDir, { recursive: true, force: true });
mkdirSync(rawDir, { recursive: true });
mkdirSync('docs/images', { recursive: true });

const frames = [];
const browser = await chromium.launch({ channel: 'chrome', args: ['--lang=en-US'] });
try {
  const ctx = await browser.newContext({ viewport: { width: W, height: H }, locale: 'en-US' });
  const page = await ctx.newPage();
  // frames come from the browser's screencast, each with its own timestamp
  const cdp = await ctx.newCDPSession(page);
  let recording = false;
  cdp.on('Page.screencastFrame', async ({ data, metadata, sessionId }) => {
    if (recording) {
      const file = `f${String(frames.length).padStart(5, '0')}.jpg`;
      writeFileSync(join(rawDir, file), Buffer.from(data, 'base64'));
      frames.push({ file, t: metadata.timestamp });
    }
    await cdp.send('Page.screencastFrameAck', { sessionId }).catch(() => {});
  });
  const idle = () => page.evaluate(() => window.__dl.renderer.whenIdle());
  const pause = (ms) => page.waitForTimeout(ms);
  const tab = (name) => page.getByRole('tab', { name, exact: true }).click();

  await page.goto(url);
  await page.waitForFunction(() => !!window.__dl?.renderer?.frame);
  await page.waitForFunction(() => window.__dl.app.thumbs.size === 8, undefined, { timeout: 30000 });
  await page.evaluate(() => window.__dl.store.set({ 'stamp.date': '2003-07-19' }));
  await idle();
  await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 92, maxWidth: W, maxHeight: H, everyNthFrame: 1 });
  recording = true;
  await pause(1200);

  // before / after: sweep the split
  await page.evaluate(() => window.__dl.store.set({ 'display.split': true }));
  for (let i = 0; i <= 30; i++) {
    const t = i / 30;
    await page.evaluate((s) => window.__dl.app.setView({ split: s }), 0.15 + 0.7 * (0.5 - 0.5 * Math.cos(t * Math.PI * 2)));
    await pause(45);
  }
  await page.evaluate(() => window.__dl.store.set({ 'display.split': false }));
  await idle();
  await pause(500);

  // walk through the looks
  for (const id of ['night-flash', 'sunny-overexposed', 'cheap-phone-cam', 'cold-fluorescent', 'beach-day', 'party-flash', 'faded-print', 'point-and-shoot']) {
    await page.locator(`.look[data-look="${id}"]`).click();
    await idle();
    await pause(900);
  }

  // tune the flash
  await tab('FLASH');
  await pause(500);
  const strength = page.locator('#panel [data-path="flash.strength"] input[type="range"]');
  await strength.focus();
  for (let i = 0; i < 8; i++) {
    await page.keyboard.press('ArrowRight');
    await idle();
    await pause(90);
  }
  await pause(600);

  // JPEG crunch
  await tab('JPEG');
  await pause(400);
  await page.evaluate(async () => {
    const { store, renderer } = window.__dl;
    for (const q of [60, 40, 25, 15, 8]) {
      store.set({ 'jpeg.quality': q });
      await renderer.whenIdle();
      await new Promise((r) => setTimeout(r, 160));
    }
  });
  await pause(800);

  // date stamp colour and format
  await tab('DATE');
  await pause(400);
  for (const color of ['yellow', 'red', 'orange']) {
    await page.evaluate((c) => window.__dl.store.set({ 'stamp.color': c }), color);
    await idle();
    await pause(500);
  }

  // export page
  await tab('EXPORT');
  await pause(1500);
  recording = false;
  await cdp.send('Page.stopScreencast');
  // the screencast only sends a frame when something changes, so hold the last one
  frames.push({ file: frames[frames.length - 1].file, t: frames[frames.length - 1].t + 1.5 });
  await page.close();
  await ctx.close();
} finally {
  await browser.close();
  await server.close();
}

// an ffmpeg concat list with the real duration of every frame
let list = '';
for (let i = 0; i < frames.length - 1; i++) list += `file '${frames[i].file}'\nduration ${Math.max(0.01, frames[i + 1].t - frames[i].t).toFixed(3)}\n`;
list += `file '${frames[frames.length - 1].file}'\n`;
writeFileSync(join(rawDir, 'list.txt'), list);
const mp4 = join('demo', 'demo.mp4');
const gif = join('docs', 'images', 'demo.gif');
const ff = (args) => execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...args], { stdio: 'inherit' });
ff(['-f', 'concat', '-safe', '0', '-i', join(rawDir, 'list.txt'), '-vf', 'fps=30,scale=trunc(iw/2)*2:trunc(ih/2)*2', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '20', '-movflags', '+faststart', mp4]);
ff(['-i', mp4, '-vf', 'fps=12,scale=880:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=128:stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=4:diff_mode=rectangle', gif]);
rmSync(rawDir, { recursive: true, force: true });
console.log(`wrote ${gif} (${frames.length} frames) and ${mp4}`);
