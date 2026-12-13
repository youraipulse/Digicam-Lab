// Owns the WebGL2 context: the live preview, look thumbnails and full-size export.

import { createContext, createTarget, deleteTarget, gpuLimit, imageTexture, readTarget } from '../gl/gl';
import type { Settings } from '../state/settings';
import { renderStamp, type StampLayout, type StampStyle } from '../stamp/render';
import { cropRect, outputSize, previewLong, sensorSize, type Rect, type Size } from './geometry';
import { drawOutput, Pipeline, Programs, type LookResult, type Source } from './pipeline';

export interface View {
  compare: boolean;
  /** < 0 = off, else the split position in output uv. */
  split: number;
  zoom: number;
  center: [number, number];
}

export interface Frame {
  crop: Rect;
  sensor: Size;
  output: Size;
}

export function frameFor(w: number, h: number, s: Settings, limit = 16384): Frame {
  const crop = cropRect(w, h, s['sensor.aspect'] as string, s['sensor.cropX'] as number, s['sensor.cropY'] as number);
  const sensor = sensorSize(crop, s['sensor.mp'] as string);
  const output = outputSize(crop, sensor, s['sensor.output'] as string, s['sensor.maxSide'] as number, limit);
  return { crop, sensor, output };
}

export function stampStyle(s: Settings): StampStyle {
  return {
    font: s['stamp.font'] as string,
    color: s['stamp.color'] as string,
    glow: s['stamp.glow'] as number,
    softness: s['stamp.softness'] as number,
    size: s['stamp.size'] as number,
    position: s['stamp.position'] as string,
  };
}

let sourceSeq = 0;

function stampTexture(gl: WebGL2RenderingContext, canvas: HTMLCanvasElement): WebGLTexture {
  const tex = gl.createTexture()!;
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  return tex;
}

export interface ExportJob {
  bitmap: ImageBitmap;
  settings: Settings;
  stampText: string;
  type: 'image/jpeg' | 'image/png';
  quality: number;
}

export class Renderer {
  readonly gl: WebGL2RenderingContext;
  readonly programs: Programs;
  readonly main: Pipeline;
  readonly limit: number;
  /** Full working photo (owned by the app). */
  private photo: ImageBitmap | null = null;
  private photoId = '';
  /** Reduced copy used for the live preview. */
  base: Source | null = null;
  private baseLong = 0;
  private baseBuilding: Promise<void> | null = null;
  private stamp: { key: string; tex: WebGLTexture; layout: StampLayout } | null = null;
  private stampCanvas = document.createElement('canvas');
  private jpegTimer = 0;
  private jpegPending = false;
  private idleWaiters: (() => void)[] = [];
  /** Called when an async step (base rebuild, JPEG) finished and the preview should redraw. */
  onAsync: () => void = () => {};
  /** Last drawn frame, for the UI (crop drag, OSD marker). */
  frame: Frame | null = null;
  stampLayout: StampLayout | null = null;
  jpegDelay = 90;
  private done = false;

  constructor(readonly canvas: HTMLCanvasElement) {
    this.gl = createContext(canvas);
    this.programs = new Programs(this.gl);
    this.main = new Pipeline(this.programs);
    this.limit = Math.min(16384, gpuLimit(this.gl));
  }

  get photoSize(): Size | null {
    return this.photo ? { w: this.photo.width, h: this.photo.height } : null;
  }

  /** Sets the working photo. The preview base is built on the next render. */
  setPhoto(bitmap: ImageBitmap, id: string): void {
    this.photo = bitmap;
    this.photoId = id;
    this.baseLong = 0;
  }

  private neededLong(s: Settings): number {
    const p = this.photo!;
    // build for at least 3 MP so the look thumbnails share the same base
    const mp = Number(s['sensor.mp']) >= 5 ? '5' : '3';
    const f = frameFor(p.width, p.height, { ...s, 'sensor.mp': mp });
    return previewLong({ w: p.width, h: p.height }, f.crop, f.sensor);
  }

  /** Makes sure the preview base exists and is big enough. Resolves when it is ready. */
  ensureBase(s: Settings): Promise<void> | null {
    if (!this.photo) return null;
    const need = this.neededLong(s);
    if (this.base && this.baseLong >= need && this.base.id.startsWith(this.photoId + ':')) return null;
    if (this.baseBuilding) return this.baseBuilding;
    const photo = this.photo;
    const id = this.photoId;
    const build: Promise<void> = (async () => {
      // yield first, so the finally below always runs after baseBuilding is assigned
      await Promise.resolve();
      try {
        const long = Math.max(photo.width, photo.height);
        const k = need / long;
        let src: ImageBitmap = photo;
        let owned = false;
        if (k < 0.999) {
          src = await createImageBitmap(photo, {
            resizeWidth: Math.max(1, Math.round(photo.width * k)),
            resizeHeight: Math.max(1, Math.round(photo.height * k)),
            resizeQuality: 'high',
          });
          owned = true;
        }
        if (this.photoId === id) {
          const tex = imageTexture(this.gl, src, src.width, src.height, true);
          if (this.base) this.gl.deleteTexture(this.base.tex);
          this.base = { id: `${id}:${++sourceSeq}`, tex, w: src.width, h: src.height };
          this.baseLong = Math.max(src.width, src.height);
        }
        if (owned) src.close();
      } catch (e) {
        // the photo was replaced (and its bitmap closed) mid-build; the next render builds for the new one
        if (this.photoId === id) console.warn('Preview build failed', e);
      } finally {
        this.baseBuilding = null;
      }
    })();
    this.baseBuilding = build;
    this.baseBuilding.then(() => this.onAsync());
    return this.baseBuilding;
  }

  /** Crop of the full photo mapped into the preview base's pixels. */
  private baseCrop(crop: Rect): Rect {
    const p = this.photo!;
    const b = this.base!;
    const sx = b.w / p.width;
    const sy = b.h / p.height;
    return { x: crop.x * sx, y: crop.y * sy, w: crop.w * sx, h: crop.h * sy };
  }

  private stampFor(s: Settings, text: string, out: Size, scale: number): StampLayout | null {
    const gl = this.gl;
    if (!s['stamp.enabled'] || !text) {
      return null;
    }
    const key = `${text}|${JSON.stringify(stampStyle(s))}|${out.w}x${out.h}|${scale.toFixed(3)}`;
    if (this.stamp?.key === key) return this.stamp.layout;
    const layout = renderStamp(text, stampStyle(s), out.w, out.h, scale, this.stampCanvas);
    if (this.stamp) gl.deleteTexture(this.stamp.tex);
    this.stamp = null;
    if (!layout) return null;
    this.stamp = { key, tex: stampTexture(gl, layout.canvas), layout };
    return layout;
  }

  /** Draws the live preview. Cheap when nothing upstream changed. */
  render(s: Settings, stampText: string, view: View): void {
    const gl = this.gl;
    if (!this.photo) return;
    this.ensureBase(s);
    // keep the last frame on screen until the new photo's base is ready
    if (!this.base || !this.base.id.startsWith(this.photoId + ':')) return;
    const p = this.photo;
    const frame = frameFor(p.width, p.height, s, this.limit);
    this.frame = frame;
    const look = this.main.runLook(this.base, this.baseCrop(frame.crop), frame.sensor, s);
    const q = s['jpeg.quality'] as number;
    const jpeg = this.main.jpegReady(look, q);
    if (!jpeg) this.scheduleJpeg(look, q);
    const scale = this.canvas.width / frame.output.w;
    const stamp = this.stampFor(s, stampText, frame.output, Math.min(1, scale * Math.max(1, view.zoom)));
    this.stampLayout = stamp;
    drawOutput(this.programs, null, this.canvas.width, this.canvas.height, {
      src: jpeg ?? look.target.tex,
      srcFlip: !!jpeg,
      srcSize: look.size,
      orig: this.base,
      crop: this.baseCrop(frame.crop),
      stamp: stamp && this.stamp ? { tex: this.stamp.tex, rect: stamp.rect, opacity: s['stamp.opacity'] as number } : null,
      compare: view.compare,
      split: view.split,
      zoom: view.zoom,
      center: view.center,
    });
    gl.flush();
    this.done = !!jpeg && !this.jpegPending;
    if (this.done) this.resolveIdle();
  }

  private scheduleJpeg(look: LookResult, q: number): void {
    clearTimeout(this.jpegTimer);
    this.jpegPending = true;
    this.done = false;
    this.jpegTimer = window.setTimeout(() => {
      this.main.runJpeg(look, q).then((current) => {
        this.jpegPending = false;
        if (current) this.onAsync();
      }, () => {
        this.jpegPending = false;
      });
    }, this.jpegDelay);
  }

  private resolveIdle(): void {
    const w = this.idleWaiters;
    this.idleWaiters = [];
    w.forEach((f) => f());
  }

  /** Marks the preview as out of date until the next finished draw. */
  invalidate(): void {
    this.done = false;
  }

  /** Resolves once the preview shows the finished (JPEG-crushed) image. Used by tests. */
  whenIdle(): Promise<void> {
    if (this.done) return Promise.resolve();
    return new Promise((r) => this.idleWaiters.push(r));
  }

  /** Renders a small preview of a look on the current photo (stamp left out). */
  async thumbnail(pipe: Pipeline, s: Settings, w: number, h: number): Promise<ImageData | null> {
    if (!this.photo || !this.base || !this.base.id.startsWith(this.photoId + ':')) return null;
    const p = this.photo;
    const frame = frameFor(p.width, p.height, s, this.limit);
    const crop = this.baseCrop(frame.crop);
    const base = this.base;
    const look = pipe.runLook(base, crop, frame.sensor, s);
    const q = s['jpeg.quality'] as number;
    await pipe.runJpeg(look, q);
    if (this.base !== base) return null;
    const tex = pipe.jpegReady(look, q);
    if (!tex) return null;
    const t = createTarget(this.gl, w, h, true);
    drawOutput(this.programs, t, w, h, {
      src: tex, srcFlip: true, srcSize: look.size, orig: base, crop, stamp: null, compare: false, split: -1, zoom: 1, center: [0.5, 0.5],
    });
    const px = readTarget(this.gl, t);
    deleteTarget(this.gl, t);
    return new ImageData(px, w, h);
  }

  /** Full-size export of one photo. Releases every GPU resource it made. */
  async exportImage(job: ExportJob): Promise<{ blob: Blob; size: Size }> {
    const gl = this.gl;
    const { bitmap, settings: s } = job;
    const frame = frameFor(bitmap.width, bitmap.height, s, this.limit);
    const src: Source = { id: `export:${++sourceSeq}`, tex: imageTexture(gl, bitmap, bitmap.width, bitmap.height, true), w: bitmap.width, h: bitmap.height };
    const pipe = new Pipeline(this.programs);
    let out: ReturnType<typeof createTarget> | null = null;
    let stampTex: WebGLTexture | null = null;
    try {
      const look = pipe.runLook(src, frame.crop, frame.sensor, s);
      const q = s['jpeg.quality'] as number;
      await pipe.runJpeg(look, q);
      const tex = pipe.jpegReady(look, q)!;
      const layout = s['stamp.enabled'] && job.stampText ? renderStamp(job.stampText, stampStyle(s), frame.output.w, frame.output.h, 1) : null;
      if (layout) stampTex = stampTexture(gl, layout.canvas);
      out = createTarget(gl, frame.output.w, frame.output.h, false);
      drawOutput(this.programs, out, out.w, out.h, {
        src: tex, srcFlip: true, srcSize: look.size, orig: src, crop: frame.crop,
        stamp: layout && stampTex ? { tex: stampTex, rect: layout.rect, opacity: s['stamp.opacity'] as number } : null,
        compare: false, split: -1, zoom: 1, center: [0.5, 0.5],
      });
      const px = readTarget(gl, out);
      deleteTarget(gl, out);
      out = null;
      const c = document.createElement('canvas');
      c.width = frame.output.w;
      c.height = frame.output.h;
      c.getContext('2d')!.putImageData(new ImageData(px, c.width, c.height), 0, 0);
      const blob = await new Promise<Blob>((resolve, reject) =>
        c.toBlob((b) => (b ? resolve(b) : reject(new Error('The browser could not encode the image.'))), job.type, job.quality),
      );
      c.width = c.height = 1;
      return { blob, size: frame.output };
    } finally {
      pipe.dispose();
      deleteTarget(gl, out);
      if (stampTex) gl.deleteTexture(stampTex);
      gl.deleteTexture(src.tex);
    }
  }
}
