// Pure size maths: aspect crop, sensor size, output size, preview size.

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Size {
  w: number;
  h: number;
}

/** Pixel area of each sensor size (classic 4:3 sensor grids). */
export const SENSOR_AREA: Record<string, number> = {
  '0.3': 640 * 480,
  '1': 1280 * 960,
  '2': 1600 * 1200,
  '3': 2048 * 1536,
  '5': 2560 * 1920,
};

/** Width/height ratio of an aspect option, oriented like the image (portrait photos get portrait crops). */
export function aspectRatio(aspect: string, imgW: number, imgH: number): number {
  const m = /^(\d+):(\d+)$/.exec(aspect);
  if (!m) return imgW / imgH;
  const a = +m[1] / +m[2];
  return imgH > imgW ? 1 / a : a;
}

/** The largest rectangle of the chosen aspect inside the image, placed by cropX/cropY (0..1). */
export function cropRect(imgW: number, imgH: number, aspect: string, cropX: number, cropY: number): Rect {
  const r = aspectRatio(aspect, imgW, imgH);
  let w = imgW;
  let h = imgH;
  if (imgW / imgH > r) w = Math.min(imgW, Math.round(imgH * r));
  else h = Math.min(imgH, Math.round(imgW / r));
  w = Math.max(1, w);
  h = Math.max(1, h);
  const cx = Math.min(1, Math.max(0, cropX));
  const cy = Math.min(1, Math.max(0, cropY));
  return { x: Math.round((imgW - w) * cx), y: Math.round((imgH - h) * cy), w, h };
}

/** Sensor grid for the crop: the megapixel area at the crop's aspect, never larger than the crop itself. */
export function sensorSize(crop: Size, mp: string): Size {
  const area = SENSOR_AREA[mp] ?? SENSOR_AREA['2'];
  const ar = crop.w / crop.h;
  let w = Math.round(Math.sqrt(area * ar));
  let h = Math.round(w / ar);
  if (w > crop.w || h > crop.h) {
    w = crop.w;
    h = crop.h;
  }
  return { w: Math.max(1, w), h: Math.max(1, h) };
}

export function fitLong(size: Size, long: number): Size {
  const s = long / Math.max(size.w, size.h);
  return { w: Math.max(1, Math.round(size.w * s)), h: Math.max(1, Math.round(size.h * s)) };
}

/** Exported image size. `crop` is in full-resolution pixels. */
export function outputSize(crop: Size, sensor: Size, mode: string, maxSide: number, gpuLimit = 16384): Size {
  let out: Size;
  if (mode === 'sensor') out = { w: sensor.w, h: sensor.h };
  else if (mode === 'max') out = Math.max(crop.w, crop.h) > maxSide ? fitLong(crop, maxSide) : { w: crop.w, h: crop.h };
  else out = { w: crop.w, h: crop.h };
  if (Math.max(out.w, out.h) > gpuLimit) out = fitLong(out, gpuLimit);
  return out;
}

export const PREVIEW_LONG = 1200;

/**
 * Long side for the live preview copy of a photo: about 1200 px, but big enough
 * that the crop still covers the sensor grid, so preview and export share the
 * exact same sensor-size processing (noise, JPEG blocks, halos).
 */
export function previewLong(img: Size, crop: Rect, sensor: Size): number {
  const long = Math.max(img.w, img.h);
  const need = Math.max(sensor.w / crop.w, sensor.h / crop.h);
  const scale = Math.min(1, Math.max(need, PREVIEW_LONG / long));
  return Math.ceil(long * scale);
}
