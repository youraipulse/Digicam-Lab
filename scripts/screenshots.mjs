// Regenerates the README screenshots from the built app and the built-in sample
// photo:  npm run screenshots   (no people, no brands, no third-party material)
import { chromium } from '@playwright/test';
import { preview } from 'vite';
import { mkdirSync } from 'node:fs';

const port = 5211;
const server = await preview({ preview: { port, strictPort: true }, logLevel: 'warn' });
mkdirSync('docs/images', { recursive: true });
const url = `http://localhost:${port}/`;
const idle = (page) => page.evaluate(() => window.__dl.renderer.whenIdle());
const ready = async (page) => {
  await page.waitForFunction(() => !!window.__dl?.renderer?.frame);
  await page.waitForFunction(() => window.__dl.app.thumbs.size === 8, undefined, { timeout: 30000 });
  await idle(page);
  await page.waitForTimeout(400);
};

const browser = await chromium.launch({ channel: 'chrome', args: ['--lang=en-US'] });
try {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'en-US', reducedMotion: 'reduce' });
  const page = await ctx.newPage();
  // a fixed date keeps the screenshots stable
  const fixed = { 'stamp.date': '2003-07-19' };

  // the whole app
  await page.goto(url);
  await ready(page);
  await page.evaluate((p) => window.__dl.store.set(p), fixed);
  await idle(page);
  await page.waitForTimeout(300);
  await page.screenshot({ path: 'docs/images/app.jpg', type: 'jpeg', quality: 90 });

  // before / after split
  await page.evaluate(() => {
    window.__dl.store.set({ 'display.split': true });
    window.__dl.app.setView({ split: 0.5 });
  });
  await idle(page);
  await page.waitForTimeout(300);
  await page.locator('#view').screenshot({ path: 'docs/images/before-after.jpg', type: 'jpeg', quality: 90 });
  await page.evaluate(() => window.__dl.store.set({ 'display.split': false }));
  await idle(page);

  // every look on the sample photo
  const looks = ['point-and-shoot', 'night-flash', 'sunny-overexposed', 'cheap-phone-cam', 'cold-fluorescent', 'beach-day', 'party-flash', 'faded-print'];
  for (const id of looks) {
    await page.locator(`.look[data-look="${id}"]`).click();
    await idle(page);
    await page.waitForTimeout(250);
    await page.locator('#view').screenshot({ path: `docs/images/look-${id}.jpg`, type: 'jpeg', quality: 90 });
  }
  await page.locator('.look[data-look="point-and-shoot"]').click();
  await idle(page);

  // the settings menu on the FLASH page
  await page.getByRole('tab', { name: 'FLASH', exact: true }).click();
  await page.locator('#panel [data-path="flash.strength"] input[type="range"]').focus();
  await page.waitForTimeout(300);
  await page.locator('#panel').screenshot({ path: 'docs/images/menu.png' });
  await ctx.close();

  // phone width
  const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, locale: 'en-US', reducedMotion: 'reduce' });
  const p2 = await phone.newPage();
  await p2.goto(url);
  await ready(p2);
  await p2.evaluate((p) => window.__dl.store.set(p), fixed);
  await idle(p2);
  await p2.waitForTimeout(300);
  await p2.screenshot({ path: 'docs/images/mobile.jpg', type: 'jpeg', quality: 90 });
  await phone.close();
} finally {
  await browser.close();
  await server.close();
}
console.log('docs/images updated');
