// Writes the EXIF orientation test fixtures: tests/fixtures/orientation-1.jpg ... -8.jpg
// Each one looks the same once its orientation tag is applied: a 60x40 image with
// red top-left, green top-right, blue bottom-left and white bottom-right quarters.
import { chromium } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';

const W = 60, H = 40;

// raw -> upright transforms, as in src/input/exif.ts
function forward(o, w, h) {
  switch (o) {
    case 2: return [-1, 0, 0, 1, w, 0];
    case 3: return [-1, 0, 0, -1, w, h];
    case 4: return [1, 0, 0, -1, 0, h];
    case 5: return [0, 1, 1, 0, 0, 0];
    case 6: return [0, 1, -1, 0, h, 0];
    case 7: return [0, -1, -1, 0, h, w];
    case 8: return [0, -1, 1, 0, 0, w];
    default: return [1, 0, 0, 1, 0, 0];
  }
}
function invert([a, b, c, d, e, f]) {
  const det = a * d - b * c;
  return [d / det, -b / det, -c / det, a / det, (c * f - d * e) / det, (b * e - a * f) / det];
}
function withOrientation(jpeg, o) {
  const tiff = [0x4d, 0x4d, 0, 0x2a, 0, 0, 0, 8, 0, 1, 0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, o, 0, 0, 0, 0, 0, 0];
  const payload = [0x45, 0x78, 0x69, 0x66, 0, 0, ...tiff];
  const len = payload.length + 2;
  const seg = Buffer.from([0xff, 0xe1, len >> 8, len & 255, ...payload]);
  return Buffer.concat([jpeg.subarray(0, 2), seg, jpeg.subarray(2)]);
}

mkdirSync('tests/fixtures', { recursive: true });
const browser = await chromium.launch({ channel: 'chrome' });
const page = await browser.newPage();
for (let o = 1; o <= 8; o++) {
  const raw = o >= 5 ? { w: H, h: W } : { w: W, h: H };
  // the raw pixels are the upright image pushed through the inverse transform
  const inv = invert(forward(o, raw.w, raw.h));
  const b64 = await page.evaluate(({ W, H, raw, inv }) => {
    const up = document.createElement('canvas');
    up.width = W; up.height = H;
    const g = up.getContext('2d');
    g.fillStyle = '#e02020'; g.fillRect(0, 0, W / 2, H / 2);
    g.fillStyle = '#20c040'; g.fillRect(W / 2, 0, W / 2, H / 2);
    g.fillStyle = '#2040e0'; g.fillRect(0, H / 2, W / 2, H / 2);
    g.fillStyle = '#ffffff'; g.fillRect(W / 2, H / 2, W / 2, H / 2);
    const c = document.createElement('canvas');
    c.width = raw.w; c.height = raw.h;
    const ctx = c.getContext('2d');
    ctx.setTransform(...inv);
    ctx.drawImage(up, 0, 0);
    return c.toDataURL('image/jpeg', 0.95).split(',')[1];
  }, { W, H, raw, inv });
  writeFileSync(`tests/fixtures/orientation-${o}.jpg`, withOrientation(Buffer.from(b64, 'base64'), o));
}
await browser.close();
console.log('tests/fixtures written');
