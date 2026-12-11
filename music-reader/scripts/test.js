// בדיקת קצה-לקצה של השרת: MusicXML, MXL, צילום (עם מנוע זיהוי מדומה), שגיאות, עריכה ומחיקה.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import AdmZip from 'adm-zip';
import sharp from 'sharp';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mr-test-'));
const sample = fs.readFileSync(path.join(root, 'public/samples/ode-to-joy.musicxml'));

// מנוע זיהוי מדומה: מקבל את אותם פרמטרים כמו Audiveris וכותב MXL לתיקיית הפלט
const fake = path.join(tmp, 'fake-audiveris.sh');
fs.writeFileSync(fake, `#!/bin/sh
out=""; while [ $# -gt 0 ]; do case "$1" in -output) out="$2"; shift 2;; *) shift;; esac; done
[ -n "$FAKE_FAIL" ] && { echo "boom" >&2; exit 3; }
node -e "
const AdmZip=require('${path.join(root, 'node_modules/adm-zip')}');
const z=new AdmZip(); z.addFile('META-INF/container.xml',Buffer.from('<container><rootfiles><rootfile full-path=\\"s.xml\\"/></rootfiles></container>'));
z.addFile('s.xml',require('fs').readFileSync('${path.join(root, 'public/samples/ode-to-joy.musicxml')}'));
z.writeZip(process.argv[1]+'/book.mxl');" "$out"
`);
fs.chmodSync(fake, 0o755);

const PORT = 3900 + Math.floor(Math.random() * 90);
const srv = spawn('node', ['server/index.js'], { cwd: root, env: { ...process.env, PORT, DATA_DIR: path.join(tmp, 'data'), AUDIVERIS_CMD: fake, OMR_TIMEOUT_MIN: '1' }, stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise(r => srv.stdout.on('data', d => String(d).includes('רץ על') && r()));
const base = `http://localhost:${PORT}`;
let pass = 0;
const ok = (name) => { pass++; console.log('✓', name); };

async function upload(files, title) {
  const fd = new FormData();
  if (title) fd.append('title', title);
  for (const [name, buf, type] of files) fd.append('files', new Blob([buf], { type }), name);
  const r = await fetch(base + '/api/pieces', { method: 'POST', body: fd });
  return { status: r.status, body: await r.json() };
}
async function waitDone(id, ms = 60000) {
  const t0 = Date.now();
  for (;;) {
    const m = await (await fetch(`${base}/api/pieces/${id}`)).json();
    if (m.status === 'ready' || m.status === 'error') return m;
    if (Date.now() - t0 > ms) throw new Error('timeout ' + m.stage);
    await new Promise(r => setTimeout(r, 300));
  }
}

try {
  const cfg = await (await fetch(base + '/api/config')).json();
  assert.equal(cfg.omr, true); ok('config: omr זמין');

  // 1. MusicXML
  let r = await upload([['a.musicxml', sample, 'application/xml']], 'אודה');
  assert.equal(r.status, 201);
  let m = await waitDone(r.body.id);
  assert.equal(m.status, 'ready'); assert.equal(m.report.parts, 4); assert.equal(m.report.measures, 32);
  const xml = await (await fetch(`${base}/api/pieces/${m.id}/score`)).text();
  assert.ok(xml.includes('score-partwise')); ok('העלאת MusicXML');

  // 2. MXL
  const z = new AdmZip(); z.addFile('x.xml', sample);
  r = await upload([['b.mxl', z.toBuffer(), 'application/octet-stream']]);
  m = await waitDone(r.body.id); assert.equal(m.status, 'ready'); assert.equal(m.title, 'b'); ok('העלאת MXL (פענוח zip)');

  // 3. תמונה מצולמת (מוטה) → עיבוד תמונה → PDF → "זיהוי"
  let lines = '';
  for (let s = 0; s < 5; s++) for (let k = 0; k < 5; k++) lines += `<line x1="0" x2="1600" y1="${150 + s * 160 + k * 12}" y2="${150 + s * 160 + k * 12}" stroke="#222" stroke-width="2"/>`;
  const img = await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="1100"><rect width="100%" height="100%" fill="#fff"/>${lines}</svg>`)).rotate(2.5, { background: '#ccc' }).jpeg().toBuffer();
  r = await upload([['p1.jpg', img, 'image/jpeg'], ['p2.jpg', img, 'image/jpeg']], 'צילום');
  assert.equal(r.status, 201);
  m = await waitDone(r.body.id, 90000);
  assert.equal(m.status, 'ready', m.error); assert.equal(m.pages, 2); ok('צילום ← שיפור תמונה ← PDF ← זיהוי ← ציון');
  const pg = await fetch(`${base}/api/pieces/${m.id}/pages/0`); assert.equal(pg.status, 200); ok('שמירת עמוד מקורי');

  // 4. ערבוב סוגים נדחה
  r = await upload([['p1.jpg', img, 'image/jpeg'], ['a.xml', sample, 'text/xml']]);
  assert.equal(r.status, 400); ok('ערבוב תמונה+XML נדחה');

  // 5. קובץ XML פגום → שגיאה ברורה
  r = await upload([['bad.xml', Buffer.from('<hello/>'), 'text/xml']]);
  m = await waitDone(r.body.id); assert.equal(m.status, 'error'); ok('XML ללא תווים → שגיאה');

  // 6. עריכה, רשימה, מחיקה
  const list = await (await fetch(base + '/api/pieces')).json(); assert.ok(list.length >= 4);
  const pr = await fetch(`${base}/api/pieces/${list[0].id}`, { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ title: 'שם חדש', voiceNames: ['א', 'ב', 'ג', 'ד'], status: 'hacked' }) });
  const pm = await pr.json(); assert.equal(pm.title, 'שם חדש'); assert.notEqual(pm.status, 'hacked'); assert.deepEqual(pm.voiceNames, ['א', 'ב', 'ג', 'ד']); ok('עריכת שם וקולות (שדות מוגנים)');
  const dl = await fetch(`${base}/api/pieces/${list[0].id}`, { method: 'DELETE' }); assert.equal(dl.status, 200);
  assert.equal((await fetch(`${base}/api/pieces/${list[0].id}`)).status, 404); ok('מחיקה');
  assert.equal((await fetch(`${base}/api/pieces/..%2f..%2fetc`)).status, 404); ok('הגנה מפני path traversal');
  assert.equal((await fetch(`${base}/api/pieces/not-a-real-id-xx/pages/0`)).status, 404);
  // 7. CORS לאפליקציית האנדרואיד + קוד גישה
  const pre = await fetch(base + '/api/pieces', { method: 'OPTIONS', headers: { origin: 'http://localhost', 'access-control-request-method': 'POST' } });
  assert.equal(pre.status, 204); assert.equal(pre.headers.get('access-control-allow-origin'), 'http://localhost');
  const evil = await fetch(base + '/api/config', { headers: { origin: 'http://evil.example' } });
  assert.equal(evil.headers.get('access-control-allow-origin'), null); ok('CORS רק למקור של האפליקציה');
  const PORT2 = PORT + 100;
  const srv2 = spawn('node', ['server/index.js'], { cwd: root, env: { ...process.env, PORT: PORT2, DATA_DIR: path.join(tmp, 'data2'), ACCESS_CODE: '4321', HOST: '127.0.0.1' }, stdio: ['ignore', 'pipe', 'inherit'] });
  await new Promise(r => srv2.stdout.on('data', d => String(d).includes('רץ על') && r()));
  try {
    const b2 = `http://127.0.0.1:${PORT2}`;
    assert.equal((await fetch(b2 + '/api/pieces')).status, 401);
    assert.equal((await fetch(b2 + '/api/pieces', { headers: { 'x-access-code': 'wrong' } })).status, 401);
    assert.equal((await fetch(b2 + '/api/pieces', { headers: { 'x-access-code': '4321' } })).status, 200);
    assert.equal((await (await fetch(b2 + '/api/config')).json()).needsCode, true); ok('קוד גישה');
  } finally { srv2.kill(); }
  console.log(`\nכל ${pass} הבדיקות עברו`);
} catch (e) {
  console.error('✗ נכשל:', e); process.exitCode = 1;
} finally {
  srv.kill(); fs.rmSync(tmp, { recursive: true, force: true });
}
