// שיפור תמונות של דפי תווים לפני זיהוי: יישור, ניקוי צללים וניגודיות, ואיחוד ל-PDF אחד.
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { PDFDocument } from 'pdf-lib';

const MAX_WORK = 6000;      // תמונה ענקית מוקטנת לכאן לפני העיבוד
const TARGET_LONG = 5000;   // פיקסלים לצלע הארוכה: מספיק לפירוט תווים, לא כבד מדי
const MIN_LONG = 2600;      // תמונות קטנות מוגדלות

// הערכת זווית הטיה: מחפשים את הזווית שבה קווי החמשה "הכי חדים" בהיסטוגרמה אנכית
export function estimateSkew(gray, w, h) {
  const pts = [];
  const step = Math.max(1, Math.floor((w * h) / 120000));
  for (let i = 0; i < gray.length; i += step) {
    if (gray[i] < 110) pts.push(i % w, Math.floor(i / w));
  }
  if (pts.length < 400) return 0;
  const score = a => {
    const rad = a * Math.PI / 180, s = Math.sin(rad), c = Math.cos(rad);
    const bins = new Float32Array(h * 2 + w + 8);
    const off = w + 4;
    for (let i = 0; i < pts.length; i += 2) {
      const y = Math.round(pts[i + 1] * c + pts[i] * s) + off;
      bins[y]++;
    }
    let sum = 0;
    for (let i = 0; i < bins.length; i++) sum += bins[i] * bins[i];
    return sum;
  };
  let best = 0, bestScore = -1;
  for (let a = -8; a <= 8; a += 0.5) { const s = score(a); if (s > bestScore) { bestScore = s; best = a; } }
  for (let a = best - 0.5; a <= best + 0.5; a += 0.1) { const s = score(a); if (s > bestScore) { bestScore = s; best = a; } }
  return Math.abs(best) < 0.15 ? 0 : best;
}

// מסנן מקסימום מופרד (פעולת "הרחבה" בגווני אפור): מוחק פרטים כהים דקים כמו קווי חמשה וכתב
function maxFilter(src, w, h, r) {
  const tmp = new Uint8Array(src.length), out = new Uint8Array(src.length);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let m = 0; const a = Math.max(0, x - r), b = Math.min(w - 1, x + r);
    for (let i = a; i <= b; i++) { const v = src[y * w + i]; if (v > m) m = v; }
    tmp[y * w + x] = m;
  }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let m = 0; const a = Math.max(0, y - r), b = Math.min(h - 1, y + r);
    for (let j = a; j <= b; j++) { const v = tmp[j * w + x]; if (v > m) m = v; }
    out[y * w + x] = m;
  }
  return out;
}

// הסרת צללים: מעריכים את בהירות הנייר (ללא הדיו) בגרסה קטנה ומחלקים בה כל פיקסל
export async function flatten(buf, w, h) {
  const sw = Math.max(32, Math.round(w / 8)), sh = Math.max(32, Math.round(h / 8));
  const small = await sharp(buf, { raw: { width: w, height: h, channels: 1 } }).resize(sw, sh, { kernel: 'cubic' }).toColourspace('b-w').raw().toBuffer();
  const r = Math.max(3, Math.round(sw / 40));                 // חלון רחב מעובי הדיו והמרקר
  const mx = maxFilter(small, sw, sh, r);
  const bg = await sharp(mx, { raw: { width: sw, height: sh, channels: 1 } })
    .blur(Math.max(1, r / 2)).resize(w, h, { kernel: 'cubic' }).toColourspace('b-w').raw().toBuffer();
  const out = Buffer.allocUnsafe(buf.length);
  for (let i = 0; i < buf.length; i++) {
    const v = (buf[i] * 250) / (bg[i] + 1);
    out[i] = v > 255 ? 255 : v;
  }
  return out;
}

// איתור הדף (אזור בהיר וגדול) וחיתוך הרקע, למשל שולחן
export async function findPageBox(buf, w, h) {
  const sw = Math.max(40, Math.round(w / 10)), sh = Math.max(40, Math.round(h / 10));
  const s = await sharp(buf, { raw: { width: w, height: h, channels: 1 } }).resize(sw, sh).blur(1.2).toColourspace('b-w').raw().toBuffer();
  const sorted = Uint8Array.from(s).sort();
  const hi = sorted[Math.floor(sorted.length * 0.9)];
  const thr = hi * 0.72;
  const rows = new Float32Array(sh), cols = new Float32Array(sw);
  for (let y = 0; y < sh; y++) for (let x = 0; x < sw; x++) if (s[y * sw + x] > thr) { rows[y]++; cols[x]++; }
  const find = (arr, n, frac) => {
    let a = 0, b = arr.length - 1;
    while (a < b && arr[a] < n * frac) a++;
    while (b > a && arr[b] < n * frac) b--;
    return [a, b];
  };
  const [y0, y1] = find(rows, sw, 0.55), [x0, x1] = find(cols, sh, 0.55);
  if ((x1 - x0) * (y1 - y0) < sw * sh * 0.35) return null;   // לא ברור: לא חותכים
  const mx = Math.round(sw * 0.012), my = Math.round(sh * 0.012);
  const sx = w / sw, sy = h / sh;
  const left = Math.max(0, Math.round((x0 - mx) * sx)), top = Math.max(0, Math.round((y0 - my) * sy));
  const width = Math.min(w - left, Math.round((x1 - x0 + 2 * mx + 1) * sx)), height = Math.min(h - top, Math.round((y1 - y0 + 2 * my + 1) * sy));
  return width > w * 0.4 && height > h * 0.4 ? { left, top, width, height } : null;
}

export async function enhanceImage(file) {
  let img = sharp(file, { failOn: 'none' }).rotate().grayscale();   // rotate() מיישר לפי EXIF
  const meta = await img.metadata();
  const rotated = meta.orientation && meta.orientation >= 5;
  const rw = rotated ? meta.height : meta.width, rh = rotated ? meta.width : meta.height;
  const pre = Math.max(rw, rh) > MAX_WORK ? MAX_WORK / Math.max(rw, rh) : 1;   // לא מקטינים אלא אם ענק
  if (pre !== 1) img = img.resize({ width: Math.round(rw * pre), height: Math.round(rh * pre) });
  const raw0 = await img.toColourspace('b-w').raw().toBuffer({ resolveWithObject: true });
  let { width: w, height: h } = raw0.info;
  let gray = raw0.data;
  const box = await findPageBox(gray, w, h);
  if (box) {
    const c = await sharp(gray, { raw: { width: w, height: h, channels: 1 } }).extract(box).toColourspace('b-w').raw().toBuffer({ resolveWithObject: true });
    gray = c.data; w = c.info.width; h = c.info.height;
  }
  const g = await flatten(gray, w, h);
  const small = await sharp(g, { raw: { width: w, height: h, channels: 1 } })
    .resize({ width: Math.min(900, w) }).toColourspace('b-w').raw().toBuffer({ resolveWithObject: true });
  const angle = estimateSkew(small.data, small.info.width, small.info.height);
  let pipe = sharp(g, { raw: { width: w, height: h, channels: 1 } });
  if (angle) pipe = pipe.rotate(angle, { background: '#ffffff' });
  const rot = await pipe.png({ compressionLevel: 1 }).toBuffer({ resolveWithObject: true });
  // קנה מידה סופי: לא קטן מדי (פרטים) ולא ענק
  const long = Math.max(rot.info.width, rot.info.height);
  const scale = long > TARGET_LONG ? TARGET_LONG / long : (long < MIN_LONG ? MIN_LONG / long : 1);
  let fin = sharp(rot.data);
  if (scale !== 1) fin = fin.resize({ width: Math.round(rot.info.width * scale), height: Math.round(rot.info.height * scale), kernel: 'lanczos3' });
  const png = await fin.normalise().png({ compressionLevel: 6 }).toBuffer({ resolveWithObject: true });
  return { buf: png.data, width: png.info.width, height: png.info.height, angle, cropped: !!box };
}

// מחזיר נתיב ל-PDF שמוכן לזיהוי. PDF יחיד מועבר כמו שהוא; תמונות משופרות ומאוחדות.
export async function preparePdfForOmr(files, workDir) {
  const pdfs = files.filter(f => f.kind === 'pdf');
  const images = files.filter(f => f.kind === 'image');
  if (pdfs.length && images.length) throw new Error('אי אפשר לערבב PDF ותמונות באותה העלאה');
  if (pdfs.length > 1) throw new Error('אפשר להעלות רק PDF אחד בכל פעם');
  if (pdfs.length) return pdfs[0].path;
  if (!images.length) throw new Error('לא נמצאו תמונות');
  const doc = await PDFDocument.create();
  for (const f of images) {
    const { buf, width, height } = await enhanceImage(f.path);
    const png = await doc.embedPng(buf);
    // גודל עמוד כך שה-DPI האפקטיבי יהיה כ-300 (נקודה = 1/72 אינץ')
    const pw = width * 72 / 300, ph = height * 72 / 300;
    const page = doc.addPage([pw, ph]);
    page.drawImage(png, { x: 0, y: 0, width: pw, height: ph });
  }
  const out = path.join(workDir, 'input.pdf');
  fs.writeFileSync(out, await doc.save());
  return out;
}
