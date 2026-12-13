import './style.css';
import { App } from './app';
import { buildPanel } from './ui/panel';
import { buildFilmstrip } from './ui/filmstrip';
import { installShortcuts } from './ui/shortcuts';
import { loadStampFonts } from './stamp/render';
import { GLError } from './gl/gl';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

const ZOOMS = [1, 1.5, 2, 3, 4];

async function start(): Promise<void> {
  const root = $('app');
  const screen = $('screen');
  const canvas = $<HTMLCanvasElement>('view');
  let app: App;
  try {
    app = new App(canvas);
  } catch (e) {
    root.innerHTML = `<p class="fatal">${e instanceof GLError ? e.message : 'Digicam Lab could not start WebGL2 in this browser.'}</p>`;
    return;
  }
  const fileInput = $<HTMLInputElement>('file-input');
  const settingsInput = $<HTMLInputElement>('settings-input');
  const openFiles = () => fileInput.click();
  const openSettings = () => settingsInput.click();
  fileInput.addEventListener('change', () => {
    const files = Array.from(fileInput.files ?? []);
    fileInput.value = '';
    if (files.length) void loadFiles(files);
  });
  settingsInput.addEventListener('change', () => {
    const f = settingsInput.files?.[0];
    settingsInput.value = '';
    if (f) void app.loadSettings(f);
  });

  buildPanel($('panel'), app, { openFiles, openSettings });
  buildFilmstrip($('filmstrip'), app, openFiles);
  $('plain-screen').append(screen);
  const zoom = (d: number) => {
    const z = app.view.zoom;
    let i = ZOOMS.findIndex((v) => v >= z - 1e-6);
    if (i < 0) i = ZOOMS.length - 1;
    app.setView({ zoom: ZOOMS[Math.max(0, Math.min(ZOOMS.length - 1, i + d))] });
  };

  const loadFiles = async (files: File[]) => {
    await app.addFiles(files);
  };

  // rule-of-thirds guide (display only)
  const syncThirds = () => screen.classList.toggle('show-thirds', !!app.store.value('display.thirds'));
  app.store.subscribe(syncThirds);
  syncThirds();

  // on-screen info, like a camera's LCD: look, frame size, zoom and photo number (display only)
  const osd = document.createElement('div');
  osd.className = 'osd';
  osd.setAttribute('aria-hidden', 'true');
  osd.innerHTML = '<span class="o-tl"></span><span class="o-tr o-full"></span><span class="o-bl o-full"></span><span class="o-br o-full"></span>';
  screen.append(osd);
  const syncOsd = () => {
    const mode = app.store.value<string>('display.osd');
    osd.hidden = mode === 'none';
    osd.classList.toggle('minimal', mode === 'minimal');
    const look = app.currentLook();
    const f = app.renderer.frame;
    const n = (v: number) => String(v).padStart(3, '0');
    osd.querySelector('.o-tl')!.textContent = look ? look.name.toUpperCase() : 'CUSTOM';
    osd.querySelector('.o-tr')!.textContent = f ? `${f.output.w}x${f.output.h}` : '';
    osd.querySelector('.o-bl')!.textContent = `${n(app.current + 1)}/${n(app.photos.length)}`;
    osd.querySelector('.o-br')!.textContent = app.view.zoom > 1 ? `x${app.view.zoom.toFixed(1)}` : '';
  };
  app.store.subscribe(syncOsd);
  for (const ev of ['look', 'current', 'photos', 'view'] as const) app.on(ev, syncOsd);

  // help
  $('btn-help').addEventListener('click', () => {
    const help = $<HTMLDialogElement>('help');
    help.showModal();
    // open at the top: the first focusable element (the source link) sits at the bottom
    help.scrollTop = 0;
    $('help-title').focus({ preventScroll: true });
  });

  // status bar
  const status = $('status');
  app.on('status', () => (status.textContent = app.statusText));

  // progress overlay
  const prog = $('progress');
  const progBar = $<HTMLProgressElement>('progress-bar');
  const progCancel = $<HTMLButtonElement>('progress-cancel');
  progCancel.addEventListener('click', () => app.progress?.cancel?.());
  app.on('busy', () => {
    const p = app.progress;
    // short single exports do not need a dialog
    prog.hidden = !p || p.total < 2;
    if (!p) return;
    $('progress-label').textContent = p.label;
    progBar.max = p.total;
    progBar.value = p.done;
    $('progress-count').textContent = `${p.done} of ${p.total}`;
    progCancel.hidden = !p.cancel;
    if (!prog.hidden && p.cancel && document.activeElement !== progCancel) progCancel.focus();
  });

  // ---------- canvas sizing ----------
  function fit(): void {
    const box = screen.getBoundingClientRect();
    const f = app.renderer.frame;
    const aspect = f ? f.output.w / f.output.h : 4 / 3;
    let w = box.width;
    let h = w / aspect;
    if (h > box.height) {
      h = box.height;
      w = h * aspect;
    }
    if (w < 2 || h < 2) return;
    canvas.style.width = `${w}px`;
    canvas.style.height = `${h}px`;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const pw = Math.round(w * dpr);
    const ph = Math.round(h * dpr);
    if (canvas.width !== pw || canvas.height !== ph) {
      canvas.width = pw;
      canvas.height = ph;
      app.requestRender();
    }
    $('pv-size').textContent = f ? `${f.output.w} x ${f.output.h} px` : '';
  }
  new ResizeObserver(fit).observe(screen);
  let lastAspect = 0;
  const afterRender = () => {
    const f = app.renderer.frame;
    if (!f) return;
    const a = f.output.w / f.output.h;
    if (Math.abs(a - lastAspect) > 1e-4) {
      lastAspect = a;
      fit();
    }
    $('pv-size').textContent = `${f.output.w} x ${f.output.h} px`;
    placeSplit();
    syncOsd();
  };
  const origRender = app.renderNow.bind(app);
  app.renderNow = () => {
    origRender();
    afterRender();
  };

  // ---------- split handle ----------
  const split = $('split-handle');
  const placeSplit = () => {
    const on = !!app.store.value('display.split');
    split.hidden = !on;
    if (!on) return;
    const c = canvas.getBoundingClientRect();
    const s = screen.getBoundingClientRect();
    const f = app.renderer.frame;
    if (!f) return;
    const z = app.view.zoom;
    const x = (app.view.split - app.view.center[0]) * z * c.width + c.width / 2 + c.left - s.left;
    split.style.left = `${x}px`;
    split.style.top = `${c.top - s.top}px`;
    split.style.height = `${c.height}px`;
    split.setAttribute('aria-valuenow', String(Math.round(app.view.split * 100)));
  };
  let splitDrag = false;
  split.addEventListener('pointerdown', (e) => {
    splitDrag = true;
    split.setPointerCapture(e.pointerId);
    e.stopPropagation();
  });
  split.addEventListener('pointermove', (e) => {
    if (!splitDrag) return;
    const c = canvas.getBoundingClientRect();
    const u = app.view.center[0] + ((e.clientX - c.left) / c.width - 0.5) / app.view.zoom;
    app.setView({ split: Math.min(1, Math.max(0, u)) });
  });
  split.addEventListener('pointerup', () => (splitDrag = false));
  split.addEventListener('keydown', (e) => {
    const d = e.key === 'ArrowLeft' ? -0.02 : e.key === 'ArrowRight' ? 0.02 : 0;
    if (!d) return;
    e.preventDefault();
    e.stopPropagation();
    app.setView({ split: Math.min(1, Math.max(0, app.view.split + d)) });
  });

  // ---------- drag on the photo: pan when zoomed, move the crop otherwise ----------
  let drag: { x: number; y: number; cx: number; cy: number; center: [number, number] } | null = null;
  canvas.addEventListener('pointerdown', (e) => {
    canvas.setPointerCapture(e.pointerId);
    const s = app.store.get();
    drag = { x: e.clientX, y: e.clientY, cx: s['sensor.cropX'] as number, cy: s['sensor.cropY'] as number, center: [...app.view.center] };
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const f = app.renderer.frame;
    const img = app.renderer.photoSize;
    if (!f || !img) return;
    const r = canvas.getBoundingClientRect();
    const dx = e.clientX - drag.x;
    const dy = e.clientY - drag.y;
    if (app.view.zoom > 1) {
      app.setView({ center: [drag.center[0] - dx / r.width / app.view.zoom, drag.center[1] - dy / r.height / app.view.zoom] });
      return;
    }
    if (app.store.value('sensor.aspect') === 'original') return;
    const pxPerCss = f.crop.w / r.width;
    const patch: Record<string, number> = {};
    if (img.w > f.crop.w) patch['sensor.cropX'] = Math.min(1, Math.max(0, drag.cx - (dx * pxPerCss) / (img.w - f.crop.w)));
    if (img.h > f.crop.h) patch['sensor.cropY'] = Math.min(1, Math.max(0, drag.cy - (dy * pxPerCss) / (img.h - f.crop.h)));
    app.store.set(patch);
  });
  const endDrag = () => (drag = null);
  canvas.addEventListener('pointerup', endDrag);
  canvas.addEventListener('pointercancel', endDrag);
  canvas.addEventListener('wheel', (e) => {
    if (!e.ctrlKey && app.view.zoom === 1) return;
    e.preventDefault();
    zoom(e.deltaY < 0 ? 1 : -1);
  }, { passive: false });

  // plain view toolbar
  $('pv-zoom-in').addEventListener('click', () => zoom(1));
  $('pv-zoom-out').addEventListener('click', () => zoom(-1));
  app.on('view', () => ($('pv-zoom').textContent = `${Math.round(app.view.zoom * 100)}%`));
  const pvCompare = $('pv-compare');
  pvCompare.addEventListener('pointerdown', () => app.setView({ compare: true }));
  for (const ev of ['pointerup', 'pointerleave', 'pointercancel', 'blur']) pvCompare.addEventListener(ev, () => app.setView({ compare: false }));
  pvCompare.addEventListener('keydown', (e) => {
    if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) {
      e.preventDefault();
      e.stopPropagation();
      app.setView({ compare: true });
    }
  });
  pvCompare.addEventListener('keyup', (e) => {
    if (e.key === ' ' || e.key === 'Enter') {
      e.preventDefault();
      e.stopPropagation();
      app.setView({ compare: false });
    }
  });

  // ---------- drop and paste ----------
  const hint = $('drop-hint');
  let depth = 0;
  const hasFiles = (e: DragEvent) => !!e.dataTransfer && Array.from(e.dataTransfer.types).includes('Files');
  window.addEventListener('dragenter', (e) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    depth++;
    hint.hidden = false;
  });
  window.addEventListener('dragover', (e) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    e.dataTransfer!.dropEffect = 'copy';
  });
  window.addEventListener('dragleave', () => {
    depth = Math.max(0, depth - 1);
    if (!depth) {
      hint.hidden = true;
    }
  });
  window.addEventListener('drop', (e) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    depth = 0;
    hint.hidden = true;
    void loadFiles(Array.from(e.dataTransfer!.files));
  });
  window.addEventListener('paste', (e) => {
    const t = e.target as HTMLElement;
    if (t.closest('input, textarea')) return;
    const files = Array.from(e.clipboardData?.files ?? []);
    if (!files.length) return;
    e.preventDefault();
    void loadFiles(files.map((f, i) => (f.name && f.name !== 'image.png' ? f : new File([f], `pasted-${i + 1}.${(f.type.split('/')[1] || 'png').replace('jpeg', 'jpg')}`, { type: f.type }))));
  });

  installShortcuts(app);

  // ---------- go ----------
  fit();
  await loadStampFonts();
  await app.loadSample();
  app.status('Sample loaded. Drop your own photos anywhere, or open them in the Photo tab.');

  // for tests and the screenshot script
  (window as unknown as { __dl: unknown }).__dl = { app, store: app.store, renderer: app.renderer };
}

void start();
