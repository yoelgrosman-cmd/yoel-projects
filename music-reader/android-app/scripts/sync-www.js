// מעתיק את הממשק (../public) לתיקיית www של האפליקציה. בלי service worker ובלי קבצי PWA.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url));
const src = path.join(here, '..', '..', 'public'), dst = path.join(here, '..', 'www');
fs.rmSync(dst, { recursive: true, force: true });
fs.cpSync(src, dst, { recursive: true, filter: p => !/[\\/](sw\.js|manifest\.webmanifest)$/.test(p) });
let html = fs.readFileSync(path.join(dst, 'index.html'), 'utf8')
  .replace(/<link rel="manifest"[^>]*>\n?/, '');
fs.writeFileSync(path.join(dst, 'index.html'), html);
console.log('www מוכן מ-', src);
