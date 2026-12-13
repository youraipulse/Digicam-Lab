// The built-in sample: a photo of a building with hanging plants (src/assets/sample.webp,
// no people, no brands). If it cannot be decoded, a scene drawn in code is used instead:
// a sunny window, a table with a mug, fruit, books, a plant and a string of small lights.

import SAMPLE_URL from '../assets/sample.webp?url';

export const SAMPLE_NAME = 'sample';

function mulberry(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function drawSampleScene(w = 1600, h = 1200): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d')!;
  const rand = mulberry(7);
  g.scale(w / 1600, h / 1200);

  // back wall: warm plaster, darker towards the corners
  let gr = g.createLinearGradient(0, 0, 1600, 0);
  gr.addColorStop(0, '#8f7a63');
  gr.addColorStop(0.45, '#c9b291');
  gr.addColorStop(1, '#7c6853');
  g.fillStyle = gr;
  g.fillRect(0, 0, 1600, 820);

  // window with a bright sky
  const wx = 150, wy = 120, ww = 560, wh = 520;
  gr = g.createLinearGradient(0, wy, 0, wy + wh);
  gr.addColorStop(0, '#7fb6ea');
  gr.addColorStop(0.7, '#d6ecfb');
  gr.addColorStop(1, '#ffffff');
  g.fillStyle = gr;
  g.fillRect(wx, wy, ww, wh);
  // clouds
  g.fillStyle = 'rgba(255,255,255,0.95)';
  for (const [cx, cy, r] of [[300, 260, 60], [360, 240, 75], [430, 270, 55], [560, 420, 50], [610, 400, 65], [660, 430, 45]]) {
    g.beginPath();
    g.arc(cx, cy, r, 0, Math.PI * 2);
    g.fill();
  }
  // sun glare in the corner of the window
  gr = g.createRadialGradient(620, 190, 10, 620, 190, 220);
  gr.addColorStop(0, 'rgba(255,255,250,1)');
  gr.addColorStop(0.3, 'rgba(255,255,240,0.85)');
  gr.addColorStop(1, 'rgba(255,255,240,0)');
  g.fillStyle = gr;
  g.fillRect(wx, wy, ww, wh);
  // distant roofline
  g.fillStyle = '#5b6f86';
  g.beginPath();
  g.moveTo(wx, wy + wh);
  g.lineTo(wx, wy + 470);
  g.lineTo(wx + 120, wy + 420);
  g.lineTo(wx + 230, wy + 470);
  g.lineTo(wx + 330, wy + 455);
  g.lineTo(wx + 330, wy + 400);
  g.lineTo(wx + 420, wy + 400);
  g.lineTo(wx + 420, wy + 470);
  g.lineTo(wx + ww, wy + 450);
  g.lineTo(wx + ww, wy + wh);
  g.fill();
  // dark window frame and mullions: hard edges against the bright sky
  g.fillStyle = '#2b241e';
  g.fillRect(wx - 22, wy - 22, ww + 44, 22);
  g.fillRect(wx - 22, wy + wh, ww + 44, 30);
  g.fillRect(wx - 22, wy - 22, 22, wh + 52);
  g.fillRect(wx + ww, wy - 22, 22, wh + 52);
  g.fillRect(wx + ww / 2 - 8, wy, 16, wh);
  g.fillRect(wx, wy + wh / 2 - 8, ww, 16);

  // a framed geometric print on the wall
  g.fillStyle = '#1d1a17';
  g.fillRect(940, 150, 380, 300);
  g.fillStyle = '#efe8da';
  g.fillRect(960, 170, 340, 260);
  const colors = ['#d9482b', '#2f6db0', '#f0b429', '#2e8b57'];
  for (let i = 0; i < 4; i++) {
    g.fillStyle = colors[i];
    g.beginPath();
    g.arc(1030 + i * 70, 300 + (i % 2 ? -30 : 30), 52, 0, Math.PI * 2);
    g.fill();
  }

  // string of small lights across the wall
  g.strokeStyle = '#3a3128';
  g.lineWidth = 3;
  g.beginPath();
  for (let x = 0; x <= 1600; x += 20) {
    const y = 70 + Math.sin(x / 1600 * Math.PI * 3) * 28 + (x / 1600) * 20;
    if (x === 0) g.moveTo(x, y);
    else g.lineTo(x, y);
  }
  g.stroke();
  for (let x = 40; x < 1600; x += 80) {
    const y = 70 + Math.sin(x / 1600 * Math.PI * 3) * 28 + (x / 1600) * 20 + 10;
    const glow = g.createRadialGradient(x, y, 0, x, y, 26);
    glow.addColorStop(0, 'rgba(255,240,200,1)');
    glow.addColorStop(0.35, 'rgba(255,214,140,0.8)');
    glow.addColorStop(1, 'rgba(255,200,120,0)');
    g.fillStyle = glow;
    g.fillRect(x - 26, y - 26, 52, 52);
    g.fillStyle = '#fffdf6';
    g.beginPath();
    g.arc(x, y, 6, 0, Math.PI * 2);
    g.fill();
  }

  // table
  gr = g.createLinearGradient(0, 800, 0, 1200);
  gr.addColorStop(0, '#7a4b2a');
  gr.addColorStop(1, '#3e2513');
  g.fillStyle = gr;
  g.fillRect(0, 800, 1600, 400);
  // wood grain
  g.strokeStyle = 'rgba(40,20,8,0.35)';
  g.lineWidth = 2;
  for (let i = 0; i < 26; i++) {
    const y = 815 + i * 15 + rand() * 6;
    g.beginPath();
    g.moveTo(0, y);
    for (let x = 0; x <= 1600; x += 100) g.lineTo(x, y + Math.sin(x / 210 + i) * 4);
    g.stroke();
  }
  g.fillStyle = '#2a1a0d';
  g.fillRect(0, 795, 1600, 12);

  // plant in a terracotta pot
  g.fillStyle = '#b5562f';
  g.beginPath();
  g.moveTo(1260, 640);
  g.lineTo(1460, 640);
  g.lineTo(1430, 860);
  g.lineTo(1290, 860);
  g.fill();
  g.fillStyle = '#9a4524';
  g.fillRect(1250, 630, 220, 34);
  for (let i = 0; i < 14; i++) {
    const a = -Math.PI / 2 + (i - 6.5) * 0.2;
    const len = 190 + rand() * 120;
    g.save();
    g.translate(1360, 640);
    g.rotate(a + Math.PI / 2);
    gr = g.createLinearGradient(0, 0, 0, -len);
    gr.addColorStop(0, '#1f5a2a');
    gr.addColorStop(1, i % 2 ? '#5fae4a' : '#3f8c3a');
    g.fillStyle = gr;
    g.beginPath();
    g.moveTo(0, 0);
    g.quadraticCurveTo(38, -len * 0.5, 0, -len);
    g.quadraticCurveTo(-38, -len * 0.5, 0, 0);
    g.fill();
    g.restore();
  }

  // stack of books
  const books = [['#264d8c', 300], ['#c4372c', 280], ['#e9c46a', 310], ['#2a9d8f', 270]] as const;
  let by = 860;
  books.forEach(([col, bw], i) => {
    const bx = 820 + (i % 2 ? 14 : -6);
    g.fillStyle = col;
    g.fillRect(bx, by - 46, bw, 46);
    g.fillStyle = '#f3efe4';
    g.fillRect(bx + bw - 10, by - 42, 8, 38);
    g.fillStyle = 'rgba(0,0,0,0.25)';
    g.fillRect(bx, by - 6, bw, 6);
    by -= 46;
  });

  // white mug with a dark coffee top: the brightest solid surface for the flash
  gr = g.createLinearGradient(420, 0, 640, 0);
  gr.addColorStop(0, '#d8dbe0');
  gr.addColorStop(0.35, '#ffffff');
  gr.addColorStop(1, '#b9bcc2');
  g.fillStyle = gr;
  g.fillRect(420, 760, 220, 250);
  g.beginPath();
  g.ellipse(530, 1010, 110, 26, 0, 0, Math.PI);
  g.fill();
  g.lineWidth = 26;
  g.strokeStyle = '#e8eaee';
  g.beginPath();
  g.arc(650, 880, 62, -Math.PI / 2.4, Math.PI / 2.4);
  g.stroke();
  g.fillStyle = '#f4f5f7';
  g.beginPath();
  g.ellipse(530, 760, 110, 26, 0, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = '#3b2314';
  g.beginPath();
  g.ellipse(530, 764, 94, 19, 0, 0, Math.PI * 2);
  g.fill();

  // oranges
  for (const [ox, oy, r] of [[1060, 1000, 78], [1210, 1030, 70], [1130, 1080, 74]]) {
    gr = g.createRadialGradient(ox - r * 0.35, oy - r * 0.4, r * 0.1, ox, oy, r);
    gr.addColorStop(0, '#ffc266');
    gr.addColorStop(0.6, '#f28a1c');
    gr.addColorStop(1, '#b3560c');
    g.fillStyle = gr;
    g.beginPath();
    g.arc(ox, oy, r, 0, Math.PI * 2);
    g.fill();
  }

  // checked napkin under the mug
  g.save();
  g.translate(300, 1040);
  g.transform(1, 0, -0.5, 0.35, 0, 0);
  for (let i = 0; i < 8; i++)
    for (let j = 0; j < 8; j++) {
      g.fillStyle = (i + j) % 2 ? '#f2f2f2' : '#c8323a';
      g.fillRect(i * 50, j * 50, 50, 50);
    }
  g.restore();

  // fine grain so the sensor stage has real texture to work with
  const img = g.getImageData(0, 0, w, h);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const n = (rand() - 0.5) * 10;
    d[i] += n;
    d[i + 1] += n;
    d[i + 2] += n;
  }
  g.putImageData(img, 0, 0);
  return c;
}

let sampleBlob: Promise<Blob | null> | null = null;

/** Decodes the sample photo, or draws the fallback scene if the photo is unavailable. */
export async function sampleBitmap(): Promise<ImageBitmap> {
  sampleBlob ??= fetch(SAMPLE_URL).then((r) => (r.ok ? r.blob() : null), () => null);
  const blob = await sampleBlob;
  if (blob) {
    try {
      return await createImageBitmap(blob);
    } catch {
      /* fall back to the drawn scene */
    }
  }
  return createImageBitmap(drawSampleScene());
}
