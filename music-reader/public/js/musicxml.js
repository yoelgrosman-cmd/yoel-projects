// ניתוח MusicXML (score-partwise) למבנה פנימי: קולות, תיבות, תווים, מילים.
export const STEP_IDX = { C: 0, D: 1, E: 2, F: 3, G: 4, A: 5, B: 6 };
export const STEP_SEMI = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const EPS = 1e-6;

export function mkNote(step, oct, alter, beat, dur) {
  return { step, oct, alter, beat, dur, midi: (oct + 1) * 12 + STEP_SEMI[step] + alter, d: oct * 7 + STEP_IDX[step] };
}

/**
 * מחזיר: { title, bpm, measures:[{start,len,beats,beatType,fifths,number}], tracks:[{name,partId,clef,notes,lyrics:boolean}],
 *          total, suspect:[{track,measure}], confidence }
 */
export function parseMusicXML(text) {
  const doc = new DOMParser().parseFromString(text, 'application/xml');
  if (doc.querySelector('parsererror')) throw new Error('הקובץ אינו XML תקין');
  const root = doc.documentElement;
  if (!root || root.tagName !== 'score-partwise') throw new Error('נתמך רק MusicXML מסוג score-partwise');

  const partNames = {};
  doc.querySelectorAll('part-list > score-part').forEach(sp => {
    partNames[sp.getAttribute('id')] = (sp.querySelector('part-name')?.textContent || '').trim();
  });
  const title = (doc.querySelector('work > work-title')?.textContent || doc.querySelector('movement-title')?.textContent || '').trim();

  let tempo = null;
  let measures = null;                 // נקבע לפי החלק הראשון
  const tracks = [];

  const parts = [...root.children].filter(e => e.tagName === 'part');
  parts.forEach((part, pIdx) => {
    const pid = part.getAttribute('id');
    const tmap = new Map();
    let divisions = 1, cursor = 0, lastStart = 0;
    let beats = 4, beatType = 4, fifths = 0;
    const clefs = {};
    const mlist = [];
    const getTrack = (staff, voice) => {
      const k = staff + '|' + voice;
      if (!tmap.has(k)) tmap.set(k, { partId: pid, staff, voice, notes: [], clef: clefs[staff] || (staff === '2' ? 'F' : 'G'), hasLyrics: false });
      return tmap.get(k);
    };
    const measEls = [...part.children].filter(e => e.tagName === 'measure');
    measEls.forEach((m, mi) => {
      const mStart = cursor;
      let maxCur = cursor;
      for (const el of m.children) {
        const tag = el.tagName;
        if (tag === 'attributes') {
          const dv = el.querySelector('divisions'); if (dv) divisions = +dv.textContent || divisions;
          const b = el.querySelector('time > beats'), bt = el.querySelector('time > beat-type');
          if (b && bt) { beats = parseInt(b.textContent) || beats; beatType = +bt.textContent || beatType; }
          const f = el.querySelector('key > fifths'); if (f) fifths = +f.textContent || 0;
          el.querySelectorAll('clef').forEach(c => {
            const num = c.getAttribute('number') || '1';
            const sign = c.querySelector('sign')?.textContent;
            clefs[num] = sign === 'F' ? 'F' : 'G';
          });
        } else if (tag === 'direction' || tag === 'sound') {
          const s = tag === 'sound' ? el : el.querySelector('sound[tempo]');
          const t = s && s.getAttribute('tempo');
          if (t && tempo == null) tempo = +t;
        } else if (tag === 'backup') {
          cursor -= (+el.querySelector('duration').textContent || 0) / divisions;
        } else if (tag === 'forward') {
          cursor += (+el.querySelector('duration').textContent || 0) / divisions;
        } else if (tag === 'note') {
          if (el.querySelector('grace')) continue;
          const isChord = !!el.querySelector('chord');
          const dur = (+(el.querySelector('duration')?.textContent || 0)) / divisions;
          const staff = el.querySelector('staff')?.textContent || '1';
          const voice = el.querySelector('voice')?.textContent || '1';
          const tr = getTrack(staff, voice);
          tr.clef = clefs[staff] || tr.clef;
          const start = isChord ? lastStart : cursor;
          if (el.querySelector('rest')) {
            if (!isChord) tr.notes.push({ rest: true, beat: start, dur });
          } else {
            const p = el.querySelector('pitch');
            if (p) {
              const step = p.querySelector('step').textContent;
              const oct = +p.querySelector('octave').textContent;
              const alter = Math.round(+(p.querySelector('alter')?.textContent || 0));
              const n = mkNote(step, oct, alter, start, dur);
              const ly = el.querySelector('lyric');
              if (ly) {
                const tx = ly.querySelector('text')?.textContent;
                if (tx) { n.lyric = tx; n.syl = ly.querySelector('syllabic')?.textContent || 'single'; tr.hasLyrics = true; }
              }
              const tieStop = el.querySelector('tie[type="stop"]');
              let prev = null;
              if (tieStop) for (let i = tr.notes.length - 1; i >= 0 && i >= tr.notes.length - 6; i--) {
                const x = tr.notes[i];
                if (!x.rest && x.midi === n.midi && Math.abs(x.beat + x.dur - start) < 1e-5) { prev = x; break; }
              }
              if (prev) { prev.dur += dur; prev.tied = true; } else tr.notes.push(n);
            }
          }
          if (!isChord) { lastStart = cursor; cursor += dur; }
        }
        if (cursor > maxCur) maxCur = cursor;
      }
      cursor = maxCur;
      mlist.push({ start: mStart, len: maxCur - mStart, beats, beatType, fifths, number: m.getAttribute('number') || String(mi + 1), implicit: m.getAttribute('implicit') === 'yes' });
    });
    if (pIdx === 0) measures = mlist;
    const list = [...tmap.values()].filter(t => t.notes.some(n => !n.rest));
    list.sort((a, b) => (+a.staff - +b.staff) || (+a.voice - +b.voice));
    list.forEach(t => {
      let name = partNames[pid] || '';
      if (list.length > 1 || !name) {
        const label = list.length > 1 ? ` (${t.voice})` : '';
        name = (name || `קול ${tracks.length + 1}`) + label;
      }
      t.notes.sort((a, b) => a.beat - b.beat);
      tracks.push({ name, partId: pid, clef: t.clef, notes: t.notes, hasLyrics: t.hasLyrics });
    });
  });
  if (!tracks.length) throw new Error('לא נמצאו תווים בקובץ');
  if (!measures || !measures.length) throw new Error('לא נמצאו תיבות בקובץ');

  // אורך כל תיבה מהחלק הראשון: הקצה הימני של התיבה האחרונה = סוף הקטע הארוך ביותר
  let total = 0;
  tracks.forEach(t => t.notes.forEach(n => { total = Math.max(total, n.beat + n.dur); }));
  const last = measures[measures.length - 1];
  if (last.start + last.len < total - EPS) last.len = total - last.start;
  total = Math.max(total, last.start + last.len);

  // תיבות חסרות/פגומות: משך הצלילים בתיבה (לפי קול) מול המשקל
  const suspect = [];
  tracks.forEach((t, ti) => {
    measures.forEach((m, mi) => {
      const inM = t.notes.filter(n => n.beat >= m.start - EPS && n.beat < m.start + m.len - EPS);
      if (!inM.length) return;
      const expected = m.beats * 4 / m.beatType;
      const sum = inM.reduce((s, n) => s + n.dur, 0);
      const edge = mi === 0 || mi === measures.length - 1;
      const bad = sum > expected + 0.02 || (!edge && sum < expected - 0.02 && !m.implicit);
      if (bad) suspect.push({ track: ti, measure: mi });
    });
  });
  const cells = Math.max(1, tracks.length * measures.length);
  const confidence = Math.max(0, 1 - suspect.length / cells);

  const clickEvery = (measures[0].beatType === 8 && measures[0].beats % 3 === 0) ? 1.5 : 4 / measures[0].beatType;
  return { title, bpm: Math.round(tempo || 80), measures, tracks, total, suspect, confidence, clickEvery };
}

// MXL = zip. בשרת מפענחים; אם חסר, נסה כאן עם DecompressionStream (חלק מהדפדפנים)
export async function textFromFile(file) {
  const name = (file.name || '').toLowerCase();
  if (name.endsWith('.mxl')) throw new Error('קבצי MXL יש להעלות דרך הספרייה (הפענוח נעשה בשרת)');
  return await file.text();
}
