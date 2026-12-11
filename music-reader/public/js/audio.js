// מנוע שמע: צלילים מסונתזים (בלי הורדות), מטרונום, וניגון עם תזמון מדויק.
let ctx = null;
export function getCtx() {
  if (!ctx) ctx = new (window.AudioContext || window.webkitAudioContext)();
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}
const freq = m => 440 * Math.pow(2, (m - 69) / 12);

export const INSTRUMENTS = {
  piano:  { label: 'פסנתר' },
  organ:  { label: 'עוגב' },
  flute:  { label: 'חליל' },
  choir:  { label: 'קול "אה"' },
  strings:{ label: 'כינורות' },
};

function env(g, when, end, vol, a, r) {
  g.gain.setValueAtTime(0.0001, when);
  g.gain.linearRampToValueAtTime(vol, when + a);
  g.gain.setValueAtTime(vol * 0.8, Math.max(when + a + 0.01, end - r));
  g.gain.linearRampToValueAtTime(0.0001, end);
}

// מנגן תו אחד על צומת יעד. dur בשניות. vol 0..1
export function playTone(c, out, when, dur, midi, vol, inst = 'piano') {
  const f = freq(midi);
  const len = Math.max(0.1, dur);
  const g = c.createGain();
  g.connect(out);
  const stopAt = (end) => end + 0.05;
  if (inst === 'piano') {
    // כמה הרמוניות שדועכות, גבוהות מהר יותר: צליל "מקושת"
    const end = when + Math.min(len + 0.25, 3);
    g.gain.setValueAtTime(0.0001, when);
    g.gain.linearRampToValueAtTime(vol * 0.3, when + 0.005);
    g.gain.exponentialRampToValueAtTime(vol * 0.12, when + 0.25);
    g.gain.setValueAtTime(vol * 0.12 * Math.exp(-0), Math.max(when + 0.26, when + len - 0.05));
    g.gain.exponentialRampToValueAtTime(0.0001, end);
    [[1, 1], [2, 0.45], [3, 0.2], [4, 0.1], [5, 0.05]].forEach(([k, a]) => {
      const o = c.createOscillator(), og = c.createGain();
      o.type = 'sine'; o.frequency.value = f * k * (1 + 0.0002 * k * k);
      og.gain.setValueAtTime(a, when);
      og.gain.exponentialRampToValueAtTime(Math.max(0.001, a * 0.2), when + 0.2 + 0.3 / k);
      o.connect(og); og.connect(g); o.start(when); o.stop(stopAt(end));
    });
    return;
  }
  const end = when + len;
  if (inst === 'organ') {
    env(g, when, end, vol * 0.2, 0.02, 0.05);
    [[1, 1], [2, 0.6], [3, 0.35], [4, 0.25], [6, 0.12]].forEach(([k, a]) => {
      const o = c.createOscillator(), og = c.createGain();
      o.type = 'sine'; o.frequency.value = f * k; og.gain.value = a;
      o.connect(og); og.connect(g); o.start(when); o.stop(stopAt(end));
    });
  } else if (inst === 'flute') {
    env(g, when, end, vol * 0.3, 0.06, 0.08);
    const o = c.createOscillator(); o.type = 'sine'; o.frequency.value = f;
    const o2 = c.createOscillator(); o2.type = 'sine'; o2.frequency.value = f * 2;
    const g2 = c.createGain(); g2.gain.value = 0.15;
    const lfo = c.createOscillator(), lg = c.createGain(); lfo.frequency.value = 5; lg.gain.value = f * 0.004;
    lfo.connect(lg); lg.connect(o.frequency);
    o.connect(g); o2.connect(g2); g2.connect(g);
    [o, o2, lfo].forEach(x => { x.start(when); x.stop(stopAt(end)); });
  } else if (inst === 'choir') {
    // "אה": גל שן-משור דרך שלושה מסנני פורמנטים
    env(g, when, end, vol * 0.5, 0.08, 0.1);
    const src = [0, 6].map(det => { const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; o.detune.value = det; return o; });
    const lfo = c.createOscillator(), lg = c.createGain(); lfo.frequency.value = 5.2; lg.gain.value = 4;
    lfo.connect(lg); src.forEach(o => lg.connect(o.detune));
    const mix = c.createGain(); mix.gain.value = 0.5;
    src.forEach(o => o.connect(mix));
    [[800, 5, 1], [1150, 6, 0.5], [2800, 8, 0.25]].forEach(([fc, q, a]) => {
      const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = fc; bp.Q.value = q;
      const fg = c.createGain(); fg.gain.value = a * 2.2;
      mix.connect(bp); bp.connect(fg); fg.connect(g);
    });
    [...src, lfo].forEach(x => { x.start(when); x.stop(stopAt(end)); });
  } else { // strings
    env(g, when, end, vol * 0.18, 0.12, 0.12);
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = Math.min(6000, f * 6);
    lp.connect(g);
    [-7, 0, 7].forEach(det => {
      const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; o.detune.value = det;
      o.connect(lp); o.start(when); o.stop(stopAt(end));
    });
  }
}

export function playClick(c, out, when, accent) {
  const o = c.createOscillator(), g = c.createGain();
  o.type = 'square'; o.frequency.value = accent ? 1600 : 1050;
  g.gain.setValueAtTime(0.0001, when);
  g.gain.linearRampToValueAtTime(accent ? 0.22 : 0.13, when + 0.002);
  g.gain.exponentialRampToValueAtTime(0.0001, when + 0.05);
  o.connect(g); g.connect(out); o.start(when); o.stop(when + 0.07);
}

// הקראת שם תו
const SOLFEGE = ['דו', 'רה', 'מי', 'פה', 'סול', 'לה', 'סי'];
const STEPS = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];
export function noteLabel(n, mode) {
  const i = STEPS.indexOf(n.step);
  if (mode === 'solfege') return SOLFEGE[i] + (n.alter > 0 ? ' דיאז' : n.alter < 0 ? ' במול' : '');
  return n.step + (n.alter > 0 ? ' sharp' : n.alter < 0 ? ' flat' : '');
}
export function speak(text, lang) {
  if (!('speechSynthesis' in window)) return;
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = lang; u.rate = 1.1;
  speechSynthesis.speak(u);
}
export function stopSpeech() { if ('speechSynthesis' in window) speechSynthesis.cancel(); }
