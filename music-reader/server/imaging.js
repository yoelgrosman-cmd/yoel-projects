// שיפור תמונות של דפי תווים לפני זיהוי: יישור, ניקוי צללים וניגודיות, ואיחוד ל-PDF אחד.
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { PDFDocument } from 'pdf-lib';

const TARGET_LONG = 3600;   // פיקסלים לצלע הארוכה: מספיק לפירוט תווים, לא כבד מדי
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

// הסרת צללים: מחלקים כל פיקסל בטשטוש גדול של התמונה (שיטת "רקע מנורמל")
export async function flatten(buf, w, h) {
  const bg = await sharp(buf, { raw: { width: w, height: h, channels: 1 } })
    .blur(Math.max(20, Math.round(w / 90))).raw().toBuffer();
  const out = Buffer.allocUnsafe(buf.length);
  for (let i = 0; i < buf.length; i++) {
    const v = (buf[i] * 245) / (bg[i] + 1);
    out[i] = v > 255 ? 255 : v;
  }
  return out;
}

export async function enhanceImage(file) {
  let img = sharp(file, { failOn: 'none' }).rotate().grayscale();   // rotate() מיישר לפי EXIF
  const meta = await img.metadata();
  const rotated = meta.orientation && meta.orientation >= 5;       // הצלע האמיתית אחרי סיבוב EXIF
  const rw = rotated ? meta.height : meta.width, rh = rotated ? meta.width : meta.height;
  const long = Math.max(rw, rh);
  const scale = long > TARGET_LONG ? TARGET_LONG / long : (long < MIN_LONG ? MIN_LONG / long : 1);
  if (scale !== 1) img = img.resize({ width: Math.round(rw * scale), height: Math.round(rh * scale), kernel: 'lanczos3' });
  const { data, info } = await img.raw().toBuffer({ resolveWithObject: true });
  let { width: w, height: h } = info;
  let g = await flatten(data, w, h);
  // הטיה: מחשבים על גרסה מוקטנת
  const small = await sharp(g, { raw: { width: w, height: h, channels: 1 } })
    .resize({ width: Math.min(900, w) }).raw().toBuffer({ resolveWithObject: true });
  const angle = estimateSkew(small.data, small.info.width, small.info.height);
  let pipeline = sharp(g, { raw: { width: w, height: h, channels: 1 } });
  if (angle) pipeline = pipeline.rotate(angle, { background: '#ffffff' });
  const png = await pipeline.normalise().sharpen({ sigma: 1 }).png({ compressionLevel: 6 }).toBuffer({ resolveWithObject: true });
  return { buf: png.data, width: png.info.width, height: png.info.height, angle };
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
