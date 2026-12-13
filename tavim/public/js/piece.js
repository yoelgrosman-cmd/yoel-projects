// פורמט הקטע (JSON) והמרתו למודל פנימי להצגה ולהשמעה.
// הפורמט תואם ל"קולות": voices[] → bars[] → ev[] עם p (צליל או null למנוחה), d (משך ברבעים), he/l (הברה).
export const STEP_IDX = { C: 0, D: 1, E: 2, F: 3, G: 4, A: 5, B: 6 };
export const STEP_SEMI = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
export const SHARP_ORDER = ['F', 'C', 'G', 'D', 'A', 'E', 'B'];
export const FLAT_ORDER = ['B', 'E', 'A', 'D', 'G', 'C', 'F'];
const EPS = 1e-6;

export function parsePitch(p) {
  const m = /^([A-Ga-g])(#{1,2}|b{1,2}|♯|♭)?(-?\d)$/.exec(String(p || '').trim());
  if (!m) return null;
  const step = m[1].toUpperCase();
  const a = m[2] || '';
  const alter = a.startsWith('#') || a === '♯' ? a.length * (a === '♯' ? 1 : 1) : a.startsWith('b') || a === '♭' ? -a.length : 0;
  const oct = +m[3];
  return { step, alter, oct, midi: (oct + 1) * 12 + STEP_SEMI[step] + alter, d: oct * 7 + STEP_IDX[step] };
}
export function pitchString(step, alter, oct) {
  return step + (alter > 0 ? '#'.repeat(alter) : alter < 0 ? 'b'.repeat(-alter) : '') + oct;
}
export function keyFifths(piece) {
  if (piece.keySharps) return piece.keySharps;
  return -(piece.keyFlats || 0);
}
export function keyAlterFor(fifths, step) {
  if (fifths > 0 && SHARP_ORDER.indexOf(step) < fifths) return 1;
  if (fifths < 0 && FLAT_ORDER.indexOf(step) < -fifths) return -1;
  return 0;
}
export const barLength = piece => (piece.time?.[0] || 4) * 4 / (piece.time?.[1] || 4);

export const VOICE_PRESETS = {
  T1: 'סופרן', T2: 'אלט', B1: 'טנור', B2: 'בס',
};

// ---- בדיקת תקינות: סכום משכי כל תיבה בכל קול מול אורך התיבה ----
// מחזיר רשימת בעיות [{voice, bar, n, sum, expected}]
export function validatePiece(piece, { pickup = true } = {}) {
  const len = barLength(piece), out = [];
  const sumOf = b => (b.ev || []).reduce((s, e) => s + (+e.d || 0), 0);
  (piece.voices || []).forEach((v, vi) => {
    const bars = v.bars || [];
    // אנקרוזה חוקית: התיבה הראשונה קצרה והאחרונה משלימה אותה לתיבה שלמה
    const pick = pickup && bars.length > 1 && !(bars[0].multirest > 1) && (() => { const f = sumOf(bars[0]), l = sumOf(bars[bars.length - 1]); return f > 0 && f < len - 0.01 && Math.abs(f + l - len) < 0.01; })();
    bars.forEach((b, bi) => {
      if (b.multirest > 1) return;
      const sum = sumOf(b);
      if (Math.abs(sum - len) > 0.01 && !(pick && (bi === 0 || bi === bars.length - 1))) {
        out.push({ voice: vi, bar: bi, n: b.n, sum: Math.round(sum * 1000) / 1000, expected: len });
      }
    });
  });
  return out;
}

// ---- מודל פנימי ----
export function fromPiece(piece) {
  const fifths = keyFifths(piece);
  const len = barLength(piece);
  const [beats, beatType] = piece.time || [4, 4];
  // תיבות (לפי הקול הראשון), עם הרחבת "מנוחה מרובת תיבות"
  const measures = [];
  const first = piece.voices[0];
  let t = 0;
  const measureOfBar = [];                          // אינדקס תיבת-דף לפי אינדקס bar
  (first?.bars || []).forEach((b, bi) => {
    const k = b.multirest > 1 ? b.multirest : 1;
    measureOfBar[bi] = measures.length;
    measures.push({ start: t, len: len * k, beats, beatType, fifths, number: b.n ?? bi + 1, mr: k > 1 ? k : 0, bar: bi });
    t += len * k;
  });
  const total = t;
  const issues = validatePiece(piece);
  const bad = new Set(issues.map(x => x.voice + ':' + x.bar));

  const tracks = piece.voices.map((v, vi) => {
    const notes = [], play = [];
    let cursor = 0, hasLyrics = false;
    const carry = new Map();                         // תיבה → {step+oct: alter}
    (v.bars || []).forEach((b, bi) => {
      const mi = measureOfBar[bi] ?? 0;
      const M = measures[mi] || { start: cursor, len, fifths };
      if (b.multirest > 1) {
        notes.push({ rest: true, beat: M.start, dur: M.len, mr: b.multirest, ref: [vi, bi, 0] });
        cursor = M.start + M.len; return;
      }
      cursor = M.start;
      const state = {};
      (b.ev || []).forEach((e, ei) => {
        const dur = +e.d || 0;
        const ref = [vi, bi, ei];
        if (e.p == null || e.p === '' || e.p === 'r') {
          notes.push({ rest: true, beat: cursor, dur, ref });
        } else {
          const pp = parsePitch(e.p);
          if (pp) {
            const key = pp.step + pp.oct;
            const cur = key in state ? state[key] : keyAlterFor(M.fifths ?? fifths, pp.step);
            const showAcc = pp.alter !== cur || e.acc === 'natural' && pp.alter === 0 && cur !== 0;
            state[key] = pp.alter;
            const n = { ...pp, beat: cursor, dur, ref, showAcc, acc: pp.alter };
            const lyr = (e.he || e.l || '').trim();
            if (lyr) { n.lyric = lyr; n.we = !!e.we; hasLyrics = true; }
            if (e.st) n.st = true;
            if (e.tie) n.tieNext = true;
            if (e.dyn) n.dyn = e.dyn;
            notes.push(n);
          }
        }
        cursor += dur;
      });
      if (b.dyn && notes.length) { const f = [...notes].reverse().find(n => !n.rest && n.ref[1] === bi); if (f) f.dyn = b.dyn; }
    });
    // רשימת ניגון: תווים קשורים מתמזגים לצליל ארוך אחד
    for (let i = 0; i < notes.length; i++) {
      const n = notes[i];
      if (n.rest || n.tiedFrom) continue;
      let dur = n.dur, j = i;
      while (notes[j].tieNext) {
        const nx = notes.slice(j + 1).find(x => !x.rest);
        if (!nx || nx.midi !== n.midi || Math.abs(nx.beat - (notes[j].beat + notes[j].dur)) > 1e-4) break;
        nx.tiedFrom = true; dur += nx.dur; j = notes.indexOf(nx);
      }
      play.push({ beat: n.beat, dur, midi: n.midi, note: n });
    }
    return {
      id: v.id || 'V' + (vi + 1), name: v.nameHe || v.short || VOICE_PRESETS[v.id] || 'קול ' + (vi + 1),
      short: v.short || v.nameHe || '', clef: v.clef || 'treble', notes, play, hasLyrics,
    };
  });
  const suspect = issues.map(x => ({ track: x.voice, measure: measureOfBar[x.bar] }));
  const cells = Math.max(1, tracks.length * measures.length);
  const clickEvery = (beatType === 8 && beats % 3 === 0) ? 1.5 : 4 / beatType;
  return {
    title: piece.titleHe || piece.title || '', bpm: piece.tempo || 90, measures, tracks, total, suspect, issues,
    confidence: Math.max(0, 1 - suspect.length / cells), clickEvery, barLen: len, fifths, lines: piece.lines || [], bad,
  };
}

// ---- יצירת קטע ריק / עזרים ----
export function emptyPiece(opts = {}) {
  return { id: opts.id || 'p' + Math.random().toString(36).slice(2, 8), title: opts.title || '', titleHe: opts.titleHe || opts.title || '', composer: '',
    keyFlats: 0, time: [4, 4], tempo: 90, lines: [], voices: [], ...opts };
}
export function slugify(s) {
  return String(s || 'piece').toLowerCase().replace(/[^a-z0-9֐-׿]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'piece';
}
export function looksLikePiece(p) {
  return p && typeof p === 'object' && Array.isArray(p.voices) && p.voices.length && p.voices.every(v => Array.isArray(v.bars)) && Array.isArray(p.time);
}
// נירמול קטע מפורמטים ישנים/חסרים
export function normalizePiece(p) {
  const q = JSON.parse(JSON.stringify(p));
  if (!q.time) q.time = [4, 4];
  if (!q.tempo) q.tempo = 90;
  if (!q.lines) q.lines = [];
  if (!q.id) q.id = slugify(q.titleHe || q.title);
  if (!q.titleHe && q.title) q.titleHe = q.title;
  if (!Array.isArray(q.voices) && Array.isArray(q.bars)) {          // פורמט ישן: bars ברמה העליונה
    q.voices = [{ id: 'T1', nameHe: 'מנגינה', short: 'מנגינה', clef: q.clef || 'treble', bars: q.bars }];
    delete q.bars;
  }
  q.voices.forEach((v, i) => { v.id = v.id || 'V' + (i + 1); v.clef = v.clef || 'treble'; v.bars.forEach((b, bi) => { b.n = b.n ?? bi + 1; b.ev = b.ev || []; }); });
  if (!q.lines.length) computeLines(q);
  return q;
}
// שורות ברירת מחדל: 4 תיבות בשורה
export function computeLines(piece, perLine = 4) {
  const n = piece.voices[0]?.bars.length || 0;
  piece.lines = [];
  for (let i = 0, l = 1; i < n; i += perLine, l++) piece.lines.push({ n: l, from: i + 1, to: Math.min(n, i + perLine) });
  return piece.lines;
}
