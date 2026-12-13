// Export file names. No paths, no personal data: only the photo's own base name.

export function slugify(text: string, fallback = 'photo'): string {
  const slug = text
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
    .replace(/-+$/g, '');
  return slug || fallback;
}

/** "IMG_0042.final.HEIC" -> "IMG_0042.final"; also drops any folder part. */
export function baseName(name: string): string {
  const file = name.split(/[\\/]/).pop() ?? '';
  const dot = file.lastIndexOf('.');
  return dot > 0 ? file.slice(0, dot) : file;
}

const pad = (v: number) => String(v).padStart(2, '0');

export function timestamp(d: Date): string {
  return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
}

/** digicam-<original-name>-<timestamp>.<ext> */
export function exportFilename(originalName: string, ext: string, date = new Date()): string {
  return `digicam-${slugify(baseName(originalName))}-${timestamp(date)}.${ext}`;
}

/** digicam-001.jpg, or digicam-001-<original-name>.jpg when names are kept. */
export function zipEntryName(index: number, originalName: string, keepNames: boolean, ext: string): string {
  const num = String(index + 1).padStart(3, '0');
  return keepNames ? `digicam-${num}-${slugify(baseName(originalName))}.${ext}` : `digicam-${num}.${ext}`;
}

export function zipFilename(date = new Date()): string {
  return `digicam-batch-${timestamp(date)}.zip`;
}
