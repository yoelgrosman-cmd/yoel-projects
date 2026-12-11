// יוצר את אייקוני האפליקציה בכל הצפיפויות מ-../public/icons/icon.svg
import sharp from 'sharp';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url));
const svg = fs.readFileSync(path.join(here, '..', '..', 'public', 'icons', 'icon.svg'));
const res = path.join(here, '..', 'android', 'app', 'src', 'main', 'res');
const dens = { mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 };
for (const [d, k] of Object.entries(dens)) {
  const dir = path.join(res, 'mipmap-' + d);
  const s = Math.round(48 * k), f = Math.round(108 * k);
  await sharp(svg).resize(s, s).png().toFile(path.join(dir, 'ic_launcher.png'));
  const circle = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${s}" height="${s}"><circle cx="${s / 2}" cy="${s / 2}" r="${s / 2}" fill="#fff"/></svg>`);
  await sharp(svg).resize(s, s).composite([{ input: circle, blend: 'dest-in' }]).png().toFile(path.join(dir, 'ic_launcher_round.png'));
  const inner = await sharp(svg).resize(Math.round(f * 0.62), Math.round(f * 0.62)).png().toBuffer();
  await sharp({ create: { width: f, height: f, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } }).composite([{ input: inner, gravity: 'center' }]).png().toFile(path.join(dir, 'ic_launcher_foreground.png'));
}
fs.writeFileSync(path.join(res, 'values', 'ic_launcher_background.xml'), `<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">#14161C</color>\n</resources>\n`);
console.log('אייקוני אנדרואיד נוצרו');
