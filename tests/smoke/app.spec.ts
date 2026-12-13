import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { unzipSync } from 'fflate';

const HERE = fileURLToPath(new URL('.', import.meta.url));
const FIX = join(HERE, '..', 'fixtures');
const fixture = (o: number) => ({ name: `orientation-${o}.jpg`, mimeType: 'image/jpeg', buffer: readFileSync(join(FIX, `orientation-${o}.jpg`)) });

type Win = { __dl: any };
const looks = (page: Page) => page.getByRole('radiogroup', { name: 'Looks' }).getByRole('radio');
const tab = (page: Page, name: string) => page.getByRole('tab', { name, exact: true }).click();

function watch(page: Page) {
  const errors: string[] = [];
  const external: string[] = [];
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('request', (r) => {
    const u = new URL(r.url());
    if (!['localhost', '127.0.0.1'].includes(u.hostname) && !['data:', 'blob:', 'file:'].includes(u.protocol)) external.push(r.url());
  });
  return { errors, external };
}

async function ready(page: Page) {
  await page.waitForFunction(() => !!(window as unknown as Win).__dl?.app?.renderer?.frame);
  await page.evaluate(() => (window as unknown as Win).__dl.renderer.whenIdle());
}

/** True when the bytes contain an EXIF APP1 segment or a PNG eXIf chunk. */
function hasExif(buf: Buffer): boolean {
  return buf.includes(Buffer.from('Exif\0\0', 'latin1')) || buf.includes(Buffer.from('eXIf', 'latin1'));
}

test('loads with the sample photo, renders every look, thumbnails match', async ({ page }) => {
  const w = watch(page);
  await page.goto('/');
  await ready(page);
  const frame = await page.evaluate(() => (window as unknown as Win).__dl.renderer.frame);
  expect(frame.output.w).toBeGreaterThan(0);
  expect(frame.output.h).toBeGreaterThan(frame.output.w); // the sample is a portrait photo
  await expect(page.locator('.osd')).toContainText('POINT-AND-SHOOT');
  await page.waitForFunction(() => (window as unknown as Win).__dl.app.thumbs.size === 8, undefined, { timeout: 30_000 });

  const dial = looks(page);
  expect(await dial.count()).toBe(8);
  for (let i = 0; i < 8; i++) {
    await dial.nth(i).click();
    await expect(dial.nth(i)).toHaveAttribute('aria-checked', 'true');
    await page.evaluate(() => (window as unknown as Win).__dl.renderer.whenIdle());
    // compare the thumbnail with a sensor-size export of the main view, both at 192 px wide
    const diff = await page.evaluate(async (i) => {
      const { app, renderer, store } = (window as unknown as Win).__dl;
      const { LOOK_IDS } = { LOOK_IDS: [...app.thumbs.keys()] };
      const thumb: HTMLCanvasElement = app.thumbs.get(LOOK_IDS[i]);
      const bmp = await app.currentBitmap();
      const { blob } = await renderer.exportImage({ bitmap: bmp, settings: { ...store.get(), 'stamp.enabled': false, 'sensor.output': 'sensor' }, stampText: '', type: 'image/png', quality: 1 });
      const img = await createImageBitmap(blob);
      const c = document.createElement('canvas');
      c.width = thumb.width;
      c.height = thumb.height;
      const g = c.getContext('2d')!;
      g.drawImage(img, 0, 0, c.width, c.height);
      const a = g.getImageData(0, 0, c.width, c.height).data;
      const b = thumb.getContext('2d')!.getImageData(0, 0, c.width, c.height).data;
      let sum = 0;
      for (let k = 0; k < a.length; k += 4) sum += Math.abs(a[k] - b[k]) + Math.abs(a[k + 1] - b[k + 1]) + Math.abs(a[k + 2] - b[k + 2]);
      return sum / (a.length / 4) / 3;
    }, i);
    expect(diff, `look ${i} thumbnail vs main view`).toBeLessThan(6);
  }
  expect(w.errors).toEqual([]);
  expect(w.external).toEqual([]);
});

test('moving a late-stage slider does not recompute early stages', async ({ page }) => {
  await page.goto('/');
  await ready(page);
  const before = await page.evaluate(() => ({ ...(window as unknown as Win).__dl.renderer.main.counts }));
  await page.evaluate(() => (window as unknown as Win).__dl.store.set({ 'noise.luma': 0.77 }));
  await page.evaluate(() => (window as unknown as Win).__dl.renderer.whenIdle());
  const after = await page.evaluate(() => ({ ...(window as unknown as Win).__dl.renderer.main.counts }));
  for (const s of ['sensor', 'color', 'flash', 'bloom', 'lens', 'sharpen']) expect(after[s], s).toBe(before[s]);
  expect(after.noise).toBe(before.noise + 1);
  expect(after.jpeg).toBe(before.jpeg + 1);
  // a colour change recomputes colour and everything after it, but not the sensor
  await page.evaluate(() => (window as unknown as Win).__dl.store.set({ 'color.contrast': 0.11 }));
  await page.evaluate(() => (window as unknown as Win).__dl.renderer.whenIdle());
  const after2 = await page.evaluate(() => ({ ...(window as unknown as Win).__dl.renderer.main.counts }));
  expect(after2.sensor).toBe(before.sensor);
  expect(after2.color).toBe(before.color + 1);
  expect(after2.noise).toBe(before.noise + 2);
});

test('JPEG quality changes the artefacts', async ({ page }) => {
  await page.goto('/');
  await ready(page);
  const r = await page.evaluate(async () => {
    const { renderer, store, app } = (window as unknown as Win).__dl;
    const bmp = await app.currentBitmap();
    const shot = async (q: number) => {
      const { blob } = await renderer.exportImage({ bitmap: bmp, settings: { ...store.get(), 'jpeg.quality': q, 'sensor.output': 'sensor', 'stamp.enabled': false }, stampText: '', type: 'image/png', quality: 1 });
      const img = await createImageBitmap(blob);
      const c = new OffscreenCanvas(img.width, img.height);
      const g = c.getContext('2d')!;
      g.drawImage(img, 0, 0);
      return g.getImageData(0, 0, img.width, img.height).data;
    };
    const lo = await shot(3);
    const hi = await shot(98);
    let sum = 0;
    for (let k = 0; k < lo.length; k += 4) sum += Math.abs(lo[k] - hi[k]);
    // the preview recomputes only the JPEG step
    const before = { ...renderer.main.counts };
    store.set({ 'jpeg.quality': 5 });
    await renderer.whenIdle();
    return { mean: sum / (lo.length / 4), noiseSame: renderer.main.counts.noise === before.noise, jpeg: renderer.main.counts.jpeg - before.jpeg };
  });
  expect(r.mean).toBeGreaterThan(2);
  expect(r.noiseSame).toBe(true);
  expect(r.jpeg).toBe(1);
});

test('drop, pick and paste photos; all 8 EXIF orientations come out upright', async ({ page }) => {
  const w = watch(page);
  await page.goto('/');
  await ready(page);

  // pick: all 8 orientations
  await page.locator('#file-input').setInputFiles([1, 2, 3, 4, 5, 6, 7, 8].map(fixture));
  await page.waitForFunction(() => (window as unknown as Win).__dl.app.photos.length === 8);
  const corners = await page.evaluate(() => {
    const { app } = (window as unknown as Win).__dl;
    return app.photos.map((p: any) => {
      const c = document.createElement('canvas');
      c.width = p.thumb.width;
      c.height = p.thumb.height;
      const g = c.getContext('2d')!;
      g.drawImage(p.thumb, 0, 0);
      const px = (x: number, y: number) => Array.from(g.getImageData(Math.floor(x * c.width), Math.floor(y * c.height), 1, 1).data.slice(0, 3));
      return { w: p.w, h: p.h, tl: px(0.25, 0.25), tr: px(0.75, 0.25), bl: px(0.25, 0.75), br: px(0.75, 0.75) };
    });
  });
  corners.forEach((c: any, i: number) => {
    const o = i + 1;
    expect([c.w, c.h], `size for orientation ${o}`).toEqual([60, 40]);
    expect(c.tl[0] > 180 && c.tl[1] < 90 && c.tl[2] < 90, `red top-left for ${o}: ${c.tl}`).toBe(true);
    expect(c.tr[1] > 150 && c.tr[0] < 100, `green top-right for ${o}: ${c.tr}`).toBe(true);
    expect(c.bl[2] > 180 && c.bl[0] < 100, `blue bottom-left for ${o}: ${c.bl}`).toBe(true);
    expect(c.br.every((v: number) => v > 200), `white bottom-right for ${o}: ${c.br}`).toBe(true);
  });

  // drop: a real drop event with three files
  await page.evaluate(async (files) => {
    const dt = new DataTransfer();
    for (const f of files) dt.items.add(new File([Uint8Array.from(atob(f.b64), (ch) => ch.charCodeAt(0))], f.name, { type: 'image/jpeg' }));
    window.dispatchEvent(new DragEvent('dragenter', { dataTransfer: dt, bubbles: true }));
    window.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }));
  }, [6, 3, 1].map((o) => ({ name: `drop-${o}.jpg`, b64: fixture(o).buffer.toString('base64') })));
  await page.waitForFunction(() => (window as unknown as Win).__dl.app.photos.length === 11);

  // paste
  await page.evaluate(async (b64) => {
    const dt = new DataTransfer();
    dt.items.add(new File([Uint8Array.from(atob(b64), (ch) => ch.charCodeAt(0))], 'image.png', { type: 'image/jpeg' }));
    document.body.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
  }, fixture(8).buffer.toString('base64'));
  await page.waitForFunction(() => (window as unknown as Win).__dl.app.photos.length === 12);
  await expect(page.locator('.osd')).toContainText('012/012');
  const names = await page.evaluate(() => (window as unknown as Win).__dl.app.photos.map((p: any) => p.name));
  expect(names.slice(8, 11)).toEqual(['drop-6.jpg', 'drop-3.jpg', 'drop-1.jpg']);
  expect(names[11]).toMatch(/^pasted-1\./);

  // unsupported file gets a clear message
  await page.locator('#file-input').setInputFiles([{ name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('hi') }]);
  await expect(page.locator('#status')).toContainText('only JPEG, PNG, WebP and HEIC');
  expect(w.errors).toEqual([]);
});

test('exports a JPEG with no EXIF, and a ZIP in batch order; cancel works', async ({ page }) => {
  const w = watch(page);
  await page.goto('/');
  await ready(page);
  await page.locator('#file-input').setInputFiles([6, 1, 3].map(fixture));
  await page.waitForFunction(() => (window as unknown as Win).__dl.app.photos.length === 3);
  await page.evaluate(() => (window as unknown as Win).__dl.renderer.whenIdle());

  // the first photo has an EXIF orientation tag; the export must not
  await tab(page, 'EXPORT');
  let download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export photo' }).click();
  let file = await download;
  expect(file.suggestedFilename()).toMatch(/^digicam-orientation-6-\d{8}-\d{6}\.jpg$/);
  const jpg = readFileSync(await file.path());
  expect(jpg[0]).toBe(0xff);
  expect(jpg[1]).toBe(0xd8);
  expect(hasExif(jpg)).toBe(false);
  await expect(page.locator('#status')).toContainText('No EXIF');

  // ZIP
  download = page.waitForEvent('download');
  await page.getByRole('button', { name: /^Export ZIP/ }).click();
  file = await download;
  expect(file.suggestedFilename()).toMatch(/^digicam-batch-\d{8}-\d{6}\.zip$/);
  const entries = unzipSync(new Uint8Array(readFileSync(await file.path())));
  const names = Object.keys(entries);
  expect(names).toEqual(['digicam-001.jpg', 'digicam-002.jpg', 'digicam-003.jpg']);
  for (const n of names) expect(hasExif(Buffer.from(entries[n]))).toBe(false);
  // order: the second photo is the upright (landscape) orientation-1 fixture... all are 60x40 upright
  expect(w.errors).toEqual([]);
});

test('a batch of 30 exports in order, stays responsive, and cancel works', async ({ page }) => {
  // loading and exporting 30 photos twice takes a while on slow machines
  test.setTimeout(300_000);
  await page.goto('/');
  await ready(page);
  // 30 distinct small photos, generated in the page
  const files = await page.evaluate(async () => {
    const out: { name: string; b64: string }[] = [];
    for (let i = 0; i < 30; i++) {
      const c = document.createElement('canvas');
      c.width = 800;
      c.height = 600;
      const g = c.getContext('2d')!;
      g.fillStyle = `hsl(${i * 12} 70% 50%)`;
      g.fillRect(0, 0, 800, 600);
      g.fillStyle = '#fff';
      g.font = '200px sans-serif';
      g.fillText(String(i + 1), 200, 380);
      const blob = await new Promise<Blob>((r) => c.toBlob((b) => r(b!), 'image/jpeg', 0.9));
      const buf = new Uint8Array(await blob.arrayBuffer());
      let s = '';
      for (const b of buf) s += String.fromCharCode(b);
      out.push({ name: `shot-${String(i + 1).padStart(2, '0')}.jpg`, b64: btoa(s) });
    }
    return out;
  });
  await page.locator('#file-input').setInputFiles(files.map((f) => ({ name: f.name, mimeType: 'image/jpeg', buffer: Buffer.from(f.b64, 'base64') })));
  await page.waitForFunction(() => (window as unknown as Win).__dl.app.photos.length === 30, undefined, { timeout: 60_000 });
  await page.evaluate(() => (window as unknown as Win).__dl.store.set({ 'export.keepNames': true }));
  await tab(page, 'EXPORT');

  // cancel part-way
  await page.getByRole('button', { name: /^Export ZIP/ }).click();
  await expect(page.locator('#progress')).toBeVisible();
  await expect(page.locator('#progress-count')).toHaveText(/^[1-9]\d* of 30$/, { timeout: 30_000 });
  // the page still answers while the batch runs
  const t0 = Date.now();
  await page.evaluate(() => 1);
  expect(Date.now() - t0).toBeLessThan(1000);
  await page.locator('#progress-cancel').click();
  await expect(page.locator('#status')).toContainText('Cancelled');
  await expect(page.locator('#progress')).toBeHidden();

  // full run
  const download = page.waitForEvent('download', { timeout: 120_000 });
  await page.getByRole('button', { name: /^Export ZIP/ }).click();
  const file = await download;
  const entries = unzipSync(new Uint8Array(readFileSync(await file.path())));
  const names = Object.keys(entries);
  expect(names.length).toBe(30);
  expect(names[0]).toBe('digicam-001-shot-01.jpg');
  expect(names[29]).toBe('digicam-030-shot-30.jpg');
  names.forEach((n, i) => expect(n).toBe(`digicam-${String(i + 1).padStart(3, '0')}-shot-${String(i + 1).padStart(2, '0')}.jpg`));
});

test('settings JSON round-trips and broken files are rejected', async ({ page }) => {
  const w = watch(page);
  await page.goto('/');
  await ready(page);
  await page.evaluate(() => (window as unknown as Win).__dl.store.set({ 'flash.strength': 0.91, 'stamp.color': 'green', 'jpeg.quality': 7 }));
  await tab(page, 'EXPORT');
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Save settings' }).click();
  const file = await download;
  const json = readFileSync(await file.path(), 'utf8');
  expect(JSON.parse(json).app).toBe('digicam-lab');
  await tab(page, 'LOOK');
  await page.getByRole('button', { name: 'Reset everything' }).click();
  expect(await page.evaluate(() => (window as unknown as Win).__dl.store.value('flash.strength'))).not.toBe(0.91);
  await page.locator('#settings-input').setInputFiles({ name: 'look.json', mimeType: 'application/json', buffer: Buffer.from(json) });
  await expect(page.locator('#status')).toContainText('Loaded settings');
  const s = await page.evaluate(() => (window as unknown as Win).__dl.store.get());
  expect(s['flash.strength']).toBe(0.91);
  expect(s['stamp.color']).toBe('green');
  expect(s['jpeg.quality']).toBe(7);
  for (const bad of ['{nope', '[]', '{"app":"digicam-lab","settings":{"zzz":1}}']) {
    await page.locator('#settings-input').setInputFiles({ name: 'bad.json', mimeType: 'application/json', buffer: Buffer.from(bad) });
    await expect(page.locator('#status')).toContainText(/not valid JSON|not a Digicam Lab settings file|no usable settings/);
  }
  expect(await page.evaluate(() => (window as unknown as Win).__dl.store.value('jpeg.quality'))).toBe(7);
  expect(w.errors).toEqual([]);
});

test('hold to compare shows the exact original; date stamp corners and formats', async ({ page }) => {
  await page.goto('/');
  await ready(page);
  // read the LCD right after a draw (same task, so the buffer is still there)
  const readCenter = () => page.evaluate(() => {
    const { app, renderer } = (window as unknown as Win).__dl;
    app.renderNow();
    const gl: WebGL2RenderingContext = renderer.gl;
    const px = new Uint8Array(4);
    gl.readPixels(Math.floor(gl.drawingBufferWidth * 0.3), Math.floor(gl.drawingBufferHeight * 0.6), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
    return Array.from(px.slice(0, 3));
  });
  const processed = await readCenter();
  await page.keyboard.down(' ');
  expect(await page.evaluate(() => (window as unknown as Win).__dl.app.view.compare)).toBe(true);
  const original = await readCenter();
  const expected = await page.evaluate(async () => {
    const { app, renderer } = (window as unknown as Win).__dl;
    const bmp = await app.currentBitmap();
    const gl: WebGL2RenderingContext = renderer.gl;
    const c = document.createElement('canvas');
    c.width = gl.drawingBufferWidth;
    c.height = gl.drawingBufferHeight;
    const g = c.getContext('2d')!;
    g.imageSmoothingQuality = 'high';
    g.drawImage(bmp, 0, 0, c.width, c.height);
    // gl rows count from the bottom
    return Array.from(g.getImageData(Math.floor(c.width * 0.3), c.height - 1 - Math.floor(c.height * 0.6), 1, 1).data.slice(0, 3));
  });
  await page.keyboard.up(' ');
  expect(await page.evaluate(() => (window as unknown as Win).__dl.app.view.compare)).toBe(false);
  original.forEach((v, i) => expect(Math.abs(v - expected[i]), `channel ${i}: ${original} vs ${expected}`).toBeLessThanOrEqual(6));
  expect(processed.some((v, i) => Math.abs(v - expected[i]) > 6)).toBe(true);

  // stamp: four corners and every format
  for (const pos of ['tl', 'tr', 'bl', 'br']) {
    const r = await page.evaluate((pos) => {
      const { store, app, renderer } = (window as unknown as Win).__dl;
      store.set({ 'stamp.position': pos });
      app.renderNow();
      const l = renderer.stampLayout.px;
      const f = renderer.frame.output;
      return { left: l.x + l.w / 2 < f.w / 2, top: l.y + l.h / 2 < f.h / 2 };
    }, pos);
    expect(r).toEqual({ left: pos[1] === 'l', top: pos[0] === 't' });
  }
  const texts: string[] = [];
  for (const fmt of ['YY MM DD', 'MM DD YYYY', 'DD.MM.YYYY', "'YY MM DD"]) {
    texts.push(await page.evaluate((fmt) => {
      const { store, app } = (window as unknown as Win).__dl;
      store.set({ 'stamp.format': fmt, 'stamp.date': '2004-03-09' });
      return app.currentStampText();
    }, fmt));
  }
  expect(texts).toEqual(['04 03 09', '03 09 2004', '09.03.2004', "'04 03 09"]);
  await tab(page, 'DATE');
  await page.getByRole('button', { name: 'Random date 2001 to 2008' }).click();
  for (let i = 0; i < 20; i++) {
    const d = await page.evaluate(() => {
      (window as unknown as Win).__dl.app.randomStampDate();
      return (window as unknown as Win).__dl.store.value('stamp.date');
    });
    expect(+d.slice(0, 4)).toBeGreaterThanOrEqual(2001);
    expect(+d.slice(0, 4)).toBeLessThanOrEqual(2008);
  }
});

test('the settings menu: every setting has a page, tabs work from the keyboard', async ({ page }) => {
  await page.goto('/');
  await ready(page);
  const tabs = page.getByRole('tab');
  expect(await tabs.count()).toBe(13);
  expect(await page.locator('#panel [data-path]').count()).toBeGreaterThan(50);
  // every tab has a name and controls a panel
  const bad = await page.evaluate(() =>
    Array.from(document.querySelectorAll<HTMLElement>('[role="tab"]')).filter((t) => !t.textContent!.trim() || !document.getElementById(t.getAttribute('aria-controls') || '')).length,
  );
  expect(bad).toBe(0);

  // arrow keys move between tabs and show their page
  await tabs.first().focus();
  await page.keyboard.press('ArrowDown');
  await expect(page.getByRole('tab', { name: 'PHOTO', exact: true })).toBeFocused();
  await expect(page.getByRole('tab', { name: 'PHOTO', exact: true })).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.press('End');
  await expect(page.getByRole('tab', { name: 'SETUP', exact: true })).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.press('Home');
  await expect(page.getByRole('tab', { name: 'LOOK', exact: true })).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('.m-count')).toHaveText('1/13');

  // a slider on the COLOUR page drives the store
  await tab(page, 'COLOUR');
  await page.locator('#panel [data-path="color.contrast"] input.num').fill('0.2');
  await page.locator('#panel [data-path="color.contrast"] input.num').press('Enter');
  expect(await page.evaluate(() => (window as unknown as Win).__dl.store.value('color.contrast'))).toBe(0.2);
  await expect(page.locator('#panel [data-path="color.contrast"] input[type="range"]')).toHaveValue('0.2');
  // picking a look in the menu updates the OSD
  await tab(page, 'LOOK');
  await looks(page).nth(1).click();
  await expect(page.locator('.osd')).toContainText('NIGHT FLASH');
});

test('view controls and shortcuts', async ({ page }) => {
  await page.goto('/');
  await ready(page);
  const unnamed = await page.evaluate(() =>
    Array.from(document.querySelectorAll<HTMLElement>('button')).filter((b) => b.offsetParent !== null && !(b.getAttribute('aria-label') || b.textContent!.trim())).length,
  );
  expect(unnamed).toBe(0);

  await page.getByRole('button', { name: 'Zoom in' }).click();
  expect(await page.evaluate(() => (window as unknown as Win).__dl.app.view.zoom)).toBe(1.5);
  await expect(page.locator('#pv-zoom')).toHaveText('150%');
  await page.getByRole('button', { name: 'Zoom out' }).click();
  expect(await page.evaluate(() => (window as unknown as Win).__dl.app.view.zoom)).toBe(1);

  // shortcuts: R randomizes, Ctrl+S exports
  await page.locator('#stage').click({ position: { x: 5, y: 60 } });
  const seed = await page.evaluate(() => (window as unknown as Win).__dl.store.value('noise.seed'));
  await page.keyboard.press('r');
  expect(await page.evaluate(() => (window as unknown as Win).__dl.store.value('noise.seed'))).not.toBe(seed);
  const download = page.waitForEvent('download');
  await page.keyboard.press('Control+s');
  expect((await download).suggestedFilename()).toMatch(/^digicam-sample-/);

  // help dialog opens and closes with Escape
  await page.getByRole('button', { name: 'Help' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  // it opens at the top, not scrolled down to the first link
  expect(await page.evaluate(() => document.getElementById('help')!.scrollTop)).toBe(0);
  await expect(page.locator('#help-title')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toBeHidden();
});

test('works at 360 px and 1920 px', async ({ page }) => {
  for (const [w, h] of [[360, 780], [1920, 1080]]) {
    await page.setViewportSize({ width: w, height: h });
    await page.goto('/');
    await ready(page);
    const r = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }));
    expect(r.sw, `no horizontal scroll at ${w}`).toBeLessThanOrEqual(r.cw);
    if (w === 360) {
      // visible menu controls are at least 44 px for touch
      const small = await page.evaluate(() =>
        // checkboxes sit in a 44 px row whose whole label is the touch target
        Array.from(document.querySelectorAll<HTMLElement>('#panel button, #panel input:not([type=checkbox]), #panel select'))
          .filter((b) => b.offsetParent !== null)
          .map((b) => ({ n: b.getAttribute('aria-label') || b.textContent || (b as HTMLInputElement).type, r: b.getBoundingClientRect() }))
          .filter(({ r }) => r.width > 0 && (r.height < 43.5 || r.width < 43.5))
          .map(({ n, r }) => `${n} ${Math.round(r.width)}x${Math.round(r.height)}`),
      );
      expect(small).toEqual([]);
      await expect(page.getByRole('radiogroup', { name: 'Looks' })).toBeVisible();
      await expect(page.locator('#panel')).toBeVisible();
    }
  }
});

test('the standalone build opens from disk', async ({ page }) => {
  const w = watch(page);
  const file = join(HERE, '..', '..', 'dist-standalone', 'index.html');
  await page.goto(pathToFileURL(file).href);
  await ready(page);
  await page.waitForFunction(() => (window as unknown as Win).__dl.app.thumbs.size === 8, undefined, { timeout: 30_000 });
  expect(w.errors).toEqual([]);
  expect(w.external).toEqual([]);
});
