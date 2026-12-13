import { defaults, type Settings, type Value } from './settings';

export type Listener = (changed: Set<string>, s: Settings) => void;

export class Store {
  private s: Settings = defaults();
  private listeners: Listener[] = [];

  get(): Settings {
    return this.s;
  }

  value<T extends Value = Value>(path: string): T {
    return this.s[path] as T;
  }

  set(patch: Record<string, Value>): void {
    const changed = new Set<string>();
    const next = { ...this.s };
    for (const [k, v] of Object.entries(patch)) {
      if (next[k] !== v) {
        next[k] = v;
        changed.add(k);
      }
    }
    if (changed.size) this.commit(next, changed);
  }

  replace(next: Settings): void {
    const changed = new Set<string>();
    for (const k of Object.keys(next)) if (next[k] !== this.s[k]) changed.add(k);
    if (changed.size) this.commit({ ...next }, changed);
  }

  subscribe(fn: Listener): () => void {
    this.listeners.push(fn);
    return () => {
      this.listeners = this.listeners.filter((l) => l !== fn);
    };
  }

  private commit(next: Settings, changed: Set<string>): void {
    this.s = next;
    for (const fn of this.listeners) fn(changed, next);
  }
}
