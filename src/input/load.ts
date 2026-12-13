// Loading photos: type checks, decoding with EXIF orientation applied, size limits.

import { orientationTransform, orientedSize, readOrientation, withOrientation } from './exif';

export const MAX_LONG = 6000;
export const MAX_FILE_BYTES = 80 * 1024 * 1024;
export const MAX_BATCH = 30;

const TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif'];
const EXT = /\.(jpe?g|png|webp|heic|heif)$/i;
const HEIC = /\.(heic|heif)$/i;

export class LoadError extends Error {}

export function isAcceptedFile(f: File): boolean {
  return TYPES.includes(f.type.toLowerCase()) || EXT.test(f.name);
}

export function isHeic(f: File): boolean {
  return /image\/hei[cf]/i.test(f.type) || HEIC.test(f.name);
}

let browserOrients: Promise<boolean> | null = null;

/**
 * Checks once whether createImageBitmap honours EXIF orientation here, by
 * decoding a tiny 2x1 JPEG tagged "rotate 90". If it does not, we rotate by hand.
 */
export function browserAppliesOrientation(): Promise<boolean> {
  browserOrients ??= (async () => {
    try {
      const c = document.createElement('canvas');
      c.width = 2;
      c.height = 1;
      c.getContext('2d')!.fillRect(0, 0, 2, 1);
      const blob = await new Promise<Blob | null>((r) => c.toBlob(r, 'image/jpeg', 0.9));
      if (!blob) return true;
      const tagged = withOrientation(new Uint8Array(await blob.arrayBuffer()), 6);
      const bmp = await createImageBitmap(new Blob([tagged as Uint8Array<ArrayBuffer>], { type: 'image/jpeg' }), { imageOrientation: 'from-image' });
      const ok = bmp.width === 1 && bmp.height === 2;
      bmp.close();
      return ok;
    } catch {
      return true;
    }
  })();
  return browserOrients;
}

export interface Decoded {
  bitmap: ImageBitmap;
  /** Set when the photo was larger than MAX_LONG and was scaled down. */
  downscaledFrom: { w: number; h: number } | null;
}

/** Decodes a photo upright and no larger than MAX_LONG on its long side. */
export async function decodePhoto(blob: Blob, name: string, maxLong = MAX_LONG): Promise<Decoded> {
  if (blob.size > MAX_FILE_BYTES) {
    throw new LoadError(`${name} is too large (${Math.round(blob.size / 1e6)} MB). Photos up to ${MAX_FILE_BYTES / 1024 / 1024} MB are supported.`);
  }
  let bmp: ImageBitmap;
  try {
    if (await browserAppliesOrientation()) {
      bmp = await createImageBitmap(blob, { imageOrientation: 'from-image', premultiplyAlpha: 'none' });
    } else {
      bmp = await orientByHand(blob);
    }
  } catch {
    const file = blob instanceof File ? blob : null;
    if ((file && isHeic(file)) || HEIC.test(name)) {
      throw new LoadError(`This browser cannot open HEIC/HEIF photos (${name}). Convert it to JPEG first, or open the tool in a browser that supports HEIC, such as Safari.`);
    }
    throw new LoadError(`Could not read ${name}. Supported formats: JPEG, PNG, WebP.`);
  }
  const long = Math.max(bmp.width, bmp.height);
  if (long <= maxLong) return { bitmap: bmp, downscaledFrom: null };
  const s = maxLong / long;
  const from = { w: bmp.width, h: bmp.height };
  const small = await createImageBitmap(bmp, {
    resizeWidth: Math.round(bmp.width * s),
    resizeHeight: Math.round(bmp.height * s),
    resizeQuality: 'high',
  });
  bmp.close();
  return { bitmap: small, downscaledFrom: from };
}

async function orientByHand(blob: Blob): Promise<ImageBitmap> {
  const head = new Uint8Array(await blob.slice(0, 256 * 1024).arrayBuffer());
  const o = readOrientation(head);
  const raw = await createImageBitmap(blob, { imageOrientation: 'none', premultiplyAlpha: 'none' });
  if (o === 1) return raw;
  const size = orientedSize(raw.width, raw.height, o);
  const c = document.createElement('canvas');
  c.width = size.w;
  c.height = size.h;
  const ctx = c.getContext('2d')!;
  ctx.setTransform(...orientationTransform(o, raw.width, raw.height));
  ctx.drawImage(raw, 0, 0);
  raw.close();
  return createImageBitmap(c);
}

export async function thumbnail(src: ImageBitmap | HTMLCanvasElement, long = 192): Promise<ImageBitmap> {
  const s = long / Math.max(src.width, src.height);
  return createImageBitmap(src, {
    resizeWidth: Math.max(1, Math.round(src.width * s)),
    resizeHeight: Math.max(1, Math.round(src.height * s)),
    resizeQuality: 'medium',
  });
}

/** Collects image files from a drop, a picker or a paste, with readable messages for the rest. */
export function filterFiles(files: Iterable<File>, room: number): { ok: File[]; messages: string[] } {
  const ok: File[] = [];
  const skipped: string[] = [];
  let over = 0;
  for (const f of files) {
    if (!isAcceptedFile(f)) {
      skipped.push(f.name || 'pasted item');
      continue;
    }
    if (ok.length >= room) {
      over++;
      continue;
    }
    ok.push(f);
  }
  const messages: string[] = [];
  if (skipped.length) messages.push(`Skipped ${skipped.length === 1 ? skipped[0] : `${skipped.length} files`}: only JPEG, PNG, WebP and HEIC are supported.`);
  if (over) messages.push(`A batch holds up to ${MAX_BATCH} photos, so ${over} ${over === 1 ? 'was' : 'were'} left out.`);
  return { ok, messages };
}
