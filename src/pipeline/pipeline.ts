// The stage graph. Each stage owns its render target and a key made of the
// settings it reads plus the version of the stage before it. A stage only
// redraws when its key changes, so moving a late-stage slider (noise, say)
// never recomputes the early stages (sensor, colour, flash...).

import { bindTex, createProgram, createTarget, deleteTarget, draw, imageTexture, readTarget, type Program, type Target } from '../gl/gl';
import * as SH from '../shaders/look';
import type { Settings } from '../state/settings';
import { jpegRoundTrip } from '../jpeg/roundtrip';
import type { Rect, Size } from './geometry';

export type StageName = 'sensor' | 'color' | 'flash' | 'bloom' | 'lens' | 'sharpen' | 'noise' | 'jpeg';
export const STAGES: StageName[] = ['sensor', 'color', 'flash', 'bloom', 'lens', 'sharpen', 'noise', 'jpeg'];

export interface Source {
  /** Changes whenever the pixels change. */
  id: string;
  tex: WebGLTexture;
  w: number;
  h: number;
}

/** Shared GL programs for every pipeline on one context. */
export class Programs {
  readonly sensor: Program;
  readonly color: Program;
  readonly flash: Program;
  readonly bright: Program;
  readonly blur: Program;
  readonly bloomAdd: Program;
  readonly lens: Program;
  readonly sharpen: Program;
  readonly noise: Program;
  readonly output: Program;
  readonly vao: WebGLVertexArrayObject;
  constructor(readonly gl: WebGL2RenderingContext) {
    this.sensor = createProgram(gl, SH.SENSOR, 'sensor');
    this.color = createProgram(gl, SH.COLOR, 'color');
    this.flash = createProgram(gl, SH.FLASH, 'flash');
    this.bright = createProgram(gl, SH.BRIGHT, 'bright');
    this.blur = createProgram(gl, SH.BLUR, 'blur');
    this.bloomAdd = createProgram(gl, SH.BLOOM_ADD, 'bloom');
    this.lens = createProgram(gl, SH.LENS, 'lens');
    this.sharpen = createProgram(gl, SH.SHARPEN, 'sharpen');
    this.noise = createProgram(gl, SH.NOISE, 'noise');
    this.output = createProgram(gl, SH.OUTPUT, 'output');
    this.vao = gl.createVertexArray()!;
  }
}

function hexRgb(hex: string): [number, number, number] {
  const v = parseInt(hex.slice(1), 16);
  return [((v >> 16) & 255) / 255, ((v >> 8) & 255) / 255, (v & 255) / 255];
}

const pick = (s: Settings, prefix: string) =>
  Object.keys(s)
    .filter((k) => k.startsWith(prefix))
    .sort()
    .map((k) => `${k}=${s[k]}`)
    .join('|');

interface Node {
  key: string;
  version: number;
  target: Target | null;
}

export interface LookResult {
  /** Final sensor-size image before the JPEG step. */
  target: Target;
  /** Identifies this exact image; the JPEG step is keyed by it. */
  key: string;
  size: Size;
}

export class Pipeline {
  readonly gl: WebGL2RenderingContext;
  /** How many times each stage has been computed (used by tests). */
  readonly counts: Record<StageName, number> = { sensor: 0, color: 0, flash: 0, bloom: 0, lens: 0, sharpen: 0, noise: 0, jpeg: 0 };
  private nodes = new Map<StageName, Node>();
  private bloomA: Target | null = null;
  private bloomB: Target | null = null;
  private jpeg: { key: string; tex: WebGLTexture; size: Size } | null = null;
  private jpegJob: { key: string; promise: Promise<boolean> } | null = null;

  constructor(readonly p: Programs) {
    this.gl = p.gl;
  }

  private node(name: StageName): Node {
    let n = this.nodes.get(name);
    if (!n) {
      n = { key: '', version: 0, target: null };
      this.nodes.set(name, n);
    }
    return n;
  }

  private ensure(n: Node, size: Size): Target {
    if (!n.target || n.target.w !== size.w || n.target.h !== size.h) {
      deleteTarget(this.gl, n.target);
      n.target = createTarget(this.gl, size.w, size.h, true);
    }
    return n.target;
  }

  /**
   * Runs one stage: `key` holds the settings it reads, `upstream` the stage feeding it.
   * Returns the stage's target (redrawn only when the key changed).
   */
  private stage(name: StageName, key: string, upstream: Node | null, size: Size, render: (t: Target, input: Target | null) => void): Node {
    const n = this.node(name);
    const full = `${key}#${upstream ? `${upstream.version}` : ''}@${size.w}x${size.h}`;
    if (n.key !== full || !n.target) {
      const t = this.ensure(n, size);
      render(t, upstream?.target ?? null);
      n.key = full;
      n.version++;
      this.counts[name]++;
    }
    return n;
  }

  private use(prog: Program): Program {
    this.gl.useProgram(prog.prog);
    this.gl.bindVertexArray(this.p.vao);
    return prog;
  }

  /** Runs the GPU stages (sensor .. noise). */
  runLook(src: Source, crop: Rect, sensor: Size, s: Settings): LookResult {
    const gl = this.gl;
    const P = this.p;
    const texel = [1 / sensor.w, 1 / sensor.h] as const;
    const aspect = [sensor.w / sensor.h, 1] as const;

    const nSensor = this.stage('sensor', `${src.id}|${crop.x},${crop.y},${crop.w},${crop.h}`, null, sensor, (t) => {
      const pr = this.use(P.sensor);
      bindTex(gl, 0, src.tex, pr.uni.uSrc);
      // crop and image textures are both top-down
      gl.uniform4f(pr.uni.uCrop, crop.x / src.w, crop.y / src.h, crop.w / src.w, crop.h / src.h);
      draw(gl, t, t.w, t.h);
    });

    const nColor = this.stage('color', pick(s, 'color.'), nSensor, sensor, (t, input) => {
      const pr = this.use(P.color);
      bindTex(gl, 0, input!.tex, pr.uni.uSrc);
      gl.uniform1f(pr.uni.uContrast, s['color.contrast'] as number);
      gl.uniform1f(pr.uni.uBlacks, s['color.blacks'] as number);
      gl.uniform1f(pr.uni.uHighlights, s['color.highlights'] as number);
      gl.uniform1f(pr.uni.uTemp, s['color.temperature'] as number);
      gl.uniform1f(pr.uni.uTint, s['color.tint'] as number);
      gl.uniform1f(pr.uni.uSat, s['color.saturation'] as number);
      gl.uniform1f(pr.uni.uShadowAmt, s['color.shadowTintAmount'] as number);
      gl.uniform3f(pr.uni.uShadowTint, ...hexRgb(s['color.shadowTint'] as string));
      draw(gl, t, t.w, t.h);
    });

    const nFlash = this.stage('flash', pick(s, 'flash.'), nColor, sensor, (t, input) => {
      const pr = this.use(P.flash);
      bindTex(gl, 0, input!.tex, pr.uni.uSrc);
      gl.uniform2f(pr.uni.uAspect, ...aspect);
      gl.uniform2f(pr.uni.uTexel, ...texel);
      gl.uniform1f(pr.uni.uStrength, s['flash.strength'] as number);
      gl.uniform1f(pr.uni.uSize, s['flash.size'] as number);
      gl.uniform1f(pr.uni.uFalloff, s['flash.falloff'] as number);
      gl.uniform1f(pr.uni.uCorners, s['flash.corners'] as number);
      gl.uniform1f(pr.uni.uShadow, s['flash.shadow'] ? (s['flash.shadowStrength'] as number) : 0);
      // shadow falls down and to the right of the subject, a few percent of the frame
      gl.uniform2f(pr.uni.uShadowOffset, 0.018, -0.024);
      draw(gl, t, t.w, t.h);
    });

    const nBloom = this.stage('bloom', pick(s, 'bloom.'), nFlash, sensor, (t, input) => {
      const strength = s['bloom.strength'] as number;
      const half = { w: Math.max(1, Math.round(sensor.w / 2)), h: Math.max(1, Math.round(sensor.h / 2)) };
      if (strength > 0) {
        if (!this.bloomA || this.bloomA.w !== half.w || this.bloomA.h !== half.h) {
          deleteTarget(gl, this.bloomA);
          deleteTarget(gl, this.bloomB);
          this.bloomA = createTarget(gl, half.w, half.h, true);
          this.bloomB = createTarget(gl, half.w, half.h, true);
        }
        let pr = this.use(P.bright);
        bindTex(gl, 0, input!.tex, pr.uni.uSrc);
        gl.uniform1f(pr.uni.uThreshold, s['bloom.threshold'] as number);
        draw(gl, this.bloomA, half.w, half.h);
        // radius scales with the sensor so the glow covers the same share of the frame
        const radius = (0.4 + (s['bloom.size'] as number) * 3.6) * Math.max(sensor.w, sensor.h) / 1600;
        pr = this.use(P.blur);
        for (let pass = 0; pass < 2; pass++) {
          const r = radius * (pass ? 1.8 : 1);
          bindTex(gl, 0, this.bloomA!.tex, pr.uni.uSrc);
          gl.uniform2f(pr.uni.uDir, r / half.w, 0);
          draw(gl, this.bloomB, half.w, half.h);
          bindTex(gl, 0, this.bloomB!.tex, pr.uni.uSrc);
          gl.uniform2f(pr.uni.uDir, 0, r / half.h);
          draw(gl, this.bloomA, half.w, half.h);
        }
      }
      const pr = this.use(P.bloomAdd);
      bindTex(gl, 0, input!.tex, pr.uni.uSrc);
      bindTex(gl, 1, (this.bloomA ?? input!).tex, pr.uni.uGlow);
      gl.uniform1f(pr.uni.uStrength, this.bloomA && strength > 0 ? strength : 0);
      draw(gl, t, t.w, t.h);
    });

    const nLens = this.stage('lens', pick(s, 'lens.'), nBloom, sensor, (t, input) => {
      const pr = this.use(P.lens);
      bindTex(gl, 0, input!.tex, pr.uni.uSrc);
      gl.uniform2f(pr.uni.uTexel, ...texel);
      gl.uniform2f(pr.uni.uAspect, ...aspect);
      gl.uniform1f(pr.uni.uVignette, s['lens.vignette'] as number);
      gl.uniform1f(pr.uni.uSoft, s['lens.softCorners'] as number);
      gl.uniform1f(pr.uni.uCA, s['lens.ca'] as number);
      gl.uniform1f(pr.uni.uFringe, s['lens.fringe'] as number);
      draw(gl, t, t.w, t.h);
    });

    const nSharpen = this.stage('sharpen', pick(s, 'sharpen.'), nLens, sensor, (t, input) => {
      const pr = this.use(P.sharpen);
      bindTex(gl, 0, input!.tex, pr.uni.uSrc);
      gl.uniform2f(pr.uni.uTexel, ...texel);
      gl.uniform1f(pr.uni.uAmount, s['sharpen.amount'] as number);
      gl.uniform1f(pr.uni.uRadius, s['sharpen.radius'] as number);
      draw(gl, t, t.w, t.h);
    });

    const nNoise = this.stage('noise', pick(s, 'noise.'), nSharpen, sensor, (t, input) => {
      const pr = this.use(P.noise);
      bindTex(gl, 0, input!.tex, pr.uni.uSrc);
      gl.uniform2f(pr.uni.uSize, sensor.w, sensor.h);
      gl.uniform1f(pr.uni.uLuma, s['noise.luma'] as number);
      gl.uniform1f(pr.uni.uChroma, s['noise.chroma'] as number);
      gl.uniform1f(pr.uni.uHot, s['noise.hotPixels'] as number);
      gl.uniform1f(pr.uni.uSeed, s['noise.seed'] as number);
      draw(gl, t, t.w, t.h);
    });

    return { target: nNoise.target!, key: nNoise.key + '#' + nNoise.version, size: sensor };
  }

  /** The JPEG-crushed texture for this look result, if it is ready. */
  jpegReady(look: LookResult, quality: number): WebGLTexture | null {
    const key = `${look.key}|q${quality}`;
    return this.jpeg && this.jpeg.key === key ? this.jpeg.tex : null;
  }

  /**
   * Reads the look result back, JPEG round-trips it and uploads it.
   * Resolves true when this result is now current (false if superseded).
   */
  runJpeg(look: LookResult, quality: number): Promise<boolean> {
    const key = `${look.key}|q${quality}`;
    if (this.jpeg?.key === key) return Promise.resolve(true);
    if (this.jpegJob?.key === key) return this.jpegJob.promise;
    const { w, h } = look.size;
    const pixels = readTarget(this.gl, look.target);
    const promise = jpegRoundTrip(pixels, w, h, quality).then((bmp) => {
      if (this.jpegJob?.key !== key) {
        bmp.close();
        return false;
      }
      const gl = this.gl;
      const tex = imageTexture(gl, bmp, w, h, false);
      bmp.close();
      if (this.jpeg) gl.deleteTexture(this.jpeg.tex);
      this.jpeg = { key, tex, size: { w, h } };
      this.jpegJob = null;
      this.counts.jpeg++;
      return true;
    });
    this.jpegJob = { key, promise };
    return promise;
  }

  /** Releases every texture and target (batch export calls this after each image). */
  dispose(): void {
    const gl = this.gl;
    for (const n of this.nodes.values()) deleteTarget(gl, n.target);
    this.nodes.clear();
    deleteTarget(gl, this.bloomA);
    deleteTarget(gl, this.bloomB);
    this.bloomA = this.bloomB = null;
    if (this.jpeg) gl.deleteTexture(this.jpeg.tex);
    this.jpeg = null;
    this.jpegJob = null;
  }
}

export interface OutputOptions {
  src: WebGLTexture;
  srcSize: Size;
  /** True for the JPEG texture (decoded image, top row first); false for render targets. */
  srcFlip: boolean;
  orig: Source;
  /** Crop in the original's pixels (top-down). */
  crop: Rect;
  stamp: { tex: WebGLTexture; rect: [number, number, number, number]; opacity: number } | null;
  compare: boolean;
  split: number;
  zoom: number;
  center: [number, number];
}

/** Draws the final image (upscale + date stamp) to a target or the screen. */
export function drawOutput(p: Programs, target: Target | null, w: number, h: number, o: OutputOptions): void {
  const gl = p.gl;
  gl.useProgram(p.output.prog);
  gl.bindVertexArray(p.vao);
  const u = p.output.uni;
  bindTex(gl, 0, o.src, u.uSrc);
  gl.uniform2f(u.uSrcSize, o.srcSize.w, o.srcSize.h);
  bindTex(gl, 1, o.orig.tex, u.uOrig);
  gl.uniform4f(u.uOrigCrop, o.crop.x / o.orig.w, o.crop.y / o.orig.h, o.crop.w / o.orig.w, o.crop.h / o.orig.h);
  gl.uniform1f(u.uSrcFlip, o.srcFlip ? 1 : 0);
  bindTex(gl, 2, o.stamp ? o.stamp.tex : o.src, u.uStamp);
  gl.uniform4f(u.uStampRect, ...(o.stamp ? o.stamp.rect : ([0, 0, 0, 0] as [number, number, number, number])));
  gl.uniform1f(u.uStampOn, o.stamp ? 1 : 0);
  gl.uniform1f(u.uStampOpacity, o.stamp ? o.stamp.opacity : 0);
  gl.uniform1f(u.uCompare, o.compare ? 1 : 0);
  gl.uniform1f(u.uSplit, o.split);
  gl.uniform3f(u.uView, o.zoom, o.center[0], 1 - o.center[1]);
  draw(gl, target, w, h);
}
