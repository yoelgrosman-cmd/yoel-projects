import sharp from 'sharp';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public', 'icons');
fs.mkdirSync(dir, { recursive: true });
const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><rect width="512" height="512" fill="#1B2A4A"/>
<g stroke="#F4F1EA" stroke-width="8" opacity=".55">${[0, 1, 2, 3, 4].map(i => `<line x1="70" x2="442" y1="${170 + i * 40}" y2="${170 + i * 40}"/>`).join('')}</g>
<g fill="#F4F1EA"><ellipse cx="190" cy="310" rx="46" ry="33" transform="rotate(-20 190 310)"/><ellipse cx="338" cy="250" rx="46" ry="33" transform="rotate(-20 338 250)"/>
<rect x="226" y="120" width="12" height="190"/><rect x="374" y="60" width="12" height="190"/><polygon points="226,120 386,60 386,100 226,160"/></g></svg>`;
fs.writeFileSync(path.join(dir, 'icon.svg'), svg);
await sharp(Buffer.from(svg)).resize(192, 192).png().toFile(path.join(dir, 'icon-192.png'));
await sharp(Buffer.from(svg)).resize(512, 512).png().toFile(path.join(dir, 'icon-512.png'));
console.log('icons ok');
