// The looks. Each one sets every look control (see LOOK_PATHS). Names are generic
// on purpose: no cameras, phones, film stocks or operating systems.

import { LOOK_PATHS } from '../state/schema';
import type { Settings, Value } from '../state/settings';

export type IconId = 'auto' | 'night' | 'sun' | 'phone' | 'tube' | 'beach' | 'party' | 'print';

export interface Look {
  id: string;
  name: string;
  /** Short label for the camera OSD. */
  short: string;
  icon: IconId;
  values: Record<string, Value>;
}

const base = (o: Record<string, Value>): Record<string, Value> => ({
  'sensor.mp': '2',
  'color.contrast': 0.35,
  'color.blacks': 0.06,
  'color.highlights': 0.12,
  'color.temperature': -0.15,
  'color.tint': 0.05,
  'color.saturation': 1.15,
  'color.shadowTint': '#2a5a6a',
  'color.shadowTintAmount': 0.25,
  'flash.strength': 0.45,
  'flash.size': 0.45,
  'flash.falloff': 0.55,
  'flash.corners': 0.35,
  'flash.shadow': false,
  'flash.shadowStrength': 0.5,
  'bloom.threshold': 0.78,
  'bloom.size': 0.4,
  'bloom.strength': 0.3,
  'lens.vignette': 0.3,
  'lens.softCorners': 0.3,
  'lens.ca': 0.3,
  'lens.fringe': 0.35,
  'noise.luma': 0.25,
  'noise.chroma': 0.3,
  'noise.hotPixels': 0,
  'sharpen.amount': 0.6,
  'sharpen.radius': 1.2,
  'jpeg.quality': 40,
  ...o,
});

export const LOOKS: Look[] = [
  { id: 'point-and-shoot', name: 'Point-and-Shoot', short: 'AUTO', icon: 'auto', values: base({}) },
  {
    id: 'night-flash', name: 'Night Flash', short: 'NIGHT', icon: 'night',
    values: base({
      'sensor.mp': '2', 'color.contrast': 0.6, 'color.blacks': 0.16, 'color.highlights': 0.18, 'color.temperature': -0.3,
      'color.tint': 0, 'color.saturation': 1.05, 'color.shadowTint': '#3a4a7a', 'color.shadowTintAmount': 0.45,
      'flash.strength': 0.9, 'flash.size': 0.32, 'flash.falloff': 0.85, 'flash.corners': 0.85, 'flash.shadow': true, 'flash.shadowStrength': 0.7,
      'bloom.threshold': 0.7, 'bloom.size': 0.45, 'bloom.strength': 0.35,
      'lens.vignette': 0.55, 'lens.softCorners': 0.35, 'lens.ca': 0.35, 'lens.fringe': 0.5,
      'noise.luma': 0.6, 'noise.chroma': 0.7, 'noise.hotPixels': 0.35,
      'sharpen.amount': 0.7, 'sharpen.radius': 1.3, 'jpeg.quality': 35,
    }),
  },
  {
    id: 'sunny-overexposed', name: 'Sunny Overexposed', short: 'SUN', icon: 'sun',
    values: base({
      'sensor.mp': '3', 'color.contrast': 0.4, 'color.blacks': 0.02, 'color.highlights': 0.32, 'color.temperature': 0.45,
      'color.tint': 0.1, 'color.saturation': 1.2, 'color.shadowTint': '#6a4a2a', 'color.shadowTintAmount': 0.2,
      'flash.strength': 0.1, 'flash.size': 0.6, 'flash.falloff': 0.3, 'flash.corners': 0.1,
      'bloom.threshold': 0.65, 'bloom.size': 0.6, 'bloom.strength': 0.55,
      'lens.vignette': 0.15, 'lens.softCorners': 0.25, 'lens.ca': 0.45, 'lens.fringe': 0.7,
      'noise.luma': 0.12, 'noise.chroma': 0.12,
      'sharpen.amount': 0.8, 'sharpen.radius': 1.4, 'jpeg.quality': 45,
    }),
  },
  {
    id: 'cheap-phone-cam', name: 'Cheap Phone Cam', short: 'PHONE', icon: 'phone',
    values: base({
      'sensor.mp': '0.3', 'color.contrast': 0.25, 'color.blacks': 0.08, 'color.highlights': 0.2, 'color.temperature': -0.05,
      'color.tint': 0.25, 'color.saturation': 0.85, 'color.shadowTint': '#2a6a4a', 'color.shadowTintAmount': 0.35,
      'flash.strength': 0, 'flash.size': 0.5, 'flash.falloff': 0.5, 'flash.corners': 0.3,
      'bloom.threshold': 0.75, 'bloom.size': 0.7, 'bloom.strength': 0.3,
      'lens.vignette': 0.45, 'lens.softCorners': 0.8, 'lens.ca': 0.5, 'lens.fringe': 0.2,
      'noise.luma': 0.4, 'noise.chroma': 0.55, 'noise.hotPixels': 0.1,
      'sharpen.amount': 0.15, 'sharpen.radius': 1, 'jpeg.quality': 12,
    }),
  },
  {
    id: 'cold-fluorescent', name: 'Cold Fluorescent', short: 'TUBE', icon: 'tube',
    values: base({
      'sensor.mp': '2', 'color.contrast': 0.15, 'color.blacks': 0.04, 'color.highlights': 0.1, 'color.temperature': -0.55,
      'color.tint': -0.45, 'color.saturation': 0.8, 'color.shadowTint': '#2a5a6a', 'color.shadowTintAmount': 0.4,
      'flash.strength': 0.15, 'flash.size': 0.7, 'flash.falloff': 0.2, 'flash.corners': 0.15,
      'bloom.threshold': 0.85, 'bloom.size': 0.3, 'bloom.strength': 0.15,
      'lens.vignette': 0.2, 'lens.softCorners': 0.2, 'lens.ca': 0.2, 'lens.fringe': 0.2,
      'noise.luma': 0.35, 'noise.chroma': 0.35,
      'sharpen.amount': 0.55, 'sharpen.radius': 1.1, 'jpeg.quality': 38,
    }),
  },
  {
    id: 'beach-day', name: 'Beach Day', short: 'BEACH', icon: 'beach',
    values: base({
      'sensor.mp': '3', 'color.contrast': 0.3, 'color.blacks': 0.0, 'color.highlights': 0.22, 'color.temperature': 0.15,
      'color.tint': 0, 'color.saturation': 1.55, 'color.shadowTint': '#3a4a7a', 'color.shadowTintAmount': 0.15,
      'flash.strength': 0, 'flash.size': 0.6, 'flash.falloff': 0.4, 'flash.corners': 0.1,
      'bloom.threshold': 0.6, 'bloom.size': 0.85, 'bloom.strength': 0.45,
      'lens.vignette': 0.1, 'lens.softCorners': 0.3, 'lens.ca': 0.35, 'lens.fringe': 0.45,
      'noise.luma': 0.1, 'noise.chroma': 0.1,
      'sharpen.amount': 0.7, 'sharpen.radius': 1.2, 'jpeg.quality': 50,
    }),
  },
  {
    id: 'party-flash', name: 'Party Flash', short: 'PARTY', icon: 'party',
    values: base({
      'sensor.mp': '2', 'color.contrast': 0.5, 'color.blacks': 0.12, 'color.highlights': 0.2, 'color.temperature': 0.6,
      'color.tint': 0.35, 'color.saturation': 1.3, 'color.shadowTint': '#7a3a3a', 'color.shadowTintAmount': 0.5,
      'flash.strength': 0.75, 'flash.size': 0.4, 'flash.falloff': 0.7, 'flash.corners': 0.7, 'flash.shadow': true, 'flash.shadowStrength': 0.55,
      'bloom.threshold': 0.6, 'bloom.size': 0.7, 'bloom.strength': 0.65,
      'lens.vignette': 0.8, 'lens.softCorners': 0.4, 'lens.ca': 0.4, 'lens.fringe': 0.45,
      'noise.luma': 0.45, 'noise.chroma': 0.5, 'noise.hotPixels': 0.15,
      'sharpen.amount': 0.65, 'sharpen.radius': 1.3, 'jpeg.quality': 35,
    }),
  },
  {
    id: 'faded-print', name: 'Faded Print', short: 'PRINT', icon: 'print',
    values: base({
      'sensor.mp': '1', 'color.contrast': 0, 'color.blacks': 0, 'color.highlights': 0.05, 'color.temperature': 0.4,
      'color.tint': 0.15, 'color.saturation': 0.7, 'color.shadowTint': '#6a4a2a', 'color.shadowTintAmount': 0.55,
      'flash.strength': 0, 'flash.size': 0.5, 'flash.falloff': 0.5, 'flash.corners': 0.2,
      'bloom.threshold': 0.7, 'bloom.size': 0.6, 'bloom.strength': 0.25,
      'lens.vignette': 0.35, 'lens.softCorners': 0.55, 'lens.ca': 0.15, 'lens.fringe': 0.1,
      'noise.luma': 0.35, 'noise.chroma': 0.1,
      'sharpen.amount': 0.1, 'sharpen.radius': 1, 'jpeg.quality': 55,
    }),
  },
];

export function lookById(id: string): Look | undefined {
  return LOOKS.find((l) => l.id === id);
}

/** The look whose values all match the settings, if any. */
export function matchLook(s: Settings): Look | undefined {
  return LOOKS.find((l) => LOOK_PATHS.every((p) => l.values[p] === s[p]));
}

/** A pleasant random look: values stay within ranges that still look like a camera. */
export function randomLook(rand: () => number = Math.random): Record<string, Value> {
  const r = (a: number, b: number, dp = 2) => +(a + rand() * (b - a)).toFixed(dp);
  const mps = ['0.3', '1', '2', '2', '3', '5'];
  const tints = ['#2a5a6a', '#3a4a7a', '#5a3a6a', '#6a4a2a', '#2a6a4a', '#7a3a3a'];
  const flash = rand() < 0.6;
  return {
    'sensor.mp': mps[Math.floor(rand() * mps.length)],
    'color.contrast': r(0.1, 0.6),
    'color.blacks': r(0, 0.14, 3),
    'color.highlights': r(0.04, 0.3, 3),
    'color.temperature': r(-0.6, 0.6),
    'color.tint': r(-0.3, 0.35),
    'color.saturation': r(0.75, 1.5),
    'color.shadowTint': tints[Math.floor(rand() * tints.length)],
    'color.shadowTintAmount': r(0.1, 0.5),
    'flash.strength': flash ? r(0.3, 0.85) : 0,
    'flash.size': r(0.3, 0.6),
    'flash.falloff': r(0.3, 0.85),
    'flash.corners': r(0.1, 0.7),
    'flash.shadow': flash && rand() < 0.4,
    'flash.shadowStrength': r(0.3, 0.7),
    'bloom.threshold': r(0.6, 0.85),
    'bloom.size': r(0.2, 0.8),
    'bloom.strength': r(0.1, 0.55),
    'lens.vignette': r(0.1, 0.6),
    'lens.softCorners': r(0.1, 0.6),
    'lens.ca': r(0.1, 0.5),
    'lens.fringe': r(0.1, 0.6),
    'noise.luma': r(0.1, 0.5),
    'noise.chroma': r(0.1, 0.6),
    'noise.hotPixels': rand() < 0.3 ? r(0.05, 0.3) : 0,
    'noise.seed': Math.floor(rand() * 100000),
    'sharpen.amount': r(0.2, 0.9),
    'sharpen.radius': r(0.9, 1.6),
    'jpeg.quality': Math.round(r(15, 60, 0)),
  };
}
