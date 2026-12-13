// Saving files: downloads, the clipboard and the batch ZIP.
// Every image is re-encoded through a canvas, so no EXIF or GPS data survives.
import { zipSync } from 'fflate';

export function download(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

export function clipboardSupported(): boolean {
  return typeof ClipboardItem !== 'undefined' && !!navigator.clipboard?.write;
}

export async function copyPng(blob: Promise<Blob>): Promise<void> {
  await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
}

export interface ZipEntry {
  name: string;
  data: Uint8Array;
}

/** Stores the entries uncompressed (they are JPEG/PNG already), in the given order. */
export function buildZip(entries: ZipEntry[]): Blob {
  const files: Record<string, [Uint8Array, { level: 0 }]> = {};
  for (const e of entries) files[e.name] = [e.data, { level: 0 }];
  const out = zipSync(files);
  return new Blob([out as Uint8Array<ArrayBuffer>], { type: 'application/zip' });
}
