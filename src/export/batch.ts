// Batch order helpers (kept pure so they can be unit tested).

/** Removes an item and returns the index that should be selected next. */
export function removeAt<T>(list: T[], index: number): { list: T[]; next: number } {
  const out = list.slice();
  out.splice(index, 1);
  return { list: out, next: Math.min(index, out.length - 1) };
}
