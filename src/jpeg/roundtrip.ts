// A real JPEG round trip through the browser's own encoder: encode with
// canvas.toBlob('image/jpeg', q), decode back. This gives genuine 8x8 block
// artefacts and colour banding without shipping a codec.

let canvas: HTMLCanvasElement | null = null;

export function jpegQuality(q: number): number {
  return Math.min(1, Math.max(0.01, q / 100));
}

export async function encodeJpeg(pixels: Uint8ClampedArray<ArrayBuffer>, w: number, h: number, quality: number): Promise<Blob> {
  canvas ??= document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: false })!;
  ctx.putImageData(new ImageData(pixels, w, h), 0, 0);
  const blob = await new Promise<Blob>((resolve, reject) =>
    canvas!.toBlob((b) => (b ? resolve(b) : reject(new Error('The browser could not encode a JPEG.'))), 'image/jpeg', jpegQuality(quality)),
  );
  // free the canvas backing store between runs
  canvas.width = canvas.height = 1;
  return blob;
}

export async function jpegRoundTrip(pixels: Uint8ClampedArray<ArrayBuffer>, w: number, h: number, quality: number): Promise<ImageBitmap> {
  const blob = await encodeJpeg(pixels, w, h, quality);
  return createImageBitmap(blob, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
}
