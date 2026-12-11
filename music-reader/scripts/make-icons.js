import sharp from 'sharp';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public', 'icons');
const svg = fs.readFileSync(path.join(dir, 'icon.svg'));
await sharp(svg).resize(192, 192).png().toFile(path.join(dir, 'icon-192.png'));
await sharp(svg).resize(512, 512).png().toFile(path.join(dir, 'icon-512.png'));
// maskable: האייקון בתוך 80% מרכזיים על רקע מלא
const inner = await sharp(svg).resize(400, 400).png().toBuffer();
await sharp({ create: { width: 512, height: 512, channels: 4, background: '#14161c' } })
  .composite([{ input: inner, gravity: 'center' }]).png().toFile(path.join(dir, 'icon-maskable-512.png'));
console.log('אייקונים נוצרו');
