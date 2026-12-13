// Renders the link-preview image and the PNG icons into public/:
//   npm run brand   (run after npm run screenshots; uses the local Chrome)
import { chromium } from '@playwright/test';
import { readFileSync } from 'node:fs';

const b64 = (p) => readFileSync(p).toString('base64');
const font = b64('src/assets/fonts/vt323/vt323.woff2');
const photo = b64('docs/images/look-point-and-shoot.jpg');
const icon = readFileSync('public/favicon.svg', 'utf8');

const og = `<!doctype html><html><head><style>
@font-face { font-family: VT323; src: url(data:font/woff2;base64,${font}) format("woff2"); }
* { box-sizing: border-box; }
body { margin: 0; width: 1200px; height: 630px; display: grid; grid-template-columns: 470px 1fr; background: #0f1520; color: #f2f4f7; font-family: VT323, monospace; }
.photo { background: #0a0e14 url(data:image/jpeg;base64,${photo}) center / cover no-repeat; border-right: 1px solid #5a6b85; }
.text { display: flex; flex-direction: column; justify-content: center; padding: 0 56px; }
.bar { display: inline-block; align-self: flex-start; padding: 2px 14px; background: #2b3a52; border: 1px solid #5a6b85; font-size: 30px; letter-spacing: .06em; color: #9fb0c8; }
h1 { margin: 22px 0 10px; font-size: 104px; font-weight: 400; line-height: .9; letter-spacing: .04em; text-transform: uppercase; }
p { margin: 0; font-size: 40px; line-height: 1.1; color: #f2f4f7; }
.hi { color: #e8952e; }
.url { margin-top: 34px; font-size: 30px; color: #9fb0c8; }
</style></head><body>
<div class="photo"></div>
<div class="text">
  <span class="bar">FREE &middot; IN YOUR BROWSER &middot; NO UPLOAD</span>
  <h1>Digicam<br>Lab</h1>
  <p>Y2K digicam filter: flash, noise,<br>JPEG crunch and a <span class="hi">date stamp</span>.</p>
  <div class="url">digicam-lab.vercel.app</div>
</div>
</body></html>`;

const browser = await chromium.launch({ channel: 'chrome' });
try {
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
  await page.setContent(og);
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: 'public/og-image.jpg', type: 'jpeg', quality: 88 });
  for (const [size, file, pad] of [[32, 'favicon-32.png', 0], [180, 'apple-touch-icon.png', 18], [192, 'icon-192.png', 16], [512, 'icon-512.png', 44]]) {
    await page.setViewportSize({ width: size, height: size });
    await page.setContent(`<html><body style="margin:0;background:${pad ? '#0f1520' : 'transparent'};display:grid;place-items:center;width:${size}px;height:${size}px">${icon.replace('<svg ', `<svg width="${size - pad * 2}" height="${size - pad * 2}" `)}</body></html>`);
    await page.screenshot({ path: `public/${file}`, omitBackground: !pad });
  }
} finally {
  await browser.close();
}
console.log('public/og-image.jpg and icons updated');
