// All sounds are synthesized, so the game needs no audio files.
let ctx = null;
let engine = null;
let musicTimer = 0;
export const opts = { sound: true, music: true };

export function unlock() {
  try {
    ctx ||= new (window.AudioContext || window.webkitAudioContext)();
    if (ctx.state === 'suspended') ctx.resume();
  } catch { ctx = null; }
}

function tone(freq, dur, { type = 'sine', vol = 0.12, to = freq, delay = 0 } = {}) {
  if (!ctx) return;
  const t = ctx.currentTime + delay;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  o.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + dur);
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g).connect(ctx.destination);
  o.start(t);
  o.stop(t + dur);
}

const FX = {
  shoot: () => tone(880, 0.07, { type: 'square', vol: 0.03, to: 300 }),
  missile: () => tone(180, 0.5, { type: 'sawtooth', vol: 0.08, to: 900 }),
  pop: () => { tone(500, 0.16, { type: 'triangle', vol: 0.2, to: 90 }); tone(900, 0.08, { vol: 0.08, to: 1400 }); },
  boom: () => { tone(160, 0.5, { type: 'sawtooth', vol: 0.18, to: 30 }); tone(90, 0.6, { type: 'square', vol: 0.1, to: 25 }); },
  hit: () => tone(320, 0.08, { type: 'square', vol: 0.06, to: 200 }),
  ring: () => [660, 880, 1320].forEach((f, i) => tone(f, 0.18, { vol: 0.14, delay: i * 0.07 })),
  ouch: () => tone(300, 0.35, { type: 'triangle', vol: 0.2, to: 110 }),
  boing: () => tone(140, 0.3, { vol: 0.2, to: 520 }),
  lock: () => [1200, 1200, 1600].forEach((f, i) => tone(f, 0.09, { type: 'square', vol: 0.06, delay: i * 0.1 })),
  warn: () => tone(1500, 0.12, { type: 'square', vol: 0.07, to: 1100 }),
  flare: () => tone(700, 0.3, { type: 'sawtooth', vol: 0.06, to: 150 }),
  flak: () => tone(110, 0.25, { type: 'square', vol: 0.07, to: 30 }),
  gear: () => tone(220, 0.4, { type: 'sawtooth', vol: 0.06, to: 110 }),
  launch: () => { tone(80, 1.8, { type: 'sawtooth', vol: 0.2, to: 500 }); tone(200, 1.5, { type: 'square', vol: 0.05, to: 60 }); },
  trap: () => { tone(900, 0.5, { type: 'sawtooth', vol: 0.14, to: 60 }); tone(70, 0.5, { vol: 0.3, to: 30, delay: 0.1 }); },
  win: () => [523, 659, 784, 1047, 784, 1047].forEach((f, i) => tone(f, 0.22, { type: 'triangle', vol: 0.16, delay: i * 0.13 })),
  lose: () => [440, 370, 294].forEach((f, i) => tone(f, 0.3, { type: 'triangle', vol: 0.14, delay: i * 0.18 })),
};

export function play(name) { if (opts.sound) FX[name]?.(); }

/** Continuous engine hum. level: 0 = silent, 1 = cruise, >1 = turbo. */
export function setEngine(level) {
  if (!ctx) return;
  if (!engine) {
    const o = ctx.createOscillator();
    const f = ctx.createBiquadFilter();
    const g = ctx.createGain();
    o.type = 'sawtooth';
    f.type = 'lowpass';
    f.frequency.value = 220;
    g.gain.value = 0;
    o.connect(f).connect(g).connect(ctx.destination);
    o.start();
    engine = { o, g };
  }
  engine.o.frequency.setTargetAtTime(48 + level * 34, ctx.currentTime, 0.2);
  engine.g.gain.setTargetAtTime(opts.sound && level ? 0.05 + level * 0.02 : 0, ctx.currentTime, 0.1);
}

const TUNE = [294, 0, 294, 440, 392, 0, 349, 392, 440, 0, 587, 0, 523, 440, 392, 0];
export function startMusic() {
  clearInterval(musicTimer);
  let i = 0;
  musicTimer = setInterval(() => {
    if (!ctx || !opts.music || document.hidden) return;
    const f = TUNE[i % TUNE.length];
    if (f) tone(f, 0.24, { type: 'triangle', vol: 0.035 });
    if (i % 4 === 0) tone([73, 98, 87, 110][(i / 4) % 4], 0.5, { vol: 0.06 });
    i++;
  }, 230);
}
