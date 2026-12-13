import { FIELDS, FIELD_BY_PATH, type Field } from './schema';
import { isValidIsoDate, isValidTime } from '../stamp/format';

export type Value = number | string | boolean;
/** Settings are a flat map keyed by schema path, e.g. "flash.strength". */
export type Settings = Record<string, Value>;

export const APP_ID = 'digicam-lab';
export const FILE_VERSION = 1;

export function defaults(): Settings {
  const out: Settings = {};
  for (const f of FIELDS) out[f.path] = f.def;
  return out;
}

const HEX = /^#[0-9a-f]{6}$/i;

/** Returns a valid value for the field, or undefined if the input can't be used. */
export function coerce(field: Field, raw: unknown): Value | undefined {
  switch (field.kind) {
    case 'number': {
      const v = typeof raw === 'number' ? raw : typeof raw === 'string' && raw.trim() !== '' ? Number(raw) : NaN;
      if (!Number.isFinite(v)) return undefined;
      const clamped = Math.min(field.max!, Math.max(field.min!, v));
      return field.step! >= 1 ? Math.round(clamped) : clamped;
    }
    case 'color':
      return typeof raw === 'string' && HEX.test(raw) ? raw.toLowerCase() : undefined;
    case 'select':
      return typeof raw === 'string' && field.options!.some((o) => o.value === raw) ? raw : undefined;
    case 'toggle':
      return typeof raw === 'boolean' ? raw : undefined;
    case 'text': {
      if (typeof raw !== 'string') return undefined;
      if (field.path === 'stamp.date') return raw === '' || isValidIsoDate(raw) ? raw : undefined;
      if (field.path === 'stamp.time') return raw === '' || isValidTime(raw) ? raw : undefined;
      // printable ASCII only: the stamp fonts have no other glyphs
      return raw.replace(/[^\x20-\x7e]/g, '').slice(0, 24);
    }
  }
}

/** Applies known, valid keys from `input` onto a copy of `base`. Unknown keys are ignored. */
export function mergeValid(base: Settings, input: Record<string, unknown>): { settings: Settings; applied: number } {
  const settings = { ...base };
  let applied = 0;
  for (const [key, raw] of Object.entries(input)) {
    if (!Object.prototype.hasOwnProperty.call(FIELD_BY_PATH, key)) continue;
    const field = FIELD_BY_PATH[key];
    if (field.pref) continue;
    const v = coerce(field, raw);
    if (v === undefined) continue;
    settings[key] = v;
    applied++;
  }
  return { settings, applied };
}

export function serialize(settings: Settings): string {
  const out: Record<string, Value> = {};
  for (const f of FIELDS) if (!f.pref) out[f.path] = settings[f.path];
  return JSON.stringify({ app: APP_ID, version: FILE_VERSION, settings: out }, null, 2);
}

export class SettingsFileError extends Error {}

/** Parses a settings file. Throws SettingsFileError with a readable message on bad input. */
export function parseSettingsFile(text: string, base: Settings): Settings {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new SettingsFileError('This file is not valid JSON.');
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw new SettingsFileError('This file is not a Digicam Lab settings file.');
  }
  const obj = data as Record<string, unknown>;
  if (obj.app !== APP_ID || !obj.settings || typeof obj.settings !== 'object' || Array.isArray(obj.settings)) {
    throw new SettingsFileError('This file is not a Digicam Lab settings file.');
  }
  const { settings, applied } = mergeValid(base, obj.settings as Record<string, unknown>);
  if (applied === 0) throw new SettingsFileError('The file has no usable settings.');
  return settings;
}
