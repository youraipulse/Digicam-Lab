// One schema drives defaults, the plain panel, the camera menu, validation and
// JSON load/save. Both control surfaces are built from this list, so they always
// expose exactly the same settings.

export type FieldKind = 'number' | 'color' | 'select' | 'toggle' | 'text';

export interface Option {
  value: string;
  label: string;
}

export type SectionId =
  | 'sensor'
  | 'color'
  | 'flash'
  | 'bloom'
  | 'lens'
  | 'noise'
  | 'sharpen'
  | 'jpeg'
  | 'stamp'
  | 'export'
  | 'display';

export interface Section {
  id: SectionId;
  title: string;
  /** Short title for the camera's on-screen menu tabs. */
  short: string;
}

export const SECTIONS: Section[] = [
  { id: 'sensor', title: 'Sensor', short: 'SENSOR' },
  { id: 'color', title: 'Colour', short: 'COLOUR' },
  { id: 'flash', title: 'Flash', short: 'FLASH' },
  { id: 'bloom', title: 'Bloom', short: 'BLOOM' },
  { id: 'lens', title: 'Lens', short: 'LENS' },
  { id: 'noise', title: 'Sensor noise', short: 'NOISE' },
  { id: 'sharpen', title: 'Sharpening', short: 'SHARP' },
  { id: 'jpeg', title: 'JPEG', short: 'JPEG' },
  { id: 'stamp', title: 'Date stamp', short: 'DATE' },
  { id: 'export', title: 'Export', short: 'EXPORT' },
  { id: 'display', title: 'Display', short: 'SETUP' },
];

export interface Field {
  path: string;
  label: string;
  kind: FieldKind;
  def: number | string | boolean;
  min?: number;
  max?: number;
  step?: number;
  options?: Option[];
  /** Display-only preference: never part of a look, a saved file or the exported image. */
  pref?: boolean;
  /** Set by the looks (presets) and by Randomize. */
  look?: boolean;
  /** Unit shown after the value. */
  unit?: string;
}

export const MEGAPIXELS: Option[] = [
  { value: '0.3', label: '0.3 MP' },
  { value: '1', label: '1 MP' },
  { value: '2', label: '2 MP' },
  { value: '3', label: '3 MP' },
  { value: '5', label: '5 MP' },
];

export const ASPECTS: Option[] = [
  { value: 'original', label: 'Original' },
  { value: '4:3', label: '4:3' },
  { value: '3:2', label: '3:2' },
  { value: '1:1', label: '1:1' },
  { value: '16:9', label: '16:9' },
];

export const STAMP_FORMATS: Option[] = [
  { value: 'YY MM DD', label: 'YY MM DD' },
  { value: 'MM DD YYYY', label: 'MM DD YYYY' },
  { value: 'DD.MM.YYYY', label: 'DD.MM.YYYY' },
  { value: "'YY MM DD", label: "'YY MM DD" },
];

export const STAMP_COLORS: Option[] = [
  { value: 'orange', label: 'Orange' },
  { value: 'red', label: 'Red' },
  { value: 'yellow', label: 'Yellow' },
  { value: 'white', label: 'White' },
  { value: 'green', label: 'Green' },
];

/** Shadow tint swatches the camera menu cycles through (the plain panel has a full colour picker). */
export const TINT_SWATCHES = ['#2a5a6a', '#3a4a7a', '#5a3a6a', '#6a4a2a', '#2a6a4a', '#4a4a4a', '#7a3a3a'];

const n = (path: string, label: string, def: number, min: number, max: number, step: number, look = true, unit?: string): Field => ({
  path, label, kind: 'number', def, min, max, step, look, unit,
});
const c = (path: string, label: string, def: string, look = true): Field => ({ path, label, kind: 'color', def, look });
const s = (path: string, label: string, def: string, options: Option[], look = true): Field => ({
  path, label, kind: 'select', def, options, look,
});
const t = (path: string, label: string, def: boolean, look = true): Field => ({ path, label, kind: 'toggle', def, look });

export const FIELDS: Field[] = [
  // Sensor
  s('sensor.mp', 'Resolution', '2', MEGAPIXELS),
  s('sensor.output', 'Output size', 'original', [
    { value: 'sensor', label: 'As sensor' },
    { value: 'original', label: 'Original size' },
    { value: 'max', label: 'Max long side' },
  ], false),
  n('sensor.maxSide', 'Max long side', 2048, 640, 6000, 16, false, 'px'),
  s('sensor.aspect', 'Aspect crop', 'original', ASPECTS, false),
  n('sensor.cropX', 'Crop position X', 0.5, 0, 1, 0.01, false),
  n('sensor.cropY', 'Crop position Y', 0.5, 0, 1, 0.01, false),

  // Colour
  n('color.contrast', 'Contrast', 0.35, 0, 1, 0.01),
  n('color.blacks', 'Black crush', 0.06, 0, 0.3, 0.005),
  n('color.highlights', 'Highlight clip', 0.12, 0, 0.5, 0.005),
  n('color.temperature', 'Temperature', -0.15, -1, 1, 0.01),
  n('color.tint', 'Tint', 0.05, -1, 1, 0.01),
  n('color.saturation', 'Saturation', 1.15, 0, 2, 0.01),
  c('color.shadowTint', 'Shadow tint colour', '#2a5a6a'),
  n('color.shadowTintAmount', 'Shadow tint', 0.25, 0, 1, 0.01),

  // Flash
  n('flash.strength', 'Strength', 0.45, 0, 1, 0.01),
  n('flash.size', 'Hotspot size', 0.45, 0.1, 1, 0.01),
  n('flash.falloff', 'Falloff', 0.55, 0, 1, 0.01),
  n('flash.corners', 'Corner darkening', 0.35, 0, 1, 0.01),
  t('flash.shadow', 'Harsh shadow', false),
  n('flash.shadowStrength', 'Shadow strength', 0.5, 0, 1, 0.01),

  // Bloom
  n('bloom.threshold', 'Threshold', 0.78, 0.3, 1, 0.01),
  n('bloom.size', 'Size', 0.4, 0, 1, 0.01),
  n('bloom.strength', 'Strength', 0.3, 0, 1, 0.01),

  // Lens
  n('lens.vignette', 'Vignette', 0.3, 0, 1, 0.01),
  n('lens.softCorners', 'Corner softness', 0.3, 0, 1, 0.01),
  n('lens.ca', 'Chromatic aberration', 0.3, 0, 1, 0.01),
  n('lens.fringe', 'Purple fringing', 0.35, 0, 1, 0.01),

  // Sensor noise
  n('noise.luma', 'Luminance noise', 0.25, 0, 1, 0.01),
  n('noise.chroma', 'Chroma noise', 0.3, 0, 1, 0.01),
  n('noise.hotPixels', 'Hot pixels', 0, 0, 1, 0.01),
  n('noise.seed', 'Seed', 2003, 0, 99999, 1, false),

  // Sharpening
  n('sharpen.amount', 'Amount', 0.6, 0, 2, 0.01),
  n('sharpen.radius', 'Radius (halos)', 1.2, 0.5, 3, 0.05, true, 'px'),

  // JPEG
  n('jpeg.quality', 'Quality', 40, 1, 100, 1, true),

  // Date stamp
  t('stamp.enabled', 'Date stamp', true, false),
  s('stamp.mode', 'Text', 'date', [
    { value: 'date', label: 'Date' },
    { value: 'datetime', label: 'Date and time' },
    { value: 'custom', label: 'Custom text' },
  ], false),
  { path: 'stamp.date', label: 'Date', kind: 'text', def: '', look: false },
  { path: 'stamp.time', label: 'Time', kind: 'text', def: '', look: false },
  { path: 'stamp.custom', label: 'Custom text', kind: 'text', def: 'DIGICAM', look: false },
  s('stamp.format', 'Format', "'YY MM DD", STAMP_FORMATS, false),
  s('stamp.font', 'Style', 'segment', [
    { value: 'segment', label: 'Seven-segment' },
    { value: 'pixel', label: 'Pixel' },
  ], false),
  s('stamp.color', 'Colour', 'orange', STAMP_COLORS, false),
  s('stamp.position', 'Position', 'br', [
    { value: 'tl', label: 'Top left' },
    { value: 'tr', label: 'Top right' },
    { value: 'bl', label: 'Bottom left' },
    { value: 'br', label: 'Bottom right' },
  ], false),
  n('stamp.size', 'Size', 0.045, 0.02, 0.1, 0.001, false),
  n('stamp.glow', 'Glow', 0.5, 0, 1, 0.01, false),
  n('stamp.opacity', 'Opacity', 0.9, 0.2, 1, 0.01, false),
  n('stamp.softness', 'Softness', 0.25, 0, 1, 0.01, false),

  // Export
  s('export.format', 'Format', 'jpeg', [
    { value: 'jpeg', label: 'JPEG' },
    { value: 'png', label: 'PNG' },
  ], false),
  n('export.quality', 'JPEG quality', 95, 60, 100, 1, false),
  t('export.keepNames', 'Keep original names in ZIP', false, false),

  // Display (preferences: never saved in a look, never in the exported image)
  { ...t('display.grid', 'LCD pixel grid', true, false), pref: true },
  { ...t('display.tint', 'LCD tint and glare', true, false), pref: true },
  { ...t('display.thirds', 'Rule-of-thirds grid', false, false), pref: true },
  { ...s('display.osd', 'On-screen info', 'full', [
    { value: 'full', label: 'Full' },
    { value: 'minimal', label: 'Minimal' },
    { value: 'none', label: 'None' },
  ], false), pref: true },
  { ...t('display.split', 'Before/after split', false, false), pref: true },
  { ...t('display.sound', 'Sound', false, false), pref: true },
];

export const FIELD_BY_PATH: Record<string, Field> = Object.fromEntries(FIELDS.map((f) => [f.path, f]));

export function sectionOf(path: string): SectionId {
  return path.split('.')[0] as SectionId;
}

export function fieldsIn(section: SectionId): Field[] {
  return FIELDS.filter((f) => sectionOf(f.path) === section);
}

/** Paths a look (preset) controls. */
export const LOOK_PATHS = FIELDS.filter((f) => f.look).map((f) => f.path);
