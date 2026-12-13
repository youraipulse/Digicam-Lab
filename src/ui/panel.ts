// The settings panel, laid out like the menu of an early-2000s compact camera:
// a header bar, a column of tabs on the left and one page of settings at a time.
// Every setting is still a normal, accessible form control.

import type { App } from '../app';
import { fieldsIn, SECTIONS, type SectionId } from '../state/schema';
import type { Settings } from '../state/settings';
import { LOOKS } from '../looks/presets';
import { todayIso, isValidIsoDate, isValidTime } from '../stamp/format';
import { control, el, segmented, slider, textInput, type Updater } from './controls';

export interface PanelHooks {
  openFiles(): void;
  openSettings(): void;
}

function button(label: string, onClick: () => void, cls = 'btn small', extra: Record<string, unknown> = {}): HTMLButtonElement {
  const b = el('button', { type: 'button', class: cls, textContent: label, ...extra });
  b.addEventListener('click', onClick);
  return b;
}

/** Camera-only preferences from earlier versions; kept in the schema so old settings files load. */
const HIDDEN = new Set(['display.grid', 'display.tint', 'display.sound']);

export function buildPanel(root: HTMLElement, app: App, hooks: PanelHooks): void {
  const store = app.store;
  const menu = buildMenuFrame(root);
  const updaters: Updater[] = [];
  const visibility: [HTMLElement, (s: Settings) => boolean][] = [];
  const add = (parent: HTMLElement, node: HTMLElement, update?: Updater, show?: (s: Settings) => boolean) => {
    parent.append(node);
    if (update) updaters.push(update);
    if (show) visibility.push([node, show]);
  };

  // ---------- looks ----------
  const looksBox = menu.page('look', 'LOOK', 'Look');
  const lookRow = el('div', { class: 'looks', role: 'radiogroup', 'aria-label': 'Looks' });
  const lookButtons = LOOKS.map((look, i) => {
    const holder = el('span', { class: 'look-thumb' });
    const b = el('button', { type: 'button', class: 'look', role: 'radio', 'aria-checked': 'false', 'data-look': look.id }, holder, el('span', { textContent: look.name }));
    b.tabIndex = i === 0 ? 0 : -1;
    b.addEventListener('click', () => app.applyLook(look));
    b.addEventListener('keydown', (e) => {
      const d = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
      if (!d) return;
      e.preventDefault();
      e.stopPropagation();
      const next = (i + d + LOOKS.length) % LOOKS.length;
      app.applyLook(LOOKS[next]);
      lookButtons[next].b.focus();
    });
    lookRow.append(b);
    return { b, holder, look };
  });
  looksBox.append(lookRow);
  const lookActions = el('div', { class: 'btns' },
    button('Randomize', () => app.randomize(), 'btn small', { title: 'Randomize the look (R)' }),
    button('Reset everything', () => app.resetAll()),
  );
  looksBox.append(lookActions);

  const syncLooks = () => {
    const cur = app.currentLook();
    let focusable = false;
    for (const { b, look } of lookButtons) {
      const on = cur?.id === look.id;
      b.setAttribute('aria-checked', String(on));
      b.tabIndex = on ? 0 : -1;
      if (on) focusable = true;
    }
    if (!focusable) lookButtons[0].b.tabIndex = 0;
  };
  const syncThumbs = () => {
    for (const { holder, look } of lookButtons) {
      const src = app.thumbs.get(look.id);
      if (!src) continue;
      let c = holder.querySelector('canvas');
      if (!c) {
        c = el('canvas', { 'aria-hidden': 'true' });
        holder.append(c);
      }
      c.width = src.width;
      c.height = src.height;
      c.getContext('2d')!.drawImage(src, 0, 0);
    }
  };
  app.on('thumbs', syncThumbs);
  app.on('look', syncLooks);

  // ---------- photos ----------
  const photos = menu.page('photos', 'PHOTO', 'Photos');
  photos.append(
    el('div', { class: 'btns' },
      button('Open photos', hooks.openFiles, 'btn small primary'),
      button('Sample scene', () => void app.loadSample()),
    ),
    el('p', { class: 'note', textContent: 'Drop up to 30 photos anywhere on the page, pick them, or paste one. JPEG, PNG and WebP; HEIC where the browser can open it.' }),
  );

  // ---------- settings sections ----------
  for (const sec of SECTIONS) {
    const body = menu.page(sec.id, sec.short, sec.title);
    body.dataset.section = sec.id;
    buildSection(sec.id, body, add, app, hooks);
    const paths = fieldsIn(sec.id).map((f) => f.path).filter((p) => p !== 'stamp.date' && p !== 'stamp.time' && p !== 'stamp.custom' && !HIDDEN.has(p));
    body.append(el('div', { class: 'btns section-reset' }, button(`Reset ${sec.title.toLowerCase()}`, () => app.resetPaths(paths))));
  }
  menu.select(0, false);

  const update = () => {
    const s = store.get();
    updaters.forEach((u) => u());
    for (const [node, show] of visibility) node.hidden = !show(s);
  };
  store.subscribe(update);
  app.on('current', update);
  app.on('photos', update);
  update();
  syncLooks();
}

type Add = (parent: HTMLElement, node: HTMLElement, update?: Updater, show?: (s: Settings) => boolean) => void;

function buildSection(id: SectionId, body: HTMLElement, add: Add, app: App, hooks: PanelHooks): void {
  const store = app.store;
  const ctl = (path: string, show?: (s: Settings) => boolean) => {
    const [row, up] = control(store, path);
    add(body, row, up, show);
  };
  const seg = (path: string, show?: (s: Settings) => boolean) => {
    const [row, up] = segmented(store, path);
    add(body, row, up, show);
  };
  const note = (text: string, show?: (s: Settings) => boolean) => add(body, el('p', { class: 'note', textContent: text }), undefined, show);

  switch (id) {
    case 'sensor':
      seg('sensor.mp');
      ctl('sensor.output');
      ctl('sensor.maxSide', (s) => s['sensor.output'] === 'max');
      seg('sensor.aspect');
      ctl('sensor.cropX', (s) => s['sensor.aspect'] !== 'original');
      ctl('sensor.cropY', (s) => s['sensor.aspect'] !== 'original');
      note('Drag on the photo to move the crop.', (s) => s['sensor.aspect'] !== 'original');
      break;
    case 'noise':
      for (const f of fieldsIn('noise')) {
        if (f.path === 'noise.seed') {
          const [row, up] = slider(store, f.path);
          row.querySelector('.row-head')!.append(button('New seed', () => store.set({ 'noise.seed': Math.floor(Math.random() * 100000) })));
          add(body, row, up);
        } else ctl(f.path);
      }
      break;
    case 'jpeg':
      ctl('jpeg.quality');
      note('Low quality gives visible 8x8 blocks and colour banding. The JPEG is encoded by your browser at the sensor size, so the exact artefacts differ a little between browsers.');
      break;
    case 'stamp': {
      ctl('stamp.enabled');
      const on = (s: Settings) => s['stamp.enabled'] === true;
      seg('stamp.mode', on);
      // date: '' means today
      const [dateRow, dateUp] = textInput(store, 'stamp.date', 'date', (v) => (v === '' || isValidIsoDate(v) ? v : undefined));
      const dateInput = dateRow.querySelector('input')!;
      dateRow.append(el('div', { class: 'btns' },
        button('Today', () => store.set({ 'stamp.date': '', 'stamp.time': '' })),
        button('Random date 2001 to 2008', () => app.randomStampDate()),
      ));
      add(body, dateRow, () => {
        dateUp();
        if (document.activeElement !== dateInput) dateInput.value = (store.value<string>('stamp.date') || todayIso());
      }, (s) => on(s) && s['stamp.mode'] !== 'custom');
      const [timeRow, timeUp] = textInput(store, 'stamp.time', 'time', (v) => (v === '' || isValidTime(v) ? v : undefined));
      add(body, timeRow, timeUp, (s) => on(s) && s['stamp.mode'] === 'datetime');
      const [customRow, customUp] = textInput(store, 'stamp.custom');
      add(body, customRow, customUp, (s) => on(s) && s['stamp.mode'] === 'custom');
      ctl('stamp.format', (s) => on(s) && s['stamp.mode'] !== 'custom');
      seg('stamp.font', on);
      seg('stamp.color', on);
      seg('stamp.position', on);
      for (const p of ['stamp.size', 'stamp.glow', 'stamp.opacity', 'stamp.softness']) ctl(p, on);

      // per-photo override
      const ovId = 'stamp-own-date';
      const ovCheck = el('input', { type: 'checkbox', id: ovId });
      const ovDate = el('input', { type: 'date', class: 'text', 'aria-label': 'Date for this photo' });
      ovCheck.addEventListener('change', () => app.setPhotoStampDate(ovCheck.checked ? (store.value<string>('stamp.date') || todayIso()) : null));
      ovDate.addEventListener('input', () => {
        if (isValidIsoDate(ovDate.value)) app.setPhotoStampDate(ovDate.value);
      });
      const ovRow = el('div', { class: 'row' },
        el('div', { class: 'inline' }, el('label', { htmlFor: ovId, textContent: 'Own date for this photo' }), ovCheck),
        ovDate);
      add(body, ovRow, () => {
        const p = app.photos[app.current];
        ovCheck.checked = !!p?.stampDate;
        ovDate.hidden = !p?.stampDate;
        if (p?.stampDate && document.activeElement !== ovDate) ovDate.value = p.stampDate;
      }, (s) => on(s) && s['stamp.mode'] !== 'custom');
      break;
    }
    case 'export': {
      seg('export.format');
      ctl('export.quality', (s) => s['export.format'] === 'jpeg');
      ctl('export.keepNames');
      const exp = button('Export photo', () => void app.exportCurrent(), 'btn small primary', { title: 'Export the current photo (Ctrl+S)', id: 'btn-export' });
      const zip = button('Export ZIP', () => void app.exportZip(), 'btn small', { id: 'btn-zip' });
      const copy = button('Copy PNG', () => void app.copyCurrent(), 'btn small', { id: 'btn-copy' });
      copy.hidden = !app.canCopy;
      add(body, el('div', { class: 'btns' }, exp, zip, copy), () => {
        zip.textContent = `Export ZIP (${app.photos.length})`;
      });
      add(body, el('div', { class: 'btns' },
        button('Save settings', () => app.saveSettings()),
        button('Load settings', hooks.openSettings),
      ));
      note('Exports are re-encoded in your browser, so they carry no EXIF, GPS or other metadata from the original photo.');
      break;
    }
    default:
      for (const f of fieldsIn(id)) {
        if (HIDDEN.has(f.path)) continue;
        if (f.kind === 'select' && (f.options?.length ?? 0) <= 3 && id === 'display') seg(f.path);
        else ctl(f.path, f.path === 'flash.shadowStrength' ? (s) => s['flash.shadow'] === true : undefined);
      }
  }
}

interface MenuFrame {
  page(id: string, tab: string, title: string): HTMLElement;
  select(index: number, focus: boolean): void;
}

/** Header bar, vertical tab list and page area. Tabs follow the ARIA tabs pattern. */
function buildMenuFrame(root: HTMLElement): MenuFrame {
  const title = el('span', { class: 'm-title' });
  const count = el('span', { class: 'm-count' });
  const head = el('div', { class: 'm-head', 'aria-hidden': 'true' }, title, count);
  const tabs = el('div', { class: 'm-tabs', role: 'tablist', 'aria-label': 'Settings', 'aria-orientation': 'vertical' });
  const pages = el('div', { class: 'm-pages' });
  root.append(el('div', { class: 'menu' }, head, el('div', { class: 'm-body' }, tabs, pages)));

  const list: { tab: HTMLButtonElement; page: HTMLElement; title: string }[] = [];
  let current = -1;
  const select = (i: number, focus: boolean) => {
    current = (i + list.length) % list.length;
    list.forEach((it, j) => {
      const on = j === current;
      it.tab.setAttribute('aria-selected', String(on));
      it.tab.tabIndex = on ? 0 : -1;
      it.page.hidden = !on;
    });
    title.textContent = list[current].title.toUpperCase();
    count.textContent = `${current + 1}/${list.length}`;
    pages.scrollTop = 0;
    if (focus) list[current].tab.focus();
  };
  tabs.addEventListener('keydown', (e) => {
    const k = e.key;
    let next = -1;
    if (k === 'ArrowDown' || k === 'ArrowRight') next = current + 1;
    else if (k === 'ArrowUp' || k === 'ArrowLeft') next = current - 1;
    else if (k === 'Home') next = 0;
    else if (k === 'End') next = list.length - 1;
    if (next === -1) return;
    e.preventDefault();
    e.stopPropagation();
    select(next, true);
  });
  return {
    page(id, tabLabel, pageTitle) {
      const tab = el('button', { type: 'button', class: 'm-tab', role: 'tab', id: `tab-${id}`, 'aria-controls': `page-${id}`, 'aria-selected': 'false', textContent: tabLabel });
      const page = el('section', { class: 'm-page', role: 'tabpanel', id: `page-${id}`, 'aria-labelledby': `tab-${id}` });
      page.hidden = true;
      const index = list.length;
      tab.addEventListener('click', () => select(index, false));
      list.push({ tab, page, title: pageTitle });
      tabs.append(tab);
      pages.append(page);
      return page;
    },
    select,
  };
}
