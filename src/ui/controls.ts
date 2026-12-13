// Tiny DOM helpers that bind schema fields to the store.
import { FIELD_BY_PATH } from '../state/schema';
import type { Store } from '../state/store';

let uid = 0;
const nextId = (p: string) => `c-${p.replace(/\W+/g, '-')}-${++uid}`;

export type Updater = () => void;

export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Partial<HTMLElementTagNameMap[K]> & Record<string, unknown> = {},
  ...children: (Node | string | null)[]
): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === 'class') e.className = String(v);
    else if (k === 'role' || k.startsWith('aria-') || k.startsWith('data-')) e.setAttribute(k, String(v));
    else (e as unknown as Record<string, unknown>)[k] = v;
  }
  for (const c of children) if (c != null) e.append(c);
  return e;
}

function decimals(step: number): number {
  const s = String(step);
  return s.includes('.') ? s.split('.')[1].length : 0;
}

/** A labelled slider with an editable number box. */
export function slider(store: Store, path: string, onInput?: () => void): [HTMLElement, Updater] {
  const f = FIELD_BY_PATH[path];
  const id = nextId(path);
  const range = el('input', { type: 'range', id, min: String(f.min), max: String(f.max), step: String(f.step) });
  const num = el('input', {
    type: 'number',
    class: 'num',
    min: String(f.min),
    max: String(f.max),
    step: String(f.step),
    'aria-label': `${f.label} value`,
  });
  const dec = decimals(f.step!);
  const apply = (raw: string) => {
    const v = Number(raw);
    if (!Number.isFinite(v)) return;
    store.set({ [path]: Math.min(f.max!, Math.max(f.min!, v)) });
    onInput?.();
  };
  range.addEventListener('input', () => apply(range.value));
  num.addEventListener('change', () => apply(num.value));
  const row = el('div', { class: 'row' }, el('div', { class: 'row-head' }, el('label', { htmlFor: id, textContent: f.label + (f.unit ? ` (${f.unit})` : '') }), num), range);
  const update = () => {
    const v = store.value<number>(path);
    range.value = String(v);
    if (document.activeElement !== num) num.value = v.toFixed(dec);
  };
  row.dataset.path = path;
  return [row, update];
}

export function color(store: Store, path: string): [HTMLElement, Updater] {
  const f = FIELD_BY_PATH[path];
  const id = nextId(path);
  const input = el('input', { type: 'color', id });
  input.addEventListener('input', () => store.set({ [path]: input.value }));
  const row = el('div', { class: 'inline' }, el('label', { htmlFor: id, textContent: f.label }), input);
  row.dataset.path = path;
  return [row, () => (input.value = store.value<string>(path))];
}

export function toggle(store: Store, path: string): [HTMLElement, Updater] {
  const f = FIELD_BY_PATH[path];
  const id = nextId(path);
  const input = el('input', { type: 'checkbox', id });
  input.addEventListener('change', () => store.set({ [path]: input.checked }));
  const row = el('div', { class: 'inline' }, el('label', { htmlFor: id, textContent: f.label }), input);
  row.dataset.path = path;
  return [row, () => (input.checked = store.value<boolean>(path))];
}

export function select(store: Store, path: string): [HTMLElement, Updater] {
  const f = FIELD_BY_PATH[path];
  const id = nextId(path);
  const sel = el('select', { id });
  for (const o of f.options!) sel.append(el('option', { value: o.value, textContent: o.label }));
  sel.addEventListener('change', () => store.set({ [path]: sel.value }));
  const row = el('div', { class: 'row' }, el('label', { htmlFor: id, textContent: f.label }), el('div', { class: 'select-wrap' }, sel));
  row.dataset.path = path;
  return [row, () => (sel.value = store.value<string>(path))];
}

export function segmented(store: Store, path: string): [HTMLElement, Updater] {
  const f = FIELD_BY_PATH[path];
  const group = el('div', { class: 'seg', role: 'group', 'aria-label': f.label });
  const buttons = f.options!.map((o) => {
    const b = el('button', { type: 'button', textContent: o.label });
    b.addEventListener('click', () => store.set({ [path]: o.value }));
    group.append(b);
    return [o.value, b] as const;
  });
  const row = el('div', { class: 'row' }, el('span', { class: 'lbl', textContent: f.label }), group);
  row.dataset.path = path;
  return [row, () => buttons.forEach(([v, b]) => b.setAttribute('aria-pressed', String(store.value(path) === v)))];
}

/** Picks the right control for a schema field. */
export function control(store: Store, path: string): [HTMLElement, Updater] {
  const f = FIELD_BY_PATH[path];
  switch (f.kind) {
    case 'number':
      return slider(store, path);
    case 'color':
      return color(store, path);
    case 'toggle':
      return toggle(store, path);
    case 'select':
      return select(store, path);
    case 'text':
      return textInput(store, path);
    default:
      throw new Error(`No control for ${path}`);
  }
}

/** A text field (custom stamp text, date, time). Invalid input is ignored until it parses. */
export function textInput(store: Store, path: string, type = 'text', coerceFn?: (v: string) => string | undefined): [HTMLElement, Updater] {
  const f = FIELD_BY_PATH[path];
  const id = nextId(path);
  const input = el('input', { type, id, class: 'text', spellcheck: false, autocomplete: 'off' });
  if (type === 'text') input.maxLength = 24;
  input.addEventListener('input', () => {
    const v = coerceFn ? coerceFn(input.value) : input.value;
    if (v !== undefined) store.set({ [path]: v });
  });
  const row = el('div', { class: 'row' }, el('label', { htmlFor: id, textContent: f.label }), input);
  row.dataset.path = path;
  return [row, () => {
    if (document.activeElement !== input) input.value = String(store.value(path));
  }];
}
