// מעתיק ספריות צד-שלישי לתיקיית public/vendor (בלי שלב בנייה)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = path.join(root, 'public', 'vendor');
fs.mkdirSync(out, { recursive: true });
const cp = (from, to) => fs.copyFileSync(path.join(root, 'node_modules', from), path.join(out, to));
cp('fflate/esm/browser.js', 'fflate.mjs');
cp('pdfjs-dist/build/pdf.min.mjs', 'pdf.min.mjs');
cp('pdfjs-dist/build/pdf.worker.min.mjs', 'pdf.worker.min.mjs');
console.log('vendor ready');
