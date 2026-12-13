// ייבוא MusicXML (score-partwise, גם .mxl) לפורמט הקטע.
import { pitchString, computeLines, STEP_IDX } from './piece.js';
const EPS = 1e-4;
const r3 = x => Math.round(x * 1000) / 1000;

export function parseMusicXMLToPiece(text, fallbackTitle = '') {
  const doc = new DOMParser().parseFromString(text, 'application/xml');
  if (doc.querySelector('parsererror')) throw new Error('הקובץ אינו XML תקין');
  const root = doc.documentElement;
  if (!root || root.tagName !== 'score-partwise') throw new Error('נתמך רק MusicXML מסוג score-partwise');
  const partNames = {};
  doc.querySelectorAll('part-list > score-part').forEach(sp => { partNames[sp.getAttribute('id')] = (sp.querySelector('part-name')?.textContent || '').trim(); });
  const title = (doc.querySelector('work > work-title')?.textContent || doc.querySelector('movement-title')?.textContent || fallbackTitle || '').trim();
  const composer = (doc.querySelector('creator[type="composer"]')?.textContent || '').trim();

  let tempo = null, measures = null, fifths0 = null, time0 = null;
  const raw = [];                                          // {name, clef, notes[]}
  [...root.children].filter(e => e.tagName === 'part').forEach((part, pIdx) => {
    const pid = part.getAttribute('id');
    const tmap = new Map();
    let divisions = 1, cursor = 0, lastStart = 0, beats = 4, beatType = 4, fifths = 0;
    const clefs = {}, octs = {}, mlist = [];
    const getTrack = (staff, voice) => {
      const k = staff + '|' + voice;
      if (!tmap.has(k)) tmap.set(k, { staff, voice, notes: [] });
      return tmap.get(k);
    };
    [...part.children].filter(e => e.tagName === 'measure').forEach((m, mi) => {
      const mStart = cursor; let maxCur = cursor;
      for (const el of m.children) {
        const tag = el.tagName;
        if (tag === 'attributes') {
          const dv = el.querySelector('divisions'); if (dv) divisions = +dv.textContent || divisions;
          const b = el.querySelector('time > beats'), bt = el.querySelector('time > beat-type');
          if (b && bt) { beats = parseInt(b.textContent) || beats; beatType = +bt.textContent || beatType; }
          const f = el.querySelector('key > fifths'); if (f) fifths = +f.textContent || 0;
          el.querySelectorAll('clef').forEach(c => {
            const num = c.getAttribute('number') || '1';
            clefs[num] = c.querySelector('sign')?.textContent === 'F' ? 'bass' : 'treble';
            octs[num] = +(c.querySelector('clef-octave-change')?.textContent || 0);
          });
        } else if (tag === 'direction' || tag === 'sound') {
          const s = tag === 'sound' ? el : el.querySelector('sound[tempo]');
          const t = s && s.getAttribute('tempo'); if (t && tempo == null) tempo = +t;
        } else if (tag === 'backup') cursor -= (+el.querySelector('duration').textContent || 0) / divisions;
        else if (tag === 'forward') cursor += (+el.querySelector('duration').textContent || 0) / divisions;
        else if (tag === 'note') {
          if (el.querySelector('grace')) continue;
          const isChord = !!el.querySelector('chord');
          const dur = (+(el.querySelector('duration')?.textContent || 0)) / divisions;
          const staff = el.querySelector('staff')?.textContent || '1';
          const voice = el.querySelector('voice')?.textContent || '1';
          const tr = getTrack(staff, voice);
          tr.clef = clefs[staff] || (staff === '2' ? 'bass' : 'treble');
          if (octs[staff] === -1 && tr.clef === 'treble') tr.clef = 'treble8';
          const start = isChord ? lastStart : cursor;
          if (isChord) { /* אקורד: משאירים רק את הצליל הראשון בכל קול */ }
          else if (el.querySelector('rest')) tr.notes.push({ rest: true, beat: start, dur });
          else {
            const p = el.querySelector('pitch');
            if (p) {
              const step = p.querySelector('step').textContent, oct = +p.querySelector('octave').textContent;
              const alter = Math.round(+(p.querySelector('alter')?.textContent || 0));
              const n = { p: pitchString(step, alter, oct), beat: start, dur };
              const ly = el.querySelector('lyric > text')?.textContent;
              if (ly) { n.lyric = ly; const sy = el.querySelector('lyric > syllabic')?.textContent; n.we = !(sy === 'begin' || sy === 'middle'); }
              if (el.querySelector('tie[type="start"]')) n.tie = true;
              tr.notes.push(n);
            }
          }
          if (!isChord) { lastStart = cursor; cursor += dur; }
        }
        if (cursor > maxCur) maxCur = cursor;
      }
      cursor = maxCur;
      mlist.push({ start: mStart, len: maxCur - mStart, beats, beatType, fifths, number: m.getAttribute('number') || String(mi + 1) });
    });
    if (pIdx === 0) { measures = mlist; fifths0 = mlist[0]?.fifths ?? 0; time0 = [mlist[0]?.beats ?? 4, mlist[0]?.beatType ?? 4]; }
    const list = [...tmap.values()].filter(t => t.notes.some(n => !n.rest)).sort((a, b) => (+a.staff - +b.staff) || (+a.voice - +b.voice));
    list.forEach(t => {
      let name = partNames[pid] || '';
      if (list.length > 1 || !name) name = (name || 'קול') + (list.length > 1 ? ` (${t.voice})` : '');
      raw.push({ name, clef: t.clef || 'treble', notes: t.notes.sort((a, b) => a.beat - b.beat) });
    });
  });
  if (!raw.length || !measures?.length) throw new Error('לא נמצאו תווים בקובץ');

  const ids = ['T1', 'T2', 'B1', 'B2'];
  const voices = raw.map((t, i) => ({
    id: raw.length <= 4 && raw.length > 1 ? ids[i] : 'V' + (i + 1), nameHe: t.name, short: t.name, clef: t.clef, bars: [],
  }));
  measures.forEach((M, bi) => {
    raw.forEach((t, vi) => {
      const ev = [];
      let cur = M.start;
      const inM = t.notes.filter(n => n.beat < M.start + M.len - EPS && n.beat + n.dur > M.start + EPS);
      for (const n of inM) {
        const s = Math.max(n.beat, M.start), e = Math.min(n.beat + n.dur, M.start + M.len);
        if (s - cur > EPS) ev.push({ p: null, d: r3(s - cur), l: '', he: '' });
        if (s < cur - EPS) continue;
        const crossesOut = n.beat + n.dur > M.start + M.len + EPS;
        const e1 = { p: n.rest ? null : n.p, d: r3(e - s), l: '', he: '' };
        if (n.lyric && n.beat >= M.start - EPS) { e1.he = n.lyric; e1.l = n.lyric; if (n.we) e1.we = true; }
        if (!n.rest && (n.tie || crossesOut)) e1.tie = true;
        ev.push(e1);
        cur = e;
      }
      if (M.start + M.len - cur > EPS) ev.push({ p: null, d: r3(M.start + M.len - cur), l: '', he: '' });
      voices[vi].bars.push({ n: bi + 1, line: 0, ev });
    });
  });
  // תווים שנחתכו בתיבה הבאה מקבלים אותו צליל בקשר (tie) — צליל ההמשך כבר נוצר ע"י חיתוך משכים
  const piece = {
    id: 'mx-' + Math.random().toString(36).slice(2, 7), title, titleHe: title, composer,
    keyFlats: fifths0 < 0 ? -fifths0 : 0, ...(fifths0 > 0 ? { keySharps: fifths0 } : {}), keyName: '', keyNameHe: '',
    time: time0, tempo: Math.round(tempo || 90), lines: [], voices,
  };
  // המשכי צליל שנחתכו: לוודא שבתיבה הבאה אותו צליל (נוצר מהעתק n.p)
  voices.forEach((v, vi) => v.bars.forEach(b => { /* ev.p כבר נכון: המשך נוצר מאותו n.p */ }));
  computeLines(piece);
  piece.voices.forEach(v => v.bars.forEach((b, bi) => { b.line = piece.lines.find(l => bi + 1 >= l.from && bi + 1 <= l.to)?.n || 1; }));
  return piece;
}

// MXL = zip. משתמשים ב-fflate אם נטען, אחרת DecompressionStream פשוט לא מספיק לזיפ — לכן נדרש fflate.
export async function readMusicFile(file) {
  const name = (file.name || '').toLowerCase();
  if (name.endsWith('.mxl')) {
    const { unzipSync, strFromU8 } = await import('/vendor/fflate.mjs');
    const files = unzipSync(new Uint8Array(await file.arrayBuffer()));
    let root = null;
    const c = files['META-INF/container.xml'];
    if (c) { const m = /full-path="([^"]+)"/.exec(strFromU8(c)); if (m) root = m[1]; }
    const key = root && files[root] ? root : Object.keys(files).find(k => /\.(xml|musicxml)$/i.test(k) && !k.startsWith('META-INF'));
    if (!key) throw new Error('קובץ MXL ריק או לא תקין');
    return strFromU8(files[key]);
  }
  return await file.text();
}
