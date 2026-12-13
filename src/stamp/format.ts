// Date stamp text: formatting, validation and the random date button.

export interface StampDate {
  y: number;
  m: number; // 1-12
  d: number; // 1-31
}

const pad = (v: number, n = 2) => String(v).padStart(n, '0');

export function isValidIsoDate(s: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) return false;
  const y = +m[1], mo = +m[2], d = +m[3];
  if (y < 1900 || y > 2099 || mo < 1 || mo > 12 || d < 1) return false;
  return d <= daysInMonth(y, mo);
}

export function isValidTime(s: string): boolean {
  const m = /^(\d{2}):(\d{2})$/.exec(s);
  return !!m && +m[1] < 24 && +m[2] < 60;
}

export function daysInMonth(y: number, m: number): number {
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

export function parseIsoDate(s: string): StampDate | null {
  if (!isValidIsoDate(s)) return null;
  const [y, m, d] = s.split('-').map(Number);
  return { y, m, d };
}

export function toIsoDate(d: StampDate): string {
  return `${pad(d.y, 4)}-${pad(d.m)}-${pad(d.d)}`;
}

export function todayIso(now = new Date()): string {
  return toIsoDate({ y: now.getFullYear(), m: now.getMonth() + 1, d: now.getDate() });
}

export function nowTime(now = new Date()): string {
  return `${pad(now.getHours())}:${pad(now.getMinutes())}`;
}

export function formatDate(d: StampDate, format: string): string {
  const yy = pad(d.y % 100);
  switch (format) {
    case 'MM DD YYYY':
      return `${pad(d.m)} ${pad(d.d)} ${pad(d.y, 4)}`;
    case 'DD.MM.YYYY':
      return `${pad(d.d)}.${pad(d.m)}.${pad(d.y, 4)}`;
    case "'YY MM DD":
      return `'${yy} ${pad(d.m)} ${pad(d.d)}`;
    case 'YY MM DD':
    default:
      return `${yy} ${pad(d.m)} ${pad(d.d)}`;
  }
}

/** Moves an ISO date by whole days (used by the camera menu's left/right). */
export function shiftIsoDate(s: string, days: number, now = new Date()): string {
  const d = parseIsoDate(s) ?? parseIsoDate(todayIso(now))!;
  const t = new Date(Date.UTC(d.y, d.m - 1, d.d + days));
  return toIsoDate({ y: t.getUTCFullYear(), m: t.getUTCMonth() + 1, d: t.getUTCDate() });
}

export const RANDOM_FROM = 2001;
export const RANDOM_TO = 2008;

/** A random date and time between 1 January 2001 and 31 December 2008. */
export function randomDate(rand: () => number = Math.random): { date: string; time: string } {
  const start = Date.UTC(RANDOM_FROM, 0, 1);
  const end = Date.UTC(RANDOM_TO, 11, 31);
  const days = Math.round((end - start) / 86_400_000);
  const t = new Date(start + Math.floor(rand() * (days + 1)) * 86_400_000);
  const date = toIsoDate({ y: t.getUTCFullYear(), m: t.getUTCMonth() + 1, d: t.getUTCDate() });
  const time = `${pad(Math.floor(rand() * 24))}:${pad(Math.floor(rand() * 60))}`;
  return { date, time };
}

export interface StampInput {
  mode: string;
  format: string;
  date: string; // '' means today
  time: string; // '' means now
  custom: string;
}

/** The exact text the stamp shows. */
export function stampText(s: StampInput, now = new Date()): string {
  if (s.mode === 'custom') return s.custom.trim();
  const d = parseIsoDate(s.date) ?? parseIsoDate(todayIso(now))!;
  const text = formatDate(d, s.format);
  if (s.mode !== 'datetime') return text;
  return `${text}  ${isValidTime(s.time) ? s.time : nowTime(now)}`;
}
