// Renders the date stamp with Canvas 2D: seven-segment or pixel digits with a
// faint glow. The result is composited on the GPU after the upscale.

export const STAMP_RGB: Record<string, string> = {
  orange: '#ff8a2a',
  red: '#ff4630',
  yellow: '#ffd84a',
  white: '#f6f4ee',
  green: '#6cff72',
};

export const STAMP_FONTS: Record<string, string> = {
  segment: '"DSEG7 Classic"',
  pixel: '"VT323"',
};

export interface StampStyle {
  font: string; // segment | pixel
  color: string;
  glow: number;
  softness: number;
  size: number; // fraction of the short side
  position: string; // tl tr bl br
}

export interface StampLayout {
  canvas: HTMLCanvasElement;
  /** Placement in output uv, v pointing up: x, y, w, h. */
  rect: [number, number, number, number];
  /** Placement in output pixels, top-down (for the OSD marker and tests). */
  px: { x: number; y: number; w: number; h: number };
}

export async function loadStampFonts(): Promise<void> {
  if (!document.fonts) return;
  await Promise.all([
    document.fonts.load(`700 40px ${STAMP_FONTS.segment}`, '0123456789'),
    document.fonts.load(`400 40px ${STAMP_FONTS.pixel}`, '0123456789'),
  ]).catch(() => undefined);
}

function fontCss(style: StampStyle, px: number): string {
  return style.font === 'pixel' ? `400 ${px * 1.35}px ${STAMP_FONTS.pixel}, monospace` : `700 ${px}px ${STAMP_FONTS.segment}, monospace`;
}

/**
 * The segment font has no apostrophe and only a narrow space, so text is laid
 * out in runs: apostrophes become a short tick and spaces a fixed gap.
 */
function layout(ctx: CanvasRenderingContext2D, text: string, segment: boolean, px: number, draw: ((run: string, x: number) => void) | null, tick: ((x: number) => void) | null): number {
  if (!segment) {
    draw?.(text, 0);
    return ctx.measureText(text).width;
  }
  let x = 0;
  for (const run of text.split(/('| )/)) {
    if (run === '') continue;
    if (run === "'") {
      tick?.(x);
      x += px * 0.42;
    } else if (run === ' ') {
      x += px * 0.5;
    } else {
      draw?.(run, x);
      x += ctx.measureText(run).width;
    }
  }
  return x;
}

function measure(ctx: CanvasRenderingContext2D, text: string, segment: boolean, px: number): number {
  return layout(ctx, text, segment, px, null, null);
}

function drawText(ctx: CanvasRenderingContext2D, text: string, x0: number, y: number, segment: boolean, px: number): void {
  layout(ctx, text, segment, px, (run, x) => ctx.fillText(run, x0 + x, y), (x) => {
    // a slanted tick, the height of the upper segment
    const tx = x0 + x + px * 0.12;
    const top = y - px * 1.0;
    ctx.beginPath();
    ctx.moveTo(tx + px * 0.16, top);
    ctx.lineTo(tx + px * 0.27, top);
    ctx.lineTo(tx + px * 0.13, top + px * 0.38);
    ctx.lineTo(tx + px * 0.04, top + px * 0.38);
    ctx.closePath();
    ctx.fill();
  });
}

/**
 * @param outW output width in pixels
 * @param outH output height in pixels
 * @param scale canvas pixels per output pixel (1 for export, less for the preview)
 */
export function renderStamp(text: string, style: StampStyle, outW: number, outH: number, scale: number, reuse?: HTMLCanvasElement): StampLayout | null {
  if (!text) return null;
  const short = Math.min(outW, outH);
  const px = Math.max(6, style.size * short); // digit height in output pixels
  const segment = style.font !== 'pixel';
  // softness renders the stamp smaller and lets the GPU stretch it back up
  const res = Math.max(0.05, scale * (1 - 0.7 * style.softness));
  const canvas = reuse ?? document.createElement('canvas');
  const ctx = canvas.getContext('2d')!;
  ctx.font = fontCss(style, px * res);
  const textW = measure(ctx, text, segment, px * res) / res;
  const pad = px * 0.6;
  const w = Math.ceil(textW + pad * 2);
  const h = Math.ceil(px * 1.2 + pad * 2);
  canvas.width = Math.max(1, Math.ceil(w * res));
  canvas.height = Math.max(1, Math.ceil(h * res));
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.font = fontCss(style, px * res);
  ctx.textBaseline = 'alphabetic';
  const color = STAMP_RGB[style.color] ?? STAMP_RGB.orange;
  ctx.fillStyle = color;
  const baseX = pad * res;
  const baseY = (pad + px * (segment ? 1.0 : 0.98)) * res;
  if (style.glow > 0) {
    ctx.save();
    ctx.shadowColor = color;
    ctx.globalAlpha = 0.55 * style.glow;
    ctx.shadowBlur = px * res * 0.5 * style.glow;
    drawText(ctx, text, baseX, baseY, segment, px * res);
    ctx.shadowBlur = px * res * 0.18 * style.glow;
    drawText(ctx, text, baseX, baseY, segment, px * res);
    ctx.restore();
  }
  drawText(ctx, text, baseX, baseY, segment, px * res);

  const margin = short * 0.04;
  const left = style.position === 'tl' || style.position === 'bl';
  const top = style.position === 'tl' || style.position === 'tr';
  // the pad is transparent glow room, so it may hang over the margin
  const x = left ? margin - pad * 0.5 : outW - margin - w + pad * 0.5;
  const y = top ? margin - pad * 0.5 : outH - margin - h + pad * 0.5;
  return {
    canvas,
    rect: [x / outW, 1 - (y + h) / outH, w / outW, h / outH],
    px: { x, y, w, h },
  };
}
