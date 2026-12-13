import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { defaults, type Settings, mergeValid, parseSettingsFile, serialize, SettingsFileError } from '../../src/state/settings';
import { FIELDS, LOOK_PATHS } from '../../src/state/schema';
import { formatDate, randomDate, stampText, shiftIsoDate, isValidIsoDate, todayIso } from '../../src/stamp/format';
import { baseName, exportFilename, slugify, zipEntryName, zipFilename } from '../../src/state/filename';
import { cropRect, outputSize, previewLong, sensorSize, SENSOR_AREA } from '../../src/pipeline/geometry';
import { applyTransform, orientationTransform, orientedSize, readOrientation, withOrientation, hasExif } from '../../src/input/exif';
import { removeAt } from '../../src/export/batch';
import { LOOKS, matchLook, randomLook } from '../../src/looks/presets';

describe('settings', () => {
  it('round-trips through JSON', () => {
    const s: Settings = { ...defaults(), 'flash.strength': 0.8, 'stamp.color': 'green', 'stamp.custom': 'HELLO', 'stamp.date': '2004-07-15' };
    const back = parseSettingsFile(serialize(s), defaults());
    for (const f of FIELDS) if (!f.pref) expect(back[f.path]).toEqual(s[f.path]);
  });

  it('keeps display preferences out of saved files', () => {
    const json = JSON.parse(serialize(defaults()));
    expect(Object.keys(json.settings).some((k) => k.startsWith('display.'))).toBe(false);
  });

  it('ignores unknown keys and clamps or drops invalid values', () => {
    const { settings, applied } = mergeValid(defaults(), {
      'flash.strength': 7,
      'jpeg.quality': '55',
      'stamp.color': 'purple',
      'stamp.date': '2004-02-30',
      'color.shadowTint': 'red',
      '__proto__': { evil: true },
      'nope.key': 1,
      'flash.shadow': 'yes',
    });
    expect(settings['flash.strength']).toBe(1);
    expect(settings['jpeg.quality']).toBe(55);
    expect(settings['stamp.color']).toBe('orange');
    expect(settings['stamp.date']).toBe('');
    expect(settings['color.shadowTint']).toBe('#2a5a6a');
    expect(settings['flash.shadow']).toBe(false);
    expect(applied).toBe(2);
    expect(({} as Record<string, unknown>).evil).toBeUndefined();
  });

  it('rejects broken files with a readable error', () => {
    for (const bad of ['', '{', '[]', '"x"', '{"app":"other","settings":{}}', '{"app":"digicam-lab"}', '{"app":"digicam-lab","settings":{"x":1}}']) {
      expect(() => parseSettingsFile(bad, defaults())).toThrow(SettingsFileError);
    }
  });
});

describe('date stamp', () => {
  const d = { y: 2003, m: 7, d: 4 };
  it('formats every format', () => {
    expect(formatDate(d, 'YY MM DD')).toBe('03 07 04');
    expect(formatDate(d, 'MM DD YYYY')).toBe('07 04 2003');
    expect(formatDate(d, 'DD.MM.YYYY')).toBe('04.07.2003');
    expect(formatDate(d, "'YY MM DD")).toBe("'03 07 04");
  });

  it('builds the stamp text for each mode', () => {
    const base = { format: 'YY MM DD', date: '2005-12-31', time: '23:05', custom: ' HI ' };
    expect(stampText({ ...base, mode: 'date' })).toBe('05 12 31');
    expect(stampText({ ...base, mode: 'datetime' })).toBe('05 12 31  23:05');
    expect(stampText({ ...base, mode: 'custom' })).toBe('HI');
  });

  it('defaults to today', () => {
    const now = new Date(2026, 11, 11, 9, 30);
    expect(stampText({ mode: 'date', format: 'DD.MM.YYYY', date: '', time: '', custom: '' }, now)).toBe('11.12.2026');
    expect(stampText({ mode: 'datetime', format: 'YY MM DD', date: '', time: '', custom: '' }, now)).toBe('26 12 11  09:30');
    expect(todayIso(now)).toBe('2026-12-11');
  });

  it('random dates stay within 2001 to 2008', () => {
    const edges = [0, 0.999999, 0.5];
    for (const e of edges) {
      const { date, time } = randomDate(() => e);
      const y = +date.slice(0, 4);
      expect(y).toBeGreaterThanOrEqual(2001);
      expect(y).toBeLessThanOrEqual(2008);
      expect(isValidIsoDate(date)).toBe(true);
      expect(time).toMatch(/^([01]\d|2[0-3]):[0-5]\d$/);
    }
    expect(randomDate(() => 0).date).toBe('2001-01-01');
    expect(randomDate(() => 0.9999999).date).toBe('2008-12-31');
    for (let i = 0; i < 2000; i++) {
      const y = +randomDate().date.slice(0, 4);
      expect(y >= 2001 && y <= 2008).toBe(true);
    }
  });

  it('shifts dates across months and years', () => {
    expect(shiftIsoDate('2003-12-31', 1)).toBe('2004-01-01');
    expect(shiftIsoDate('2004-03-01', -1)).toBe('2004-02-29');
  });
});

describe('file names', () => {
  const t = new Date(2026, 0, 2, 3, 4, 5);
  it('builds export names from the original name', () => {
    expect(exportFilename('IMG_0042.JPG', 'jpg', t)).toBe('digicam-img-0042-20260102-030405.jpg');
    expect(exportFilename('C:\\photos\\Sommer Ürlaub.heic', 'png', t)).toBe('digicam-sommer-urlaub-20260102-030405.png');
    expect(exportFilename('', 'jpg', t)).toBe('digicam-photo-20260102-030405.jpg');
  });
  it('numbers ZIP entries in batch order, optionally keeping names', () => {
    expect(zipEntryName(0, 'a.jpg', false, 'jpg')).toBe('digicam-001.jpg');
    expect(zipEntryName(29, 'a.jpg', false, 'jpg')).toBe('digicam-030.jpg');
    expect(zipEntryName(4, 'Beach Day.png', true, 'jpg')).toBe('digicam-005-beach-day.jpg');
    expect(zipFilename(t)).toBe('digicam-batch-20260102-030405.zip');
  });
  it('helpers', () => {
    expect(baseName('a/b/c.tar.gz')).toBe('c.tar');
    expect(slugify('***')).toBe('photo');
  });
});

describe('batch order', () => {
  it('removes and picks the next photo', () => {
    expect(removeAt(['a', 'b', 'c'], 1)).toEqual({ list: ['a', 'c'], next: 1 });
    expect(removeAt(['a', 'b', 'c'], 2)).toEqual({ list: ['a', 'b'], next: 1 });
  });
  it('ZIP names keep the order of a 30-photo batch', () => {
    const names = Array.from({ length: 30 }, (_, i) => zipEntryName(i, `x${i}.jpg`, false, 'jpg'));
    expect([...names].sort()).toEqual(names);
    expect(new Set(names).size).toBe(30);
  });
});

describe('aspect crop and sizes', () => {
  it('crops to the aspect, oriented like the photo', () => {
    expect(cropRect(4000, 3000, 'original', 0.5, 0.5)).toEqual({ x: 0, y: 0, w: 4000, h: 3000 });
    expect(cropRect(4000, 3000, '1:1', 0.5, 0.5)).toEqual({ x: 500, y: 0, w: 3000, h: 3000 });
    expect(cropRect(4000, 3000, '1:1', 0, 0.5)).toEqual({ x: 0, y: 0, w: 3000, h: 3000 });
    expect(cropRect(4000, 3000, '1:1', 1, 0.5)).toEqual({ x: 1000, y: 0, w: 3000, h: 3000 });
    expect(cropRect(4000, 3000, '16:9', 0.5, 0)).toEqual({ x: 0, y: 0, w: 4000, h: 2250 });
    expect(cropRect(4000, 3000, '16:9', 0.5, 1)).toEqual({ x: 0, y: 750, w: 4000, h: 2250 });
    // portrait photo gets a portrait 3:2
    expect(cropRect(3000, 4000, '3:2', 0.5, 0.5)).toEqual({ x: 167, y: 0, w: 2667, h: 4000 });
  });

  it('sizes the sensor by megapixels at the crop aspect, never upscaling', () => {
    const s = sensorSize({ w: 4000, h: 3000 }, '0.3');
    expect(s).toEqual({ w: 640, h: 480 });
    const s5 = sensorSize({ w: 4000, h: 3000 }, '5');
    expect(Math.abs(s5.w * s5.h - SENSOR_AREA['5'])).toBeLessThan(5000);
    expect(sensorSize({ w: 800, h: 600 }, '5')).toEqual({ w: 800, h: 600 });
    const sq = sensorSize({ w: 3000, h: 3000 }, '2');
    expect(sq.w).toBe(sq.h);
  });

  it('computes output size for every mode', () => {
    const crop = { w: 4000, h: 3000 };
    const sensor = { w: 1600, h: 1200 };
    expect(outputSize(crop, sensor, 'sensor', 2048)).toEqual(sensor);
    expect(outputSize(crop, sensor, 'original', 2048)).toEqual(crop);
    expect(outputSize(crop, sensor, 'max', 2048)).toEqual({ w: 2048, h: 1536 });
    expect(outputSize({ w: 1000, h: 500 }, sensor, 'max', 2048)).toEqual({ w: 1000, h: 500 });
    expect(outputSize(crop, sensor, 'original', 2048, 2000)).toEqual({ w: 2000, h: 1500 });
  });

  it('keeps the preview big enough for the sensor', () => {
    const img = { w: 6000, h: 4000 };
    const crop = cropRect(6000, 4000, 'original', 0.5, 0.5);
    expect(previewLong(img, crop, sensorSize(crop, '0.3'))).toBe(1200);
    const s5 = sensorSize(crop, '5');
    const long = previewLong(img, crop, s5);
    expect(long).toBeGreaterThanOrEqual(s5.w);
  });
});

describe('looks', () => {
  it('ships at least 8 looks that set every look control', () => {
    expect(LOOKS.length).toBeGreaterThanOrEqual(8);
    for (const l of LOOKS) for (const p of LOOK_PATHS) expect(l.values[p], `${l.name} ${p}`).not.toBeUndefined();
  });
  it('matches the default settings to Point-and-Shoot', () => {
    expect(matchLook(defaults())?.id).toBe('point-and-shoot');
  });
  it('randomize stays in range', () => {
    for (let i = 0; i < 50; i++) {
      const { settings, applied } = mergeValid(defaults(), randomLook());
      expect(applied).toBe(Object.keys(randomLook()).length);
      void settings;
    }
  });
  it('uses the generic look names from the spec', () => {
    expect(LOOKS.map((l) => l.name)).toEqual([
      'Point-and-Shoot', 'Night Flash', 'Sunny Overexposed', 'Cheap Phone Cam',
      'Cold Fluorescent', 'Beach Day', 'Party Flash', 'Faded Print',
    ]);
  });
});

describe('EXIF orientation', () => {
  const fixtures = join(__dirname, '..', 'fixtures');
  it('reads the orientation of all 8 fixtures', () => {
    for (let o = 1; o <= 8; o++) {
      const bytes = new Uint8Array(readFileSync(join(fixtures, `orientation-${o}.jpg`)));
      expect(readOrientation(bytes)).toBe(o);
      expect(hasExif(bytes)).toBe(true);
    }
  });

  it('writes and reads back a tag; no tag means 1', () => {
    const tiny = new Uint8Array([0xff, 0xd8, 0xff, 0xd9]);
    expect(readOrientation(tiny)).toBe(1);
    expect(hasExif(tiny)).toBe(false);
    for (let o = 1; o <= 8; o++) expect(readOrientation(withOrientation(tiny, o))).toBe(o);
  });

  it('maps every corner to the right upright position', () => {
    // raw image 4x2; the upright top-left pixel for each orientation
    const w = 4, h = 2;
    const rawOfUprightTopLeft: Record<number, [number, number]> = {
      1: [0, 0], 2: [3, 0], 3: [3, 1], 4: [0, 1], 5: [0, 0], 6: [0, 1], 7: [3, 1], 8: [3, 0],
    };
    for (let o = 1; o <= 8; o++) {
      const t = orientationTransform(o, w, h);
      const [rx, ry] = rawOfUprightTopLeft[o];
      // pixel centres
      const [x, y] = applyTransform(t, rx + 0.5, ry + 0.5);
      expect([x, y], `orientation ${o}`).toEqual([0.5, 0.5]);
      const size = orientedSize(w, h, o);
      expect(size).toEqual(o >= 5 ? { w: 2, h: 4 } : { w: 4, h: 2 });
    }
  });
});
