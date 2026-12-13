// בדיקות: פורמט קטע, MusicXML, צינור פענוח עם מודל מדומה, פונקציית ה-API מול Gemini מדומה, ופילוח תמונה סינתטית.
import assert from 'node:assert/strict';
import http from 'node:http';
import { JSDOM } from 'jsdom';
globalThis.DOMParser = new JSDOM('').window.DOMParser;
import { createServer } from '../dev-server.js';
import { parsePitch, validatePiece, fromPiece, normalizePiece } from '../public/js/piece.js';
import { parseMusicXMLToPiece } from '../public/js/musicxml.js';
import { transcribePage, checkSystem, apiTranscriber } from '../public/js/pipeline.js';
import { analyzePage } from '../public/js/imaging.js';

let pass = 0;
const t = async (name, fn) => { try { await fn(); pass++; console.log('✓', name); } catch (e) { console.error('✗', name, '\n', e); process.exitCode = 1; } };

await t('parsePitch', () => {
  assert.equal(parsePitch('C4').midi, 60); assert.equal(parsePitch('F#3').midi, 54); assert.equal(parsePitch('Bb4').midi, 70);
  assert.equal(parsePitch('Ebb4').alter, -2); assert.equal(parsePitch('x'), null);
});

const good = bars => ({ key: { flats: 2 }, time: [4, 4], tempo: 100, voices: [{ clef: 'treble', bars }, { clef: 'bass', bars }] });
const bar = (...d) => ({ ev: d.map((x, i) => ({ p: 'C4', d: x, l: 'la' + i })) });

await t('validatePiece + fromPiece (multirest, ties, accidentals)', () => {
  const p = normalizePiece({ title: 'x', time: [4, 4], keyFlats: 2, voices: [{ clef: 'treble', bars: [
    { multirest: 3, ev: [] }, { ev: [{ p: 'Bb4', d: 2, tie: true }, { p: 'Bb4', d: 2 }] }, { ev: [{ p: 'F4', d: 1 }, { p: 'F#4', d: 1 }, { p: 'F4', d: 2 }] }] }] });
  assert.equal(validatePiece(p).length, 0);
  const s = fromPiece(p);
  assert.equal(s.total, 20); assert.equal(s.measures[0].mr, 3);
  const pl = s.tracks[0].play; assert.equal(pl.length, 4); assert.equal(pl[0].dur, 4); assert.equal(pl[0].midi, 70);
  const f = s.tracks[0].notes.filter(n => n.step === 'F');
  assert.equal(f[1].alter, 1); assert.equal(f[1].showAcc, true); assert.equal(f[2].alter, 0); assert.equal(f[2].showAcc, true);
  p.voices[0].bars[1].ev[0].d = 1; assert.equal(validatePiece(p).length, 1);
});

await t('אנקרוזה חוקית לעומת תיבה ראשונה שגויה', () => {
  const mk = (a, z) => ({ time: [4, 4], voices: [{ bars: [bar(...a), bar(1, 1, 1, 1), bar(...z)] }] });
  assert.equal(validatePiece(mk([1], [1, 1, 1])).length, 0);
  assert.equal(validatePiece(mk([1, 1, 0.5], [1, 1, 1, 1])).length, 1);
});

await t('MusicXML → piece', () => {
  const xml = `<?xml version="1.0"?><score-partwise><part-list><score-part id="P1"/></part-list><part id="P1"><measure number="1"><attributes><divisions>1</divisions><key><fifths>-1</fifths></key><time><beats>3</beats><beat-type>4</beat-type></time><clef><sign>G</sign><line>2</line></clef></attributes>
  <note><pitch><step>D</step><octave>4</octave></pitch><duration>2</duration><lyric><text>la</text></lyric></note><note><pitch><step>E</step><octave>4</octave></pitch><duration>1</duration></note></measure>
  <measure number="2"><note><rest/><duration>3</duration></note></measure></part></score-partwise>`;
  const p = parseMusicXMLToPiece(xml, 'T');
  assert.equal(p.time[0], 3); assert.equal(p.keyFlats, 1); assert.equal(p.voices[0].bars.length, 2);
  assert.equal(validatePiece(p).length, 0);
});

await t('checkSystem מזהה סכום שגוי וחוסר התאמה בין קולות', () => {
  const f = good([bar(1, 1, 1, 1), bar(1, 1, 1)]);
  f.voices[1] = { ...f.voices[1], bars: f.voices[1].bars.slice(0, 1) };
  const iss = checkSystem(f, [4, 4]);
  assert.ok(iss.length >= 2, JSON.stringify(iss));
});

await t('pipeline: ניסיון חוזר עם משוב, איחוד מערכות, מנוחה מרובת תיבות', async () => {
  let calls = 0; const seen = [];
  const mock = async (img, ctx) => {
    calls++; seen.push(ctx);
    if (img === 'S1') return { data: { key: { flats: 2 }, time: [4, 4], tempo: 115, voices: [
      { clef: 'treble', bars: [{ multirest: 10, ev: [] }, bar(1, 1, 1, 1)] }, { clef: 'bass', bars: [{ multirest: 10, ev: [] }, bar(1, 1, 1, 1)] }] } };
    // מערכת 2: ניסיון ראשון שגוי (תיבה קצרה), שני נכון
    const bars = calls < 3 ? [bar(1, 1, 1), bar(2, 2)] : [bar(1, 1, 1, 1), bar(2, 2)];
    return { data: { voices: [{ clef: 'treble', bars }, { clef: 'bass', bars }] } };
  };
  const { piece, report } = await transcribePage(mock, [{ image: 'S1', voices: 2 }, { image: 'S2', voices: 2 }]);
  assert.equal(piece.voices.length, 2); assert.equal(piece.keyFlats, 2); assert.equal(piece.tempo, 115);
  assert.equal(piece.voices[0].bars.length, 4); assert.equal(piece.voices[0].bars[0].multirest, 10);
  assert.equal(report[1].attempts, 2); assert.equal(report[1].issues.length, 0);
  assert.ok(seen.some(c => c.feedback && /סכום/.test(c.feedback)), 'המשוב הועבר למודל');
  assert.equal(validatePiece(piece).length, 0);
});

await t('pipeline: בוחר את הניסיון הטוב ביותר כשכולם שגויים', async () => {
  let n = 0;
  const mock = async () => ({ data: { time: [4, 4], voices: [{ bars: n++ === 0 ? [bar(1), bar(1)] : [bar(1, 1, 1, 1), bar(1)] }] } });
  const { report } = await transcribePage(mock, [{ image: 'x', voices: 1 }]);
  assert.equal(report[0].issues.length, 1);
});

await t('API: /api/transcribe מול Gemini מדומה (גיבוי בין מודלים, 429, BYOK)', async () => {
  const hits = [];
  const fake = http.createServer((req, res) => {
    let b = ''; req.on('data', c => b += c); req.on('end', () => {
      hits.push(req.url);
      if (req.url.includes('gemini-2.5-pro')) { res.writeHead(429); return res.end('quota'); }
      const body = JSON.parse(b);
      assert.equal(body.generationConfig.responseMimeType, 'application/json');
      assert.ok(body.contents[0].parts[0].inline_data.data);
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify({ voices: [{ bars: [{ ev: [{ p: 'C4', d: 4 }] }] }] }) }] } }] }));
    });
  });
  await new Promise(r => fake.listen(0, r));
  process.env.GEMINI_BASE = 'http://127.0.0.1:' + fake.address().port;
  process.env.GEMINI_MODELS = 'gemini-2.5-pro,gemini-2.5-flash';
  delete process.env.GEMINI_API_KEY;
  const app = createServer(); await new Promise(r => app.listen(0, r));
  const base = 'http://127.0.0.1:' + app.address().port;
  const img = Buffer.alloc(500, 1).toString('base64');
  let r = await fetch(base + '/api/transcribe', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ image: img, ctx: { voices: 1 } }) });
  assert.equal(r.status, 400); assert.equal((await r.json()).code, 'nokey');
  const tr = apiTranscriber({ base, geminiKey: 'k' });
  const out = await tr(img, { voices: 1, first: true });
  assert.equal(out.model, 'gemini-2.5-flash'); assert.equal(out.data.voices[0].bars[0].ev[0].p, 'C4');
  assert.ok(hits[0].includes('pro') && hits.at(-1).includes('flash'));
  r = await fetch(base + '/api/health'); assert.equal((await r.json()).ok, true);
  r = await fetch(base + '/'); assert.equal(r.status, 200);
  app.close(); fake.close();
});

await t('פילוח תמונה סינתטית: 2 מערכות × 3 חמשות', () => {
  const W = 900, H = 900, g = new Uint8ClampedArray(W * H).fill(235), sp = 10;
  const stave = (top) => { for (let k = 0; k < 5; k++) for (let x = 60; x < 860; x++) { g[(top + k * sp) * W + x] = 30; g[(top + k * sp + 1) * W + x] = 60; } };
  const tops = [80, 190, 300, 500, 610, 720];
  tops.forEach(stave);
  [[80, 300 + 4 * sp], [500, 720 + 4 * sp]].forEach(([a, b]) => { for (let y = a; y <= b + 1; y++) for (let x = 58; x < 61; x++) g[y * W + x] = 20; });
  const r = analyzePage(g, W, H, { crop: false });
  assert.equal(r.staves.length, 6, 'חמשות: ' + r.staves.length);
  assert.equal(r.systems.length, 2); assert.equal(r.systems[0].voices, 3);
});

console.log(`\n${pass} בדיקות עברו`);
