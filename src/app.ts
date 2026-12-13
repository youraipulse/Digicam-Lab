// App state outside the settings: the photo batch, the view, exports and thumbnails.

import { Store } from './state/store';
import { defaults, parseSettingsFile, serialize, SettingsFileError, type Settings, type Value } from './state/settings';
import { FIELDS, LOOK_PATHS } from './state/schema';
import { Renderer, frameFor, type View } from './pipeline/renderer';
import { Pipeline } from './pipeline/pipeline';
import { decodePhoto, filterFiles, LoadError, MAX_BATCH, thumbnail } from './input/load';
import { sampleBitmap, SAMPLE_NAME } from './input/sample';
import { LOOKS, matchLook, randomLook, type Look } from './looks/presets';
import { randomDate, stampText } from './stamp/format';
import { buildZip, clipboardSupported, copyPng, download, type ZipEntry } from './export/files';
import { exportFilename, zipEntryName, zipFilename } from './state/filename';
import { removeAt } from './export/batch';

export interface Photo {
  id: string;
  name: string;
  /** null for the built-in sample scene. */
  blob: Blob | null;
  w: number;
  h: number;
  thumb: ImageBitmap;
  /** Per-photo date stamp override (ISO date), or null to use the shared date. */
  stampDate: string | null;
}

type Event = 'photos' | 'current' | 'view' | 'thumbs' | 'status' | 'busy' | 'saved' | 'look';

export interface Progress {
  label: string;
  done: number;
  total: number;
  cancel: (() => void) | null;
}

let seq = 0;
const PREFS_KEY = 'digicam-lab:prefs';

export class App {
  readonly store = new Store();
  readonly renderer: Renderer;
  photos: Photo[] = [];
  current = -1;
  view: View = { compare: false, split: 0.5, zoom: 1, center: [0.5, 0.5] };
  /** Look thumbnails, keyed by look id. */
  thumbs = new Map<string, HTMLCanvasElement>();
  progress: Progress | null = null;
  statusText = '';
  private bitmap: ImageBitmap | null = null;
  private listeners = new Map<Event, Set<() => void>>();
  private raf = 0;
  private thumbTimer = 0;
  private thumbRun = 0;
  private thumbPipe: Pipeline;
  private loadSeq = 0;

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new Renderer(canvas);
    this.thumbPipe = new Pipeline(this.renderer.programs);
    this.renderer.onAsync = () => this.requestRender();
    this.loadPrefs();
    this.store.subscribe((changed) => {
      this.requestRender();
      const prefsOnly = [...changed].every((k) => k.startsWith('display.'));
      if (prefsOnly) this.savePrefs();
      if ([...changed].some((k) => k.startsWith('sensor.aspect') || k.startsWith('sensor.crop'))) this.scheduleThumbs();
      if ([...changed].some((k) => LOOK_PATHS.includes(k))) this.emit('look');
    });
  }

  on(e: Event, fn: () => void): void {
    if (!this.listeners.has(e)) this.listeners.set(e, new Set());
    this.listeners.get(e)!.add(fn);
  }

  private emit(e: Event): void {
    this.listeners.get(e)?.forEach((f) => f());
  }

  // ---------- prefs ----------
  private loadPrefs(): void {
    try {
      const raw = JSON.parse(localStorage.getItem(PREFS_KEY) ?? '{}') as Record<string, unknown>;
      const patch: Record<string, Value> = {};
      for (const f of FIELDS) if (f.pref && typeof raw[f.path] === typeof f.def) patch[f.path] = raw[f.path] as Value;
      this.store.set(patch);
    } catch {
      /* storage may be blocked */
    }
  }

  private savePrefs(): void {
    try {
      const s = this.store.get();
      const out: Record<string, Value> = {};
      for (const f of FIELDS) if (f.pref) out[f.path] = s[f.path];
      localStorage.setItem(PREFS_KEY, JSON.stringify(out));
    } catch {
      /* ignore */
    }
  }

  // ---------- status ----------
  status(text: string): void {
    this.statusText = text;
    this.emit('status');
  }

  // ---------- rendering ----------
  requestRender(): void {
    this.renderer.invalidate();
    if (this.raf) return;
    this.raf = requestAnimationFrame(() => {
      this.raf = 0;
      this.renderNow();
    });
  }

  renderNow(): void {
    if (!this.bitmap) return;
    const s = this.store.get();
    const v = { ...this.view, split: s['display.split'] ? this.view.split : -1 };
    this.renderer.render(s, this.currentStampText(), v);
  }

  currentStampText(index = this.current): string {
    const s = this.store.get();
    const p = this.photos[index];
    return stampText({
      mode: s['stamp.mode'] as string,
      format: s['stamp.format'] as string,
      date: p?.stampDate ?? (s['stamp.date'] as string),
      time: s['stamp.time'] as string,
      custom: s['stamp.custom'] as string,
    });
  }

  setView(patch: Partial<View>): void {
    this.view = { ...this.view, ...patch };
    const z = this.view.zoom;
    const half = 0.5 / z;
    this.view.center = [
      Math.min(1 - half, Math.max(half, this.view.center[0])),
      Math.min(1 - half, Math.max(half, this.view.center[1])),
    ];
    this.emit('view');
    this.requestRender();
  }

  // ---------- photos ----------
  async loadSample(): Promise<void> {
    const bmp = await sampleBitmap();
    const photo: Photo = { id: `p${++seq}`, name: SAMPLE_NAME, blob: null, w: bmp.width, h: bmp.height, thumb: await thumbnail(bmp), stampDate: null };
    this.photos = [photo];
    this.emit('photos');
    await this.select(0, bmp);
  }

  async addFiles(files: Iterable<File>): Promise<number> {
    const onlySample = this.photos.length === 1 && this.photos[0].blob === null;
    const room = MAX_BATCH - (onlySample ? 0 : this.photos.length);
    const { ok, messages } = filterFiles(files, room);
    if (!ok.length) {
      if (messages.length) this.status(messages.join(' '));
      else if (room <= 0) this.status(`A batch holds up to ${MAX_BATCH} photos.`);
      return 0;
    }
    const added: Photo[] = [];
    let firstBitmap: ImageBitmap | null = null;
    const errors: string[] = [];
    const notes: string[] = [];
    this.setProgress({ label: 'Reading photos', done: 0, total: ok.length, cancel: null });
    for (const f of ok) {
      try {
        const { bitmap, downscaledFrom } = await decodePhoto(f, f.name);
        if (downscaledFrom) notes.push(`${f.name} is ${downscaledFrom.w} x ${downscaledFrom.h} px; it was scaled to ${bitmap.width} x ${bitmap.height} px to keep things fast.`);
        added.push({ id: `p${++seq}`, name: f.name || 'pasted-photo', blob: f, w: bitmap.width, h: bitmap.height, thumb: await thumbnail(bitmap), stampDate: null });
        if (!firstBitmap) firstBitmap = bitmap;
        else bitmap.close();
      } catch (e) {
        errors.push(e instanceof LoadError ? e.message : `Could not read ${f.name}.`);
      }
      this.setProgress({ label: 'Reading photos', done: added.length + errors.length, total: ok.length, cancel: null });
      await yieldFrame();
    }
    this.setProgress(null);
    if (added.length) {
      const start = onlySample ? 0 : this.photos.length;
      if (onlySample) this.photos[0].thumb.close();
      this.photos = onlySample ? added : [...this.photos, ...added];
      this.emit('photos');
      await this.select(start, firstBitmap!);
    }
    const msg = [...errors, ...notes, ...messages];
    this.status(msg.length ? msg.join(' ') : `${added.length} photo${added.length === 1 ? '' : 's'} loaded. ${this.photos.length} in the batch.`);
    return added.length;
  }

  private async decode(p: Photo): Promise<ImageBitmap> {
    if (!p.blob) return sampleBitmap();
    return (await decodePhoto(p.blob, p.name)).bitmap;
  }

  async select(index: number, preDecoded?: ImageBitmap): Promise<void> {
    if (index < 0 || index >= this.photos.length) return;
    const my = ++this.loadSeq;
    const p = this.photos[index];
    let bmp: ImageBitmap;
    try {
      bmp = preDecoded ?? (await this.decode(p));
    } catch (e) {
      this.status(e instanceof Error ? e.message : 'Could not open the photo.');
      return;
    }
    if (my !== this.loadSeq) {
      bmp.close();
      return;
    }
    this.bitmap?.close();
    this.bitmap = bmp;
    this.current = index;
    this.renderer.setPhoto(bmp, p.id);
    this.view = { ...this.view, zoom: 1, center: [0.5, 0.5] };
    this.emit('current');
    this.emit('view');
    this.requestRender();
    this.scheduleThumbs();
  }

  step(delta: number): void {
    if (this.photos.length < 2) return;
    const n = this.photos.length;
    void this.select((this.current + delta + n) % n);
  }

  async remove(index = this.current): Promise<void> {
    if (index < 0 || index >= this.photos.length) return;
    const p = this.photos[index];
    if (this.photos.length === 1) {
      p.thumb.close();
      this.photos = [];
      await this.loadSample();
      this.status('Removed. The sample is back.');
      return;
    }
    const { list, next } = removeAt(this.photos, index);
    p.thumb.close();
    this.photos = list;
    this.emit('photos');
    if (index === this.current) await this.select(next);
    else if (index < this.current) {
      this.current--;
      this.emit('current');
    }
    this.status(`Removed ${p.name}. ${this.photos.length} in the batch.`);
  }

  /** A copy of the current working photo (the caller closes it). */
  currentBitmap(): Promise<ImageBitmap> {
    return createImageBitmap(this.bitmap!);
  }

  get isSample(): boolean {
    return this.photos.length === 1 && this.photos[0].blob === null;
  }

  setPhotoStampDate(date: string | null): void {
    const p = this.photos[this.current];
    if (!p) return;
    p.stampDate = date;
    this.emit('current');
    this.requestRender();
  }

  // ---------- looks ----------
  applyLook(look: Look): void {
    this.store.set(look.values);
  }

  currentLook(): Look | undefined {
    return matchLook(this.store.get());
  }

  randomize(): void {
    this.store.set(randomLook());
  }

  resetPaths(paths: string[]): void {
    const d = defaults();
    const patch: Record<string, Value> = {};
    for (const p of paths) patch[p] = d[p];
    this.store.set(patch);
  }

  resetAll(): void {
    const d = defaults();
    const s = this.store.get();
    for (const f of FIELDS) if (f.pref) d[f.path] = s[f.path];
    this.store.replace(d);
  }

  randomStampDate(): void {
    const { date, time } = randomDate();
    this.store.set({ 'stamp.date': date, 'stamp.time': time });
  }

  private scheduleThumbs(): void {
    clearTimeout(this.thumbTimer);
    this.thumbTimer = window.setTimeout(() => void this.buildThumbs(), 350);
  }

  private async buildThumbs(): Promise<void> {
    const run = ++this.thumbRun;
    const r = this.renderer;
    if (!this.bitmap) return;
    await r.ensureBase(this.store.get());
    if (!r.base) return;
    for (const look of LOOKS) {
      if (run !== this.thumbRun) return;
      const s: Settings = { ...this.store.get(), ...look.values };
      const f = frameFor(this.bitmap.width, this.bitmap.height, s);
      const tw = 192;
      const th = Math.max(1, Math.round((tw * f.crop.h) / f.crop.w));
      // render larger and scale down smoothly, so noise and blocks average like the real image
      const img = await r.thumbnail(this.thumbPipe, s, tw * 4, th * 4);
      if (!img || run !== this.thumbRun) return;
      let c = this.thumbs.get(look.id);
      if (!c) {
        c = document.createElement('canvas');
        this.thumbs.set(look.id, c);
      }
      const big = await createImageBitmap(img, { resizeWidth: tw, resizeHeight: th, resizeQuality: 'high' });
      c.width = tw;
      c.height = th;
      c.getContext('2d')!.drawImage(big, 0, 0);
      big.close();
      this.emit('thumbs');
      await yieldFrame();
    }
    // free the thumbnail targets until next time
    this.thumbPipe.dispose();
  }

  // ---------- export ----------
  private setProgress(p: Progress | null): void {
    this.progress = p;
    this.emit('busy');
  }

  get busy(): boolean {
    return this.progress !== null;
  }

  private exportType(): { type: 'image/jpeg' | 'image/png'; ext: string; quality: number } {
    const s = this.store.get();
    return s['export.format'] === 'png'
      ? { type: 'image/png', ext: 'png', quality: 1 }
      : { type: 'image/jpeg', ext: 'jpg', quality: (s['export.quality'] as number) / 100 };
  }

  async exportCurrent(): Promise<boolean> {
    if (!this.bitmap || this.busy) return false;
    const p = this.photos[this.current];
    const { type, ext, quality } = this.exportType();
    this.setProgress({ label: 'Saving photo', done: 0, total: 1, cancel: null });
    try {
      const { blob, size } = await this.renderer.exportImage({
        bitmap: this.bitmap, settings: this.store.get(), stampText: this.currentStampText(), type, quality,
      });
      download(blob, exportFilename(p.name, ext));
      this.status(`Saved ${size.w} x ${size.h} ${ext.toUpperCase()}. No EXIF or location data is included.`);
      this.emit('saved');
      return true;
    } catch (e) {
      this.status(`Export failed: ${e instanceof Error ? e.message : String(e)}`);
      return false;
    } finally {
      this.setProgress(null);
      this.requestRender();
    }
  }

  async exportZip(): Promise<boolean> {
    if (!this.photos.length || this.busy) return false;
    const { type, ext, quality } = this.exportType();
    const s = this.store.get();
    const keep = s['export.keepNames'] as boolean;
    let cancelled = false;
    const total = this.photos.length;
    const entries: ZipEntry[] = [];
    const prog = (done: number) => this.setProgress({ label: 'Building ZIP', done, total, cancel: () => (cancelled = true) });
    prog(0);
    try {
      for (let i = 0; i < total; i++) {
        if (cancelled) break;
        const p = this.photos[i];
        const own = i !== this.current;
        const bmp = own ? await this.decode(p) : this.bitmap!;
        try {
          const { blob } = await this.renderer.exportImage({ bitmap: bmp, settings: s, stampText: this.currentStampText(i), type, quality });
          entries.push({ name: zipEntryName(i, p.name, keep, ext), data: new Uint8Array(await blob.arrayBuffer()) });
        } finally {
          if (own) bmp.close();
        }
        prog(i + 1);
        await yieldFrame();
      }
      if (cancelled) {
        this.status(`Cancelled. ${entries.length} of ${total} photos were done; nothing was saved.`);
        return false;
      }
      download(buildZip(entries), zipFilename());
      this.status(`Saved a ZIP with ${entries.length} photos. No EXIF or location data is included.`);
      this.emit('saved');
      return true;
    } catch (e) {
      this.status(`ZIP export failed: ${e instanceof Error ? e.message : String(e)}`);
      return false;
    } finally {
      this.setProgress(null);
      this.requestRender();
    }
  }

  get canCopy(): boolean {
    return clipboardSupported();
  }

  async copyCurrent(): Promise<void> {
    if (!this.bitmap) return;
    const bmp = this.bitmap;
    const job = this.renderer.exportImage({ bitmap: bmp, settings: this.store.get(), stampText: this.currentStampText(), type: 'image/png', quality: 1 });
    try {
      await copyPng(job.then((r) => r.blob));
      this.status('Copied the image to the clipboard as PNG.');
    } catch {
      this.status('This browser did not allow copying the image. Use Export instead.');
    }
  }

  // ---------- settings files ----------
  saveSettings(): void {
    download(new Blob([serialize(this.store.get())], { type: 'application/json' }), `digicam-look-${Date.now()}.json`);
    this.status('Saved the settings as a JSON file.');
  }

  async loadSettings(file: File): Promise<void> {
    try {
      const text = await file.text();
      const next = parseSettingsFile(text, this.store.get());
      this.store.replace(next);
      this.status(`Loaded settings from ${file.name}.`);
    } catch (e) {
      this.status(e instanceof SettingsFileError ? e.message : 'Could not read that settings file.');
    }
  }
}

export function yieldFrame(): Promise<void> {
  return new Promise((r) => setTimeout(r, 0));
}
