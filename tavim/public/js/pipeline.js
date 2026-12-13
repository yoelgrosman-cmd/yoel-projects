// צינור הפענוח: מערכת אחר מערכת → בדיקת סכומי תיבות → ניסיון חוזר עם משוב → איחוד לקטע אחד.
import { barLength, validatePiece, emptyPiece, computeLines, VOICE_PRESETS } from './piece.js';

const VOICE_IDS = ['T1', 'T2', 'B1', 'B2'];

function sanitize(frag, nVoices) {
  const voices = (frag.voices || []).map(v => ({
    clef: /bass|f/i.test(v.clef || '') ? 'bass' : /8/.test(v.clef || '') ? 'treble8' : 'treble',
    bars: (v.bars || []).map(b => {
      const bar = { ev: (b.ev || []).map(e => {
        const o = { p: e.p && e.p !== 'r' && e.p !== 'null' ? String(e.p) : null, d: +e.d || 0 };
        if (e.l) o.l = String(e.l);
        if (e.tie) o.tie = true;
        return o;
      }).filter(e => e.d > 0) };
      if (b.multirest > 1) bar.multirest = +b.multirest;
      return bar;
    }),
  }));
  if (nVoices) while (voices.length < nVoices) voices.push({ clef: 'treble', bars: [] });
  return { ...frag, voices };
}

// בדיקת מערכת: בעיות סכום + אי-התאמה במספר התיבות בין הקולות
export function checkSystem(frag, time, pickup = false) {
  const piece = { time, voices: frag.voices };
  const issues = validatePiece(piece, { pickup }).map(x => ({ voice: x.voice, bar: x.bar, text: `קול ${x.voice + 1}, תיבה ${x.bar + 1}: סכום המשכים ${x.sum} במקום ${x.expected}` }));
  const counts = frag.voices.map(v => v.bars.reduce((s, b) => s + (b.multirest > 1 ? b.multirest : 1), 0));
  const mode = counts.slice().sort((a, b) => counts.filter(x => x === b).length - counts.filter(x => x === a).length)[0];
  counts.forEach((c, i) => { if (c !== mode) issues.push({ voice: i, bar: -1, text: `קול ${i + 1} מכיל ${c} תיבות, בעוד ששאר הקולות ${mode}` }); });
  return issues;
}

export async function transcribeSystem(transcribe, image, ctx, { maxAttempts = 3, onAttempt } = {}) {
  let best = null, feedback = '';
  for (let a = 1; a <= maxAttempts; a++) {
    let frag;
    try {
      const r = await transcribe(image, { ...ctx, feedback });
      frag = sanitize(r.data, ctx.voices);
    } catch (e) {
      if (e.code === 'nokey' || e.code === 'quota' || a === maxAttempts) { if (!best) throw e; break; }
      continue;
    }
    const time = ctx.time || frag.time || [4, 4];
    const issues = checkSystem(frag, time, !!ctx.first);
    const score = issues.length;
    if (!best || score < best.issues.length) best = { frag, issues, attempts: a };
    onAttempt?.(a, issues);
    if (!issues.length) break;
    feedback = issues.slice(0, 6).map(i => i.text).join('; ') + '.';
  }
  best.attempts = best.attempts || 1;
  return best;
}

export async function transcribePage(transcribe, crops, opts = {}) {
  // crops: [{image(base64), voices}]
  const piece = emptyPiece({ title: opts.title || '', voices: [] });
  const report = [];
  let first = true, barCount = 0;
  for (let i = 0; i < crops.length; i++) {
    const c = crops[i];
    opts.onProgress?.({ i, n: crops.length, stage: 'read' });
    const ctx = { voices: c.voices, first, time: piece.time.length && !first ? piece.time : opts.time, flats: piece.keyFlats, sharps: piece.keySharps, clefs: first ? undefined : piece.voices.map(v => v.clef) };
    let r;
    try { r = await transcribeSystem(transcribe, c.image, ctx, { onAttempt: (a, iss) => opts.onProgress?.({ i, n: crops.length, stage: 'attempt', a, bad: iss.length }) }); }
    catch (e) { report.push({ system: i, error: e.message, code: e.code }); if (e.code === 'nokey' || e.code === 'quota') { opts.onProgress?.({ stage: 'fatal', error: e }); break; } continue; }
    const f = r.frag;
    if (first) {
      if (f.time?.length === 2) piece.time = f.time;
      if (f.key?.flats) piece.keyFlats = f.key.flats;
      if (f.key?.sharps) piece.keySharps = f.key.sharps;
      if (f.tempo) piece.tempo = f.tempo;
      if (opts.time) piece.time = opts.time;
      f.voices.forEach((v, vi) => piece.voices.push({ id: VOICE_IDS[vi] || 'V' + (vi + 1), nameHe: VOICE_PRESETS[VOICE_IDS[vi]] || 'קול ' + (vi + 1), short: '', clef: v.clef, bars: [] }));
      first = false;
    }
    const nb = Math.max(...f.voices.map(v => v.bars.length), 0);
    piece.voices.forEach((v, vi) => {
      const src = f.voices[vi]?.bars || [];
      for (let k = 0; k < nb; k++) v.bars.push({ n: barCount + k + 1, ev: [], ...(src[k] || {}) });
    });
    report.push({ system: i, from: barCount + 1, to: barCount + nb, issues: r.issues, attempts: r.attempts });
    barCount += nb;
  }
  piece.voices.forEach(v => v.bars.forEach((b, k) => { b.n = k + 1; }));
  computeLines(piece);
  return { piece, report };
}

// ---- לקוח: קריאה ל-/api/transcribe ----
export function apiTranscriber(settings = {}) {
  return async (image, ctx) => {
    const headers = { 'content-type': 'application/json' };
    if (settings.geminiKey) headers['x-gemini-key'] = settings.geminiKey;
    if (settings.claudeKey) headers['x-anthropic-key'] = settings.claudeKey;
    const res = await fetch((settings.base || '') + '/api/transcribe', { method: 'POST', headers, body: JSON.stringify({ image, mime: 'image/jpeg', ctx, provider: settings.provider }) });
    let j = null; try { j = await res.json(); } catch {}
    if (!res.ok || !j?.ok) throw Object.assign(new Error(j?.error || 'שגיאה ' + res.status), { code: j?.code });
    return j;
  };
}
