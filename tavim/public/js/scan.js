// טעינת תמונה/PDF בדפדפן, והכנת חיתוכי מערכות לשליחה למודל.
import { analyzePage } from './imaging.js';

export async function fileToCanvases(file, maxSide = 3000) {
  if (/pdf$/i.test(file.type) || /\.pdf$/i.test(file.name)) return pdfToCanvases(file);
  const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
  const k = Math.min(1, maxSide / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas'); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  return [c];
}
export async function pdfToCanvases(file, maxPages = 12) {
  const pdfjs = await import('/vendor/pdf.min.mjs');
  pdfjs.GlobalWorkerOptions.workerSrc = '/vendor/pdf.worker.min.mjs';
  const doc = await pdfjs.getDocument({ data: await file.arrayBuffer() }).promise;
  const out = [];
  for (let i = 1; i <= Math.min(doc.numPages, maxPages); i++) {
    const page = await doc.getPage(i);
    const v0 = page.getViewport({ scale: 1 });
    const v = page.getViewport({ scale: Math.min(3.2, 2800 / Math.max(v0.width, v0.height)) });
    const c = document.createElement('canvas'); c.width = Math.round(v.width); c.height = Math.round(v.height);
    const ctx = c.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
    await page.render({ canvasContext: ctx, viewport: v }).promise;
    out.push(c);
  }
  return out;
}
function canvasGray(c) {
  const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data, g = new Uint8ClampedArray(c.width * c.height);
  for (let i = 0, j = 0; j < g.length; i += 4, j++) g[j] = (d[i] * 77 + d[i + 1] * 150 + d[i + 2] * 29) >> 8;
  return g;
}
// מנתח דף: מחזיר מערכות עם חיתוכי JPEG (base64 + dataURL)
export function analyzeCanvas(canvas, opts = {}) {
  const r = analyzePage(canvasGray(canvas), canvas.width, canvas.height, opts);
  const full = document.createElement('canvas'); full.width = r.w; full.height = r.h;
  const fctx = full.getContext('2d'), img = fctx.createImageData(r.w, r.h);
  for (let i = 0, j = 0; i < r.gray.length; i++, j += 4) { img.data[j] = img.data[j + 1] = img.data[j + 2] = r.gray[i]; img.data[j + 3] = 255; }
  fctx.putImageData(img, 0, 0);
  const systems = r.systems.map(s => {
    const x = Math.max(0, Math.round(s.x)), y = Math.max(0, Math.round(s.y)), w = Math.min(r.w - x, Math.round(s.w)), h = Math.min(r.h - y, Math.round(s.h));
    const k = Math.min(1, 2200 / w);
    const c = document.createElement('canvas'); c.width = Math.round(w * k); c.height = Math.round(h * k);
    c.getContext('2d').drawImage(full, x, y, w, h, 0, 0, c.width, c.height);
    let q = 0.88, url = c.toDataURL('image/jpeg', q);
    while (url.length > 3_900_000 * 1.0 && q > 0.4) { q -= 0.12; url = c.toDataURL('image/jpeg', q); }
    return { voices: s.voices, dataUrl: url, image: url.split(',')[1], w: c.width, h: c.height };
  });
  return { ...r, gray: undefined, systems, fullCanvas: full };
}
