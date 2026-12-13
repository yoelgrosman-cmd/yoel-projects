// מנוע ניגון: תזמון מדויק קדימה (lookahead), לופ, ספירה לאחור, מטרונום ומיקס קולות.
import { getCtx, playTone, playClick } from './audio.js';

export class Player {
  constructor(score, hooks = {}) {
    this.score = score; this.hooks = hooks;
    this.bpm = score.bpm || 90; this.inst = 'piano';
    this.vol = score.tracks.map(() => 1);
    this.metro = false; this.countIn = false; this.loop = null;
    this.playing = false; this._timer = null;
    this.master = null;
  }
  get spb() { return 60 / this.bpm; }
  setScore(score) { this.score = score; if (this.vol.length !== score.tracks.length) this.vol = score.tracks.map(() => 1); }
  beat() {
    if (!this.playing) return this._pos ?? 0;
    return this._b0 + (getCtx().currentTime - this._t0) / this.spb;
  }
  seek(b) { const was = this.playing; if (was) this.stop(); this._pos = Math.max(0, Math.min(b, this.score.total)); if (was) this.play(); }
  play(from) {
    const c = getCtx(); this.stop(true);
    if (from != null) this._pos = from;
    let start = this._pos ?? 0; if (start >= this.score.total - 0.01) start = this.loop ? this.loop[0] : 0;
    this.master = c.createGain(); this.master.gain.value = 0.9; this.master.connect(c.destination);
    const lead = this.countIn ? Math.round(this.score.measures[0]?.len || 4) : 0;
    this._b0 = start - lead; this._t0 = c.currentTime + 0.12; this._next = start - lead; this._start = start;
    this.playing = true;
    this._tick(); this._timer = setInterval(() => this._tick(), 30);
  }
  _tick() {
    const c = getCtx(), spb = this.spb, horizon = this._b0 + (c.currentTime + 0.25 - this._t0) / spb;
    while (this._next < horizon) {
      const lp = this.loop && this.loop[1] > this.loop[0] ? this.loop : null;
      let end = horizon;
      if (lp && this._next < lp[1]) end = Math.min(end, lp[1]);
      end = Math.min(end, this.score.total);
      if (end > this._next) this._sched(this._next, end);
      this._next = Math.max(this._next, end);
      if (lp && this._next >= lp[1] - 1e-6) {
        // קפיצה חזרה לתחילת הלופ: מעדכנים את מיפוי הזמן
        this._t0 += (lp[1] - this._b0) * spb; this._b0 = lp[0]; this._next = lp[0]; continue;
      }
      if (this._next >= this.score.total - 1e-6) { if (this.beat() >= this.score.total) { this.stop(); this._pos = 0; this.hooks.onEnd?.(); } break; }
      if (end <= this._next && this._next >= horizon) break;
    }
    if (this.playing && this.beat() >= this.score.total + 0.05) { this.stop(); this._pos = 0; this.hooks.onEnd?.(); }
  }
  _sched(a, b) {
    const c = getCtx(), spb = this.spb, T = beat => this._t0 + (beat - this._b0) * spb;
    const ce = this.score.clickEvery || 1;
    if (this.metro || a < this._start) {
      const first = Math.ceil(a / ce - 1e-6);
      for (let k = first; k * ce < b - 1e-6; k++) {
        const beat = k * ce;
        const acc = this.score.measures.some(m => Math.abs(m.start - beat) < 1e-4) || (beat < 0 && false);
        if (beat < this._start && !this.countIn) continue;
        if (beat < 0 || this.metro || beat < this._start) playClick(c, this.master, T(beat), acc || beat < this._start && Math.abs(((beat - (this._start - Math.round(this.score.measures[0]?.len || 4))) )) < 1e-4);
      }
    }
    this.score.tracks.forEach((t, ti) => {
      const v = this.vol[ti]; if (!v) return;
      for (const n of t.play) {
        if (n.beat < a - 1e-6) continue; if (n.beat >= b - 1e-6) break;
        if (n.beat < this._start - 1e-6) continue;
        playTone(c, this.master, T(n.beat), Math.max(0.12, n.dur * spb * 0.96), n.midi, 0.55 * v, this.inst);
      }
    });
  }
  pause() { if (!this.playing) return; this._pos = Math.max(0, this.beat()); this.stop(true); }
  stop(keep) {
    clearInterval(this._timer); this._timer = null;
    if (this.playing && !keep) this._pos = 0;
    if (this.playing && keep && this._pos == null) this._pos = this.beat();
    this.playing = false;
    if (this.master) { try { this.master.gain.cancelScheduledValues(0); this.master.gain.value = 0; } catch {} const m = this.master; setTimeout(() => { try { m.disconnect(); } catch {} }, 300); this.master = null; }
  }
}
