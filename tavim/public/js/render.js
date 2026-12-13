// פריסה וציור של דף התווים (SVG): שורות שמתאימות לרוחב המסך, כל קול בחמשה משלו, מילים מתחת לתווים.
import { keyAlterFor } from './piece.js';
const NS = 'http://www.w3.org/2000/svg';
const GAP = 9, STAFF_H = GAP * 4, PAD = 16, LEFT = 14, EPS = 1e-4;
const KEY_SHARPS = { treble: [38, 35, 39, 36, 33, 37, 34], bass: [24, 28, 25, 22, 19, 23, 20] };
const KEY_FLATS = { treble: [34, 37, 33, 36, 32, 35, 31], bass: [20, 23, 19, 22, 18, 21, 17] };
const BASE = { treble: 30, bass: 18 };               // אינדקס דיאטוני של הקו התחתון (E4 / G2)

const clefKind = c => (c === 'bass' ? 'bass' : 'treble');
const baseOf = c => BASE[clefKind(c)] - (c === 'treble8' ? 7 : 0);   // סול-8: התו הנשמע נמוך באוקטבה → מוצג גבוה

function el(tag, attrs, parent, text) {
  const e = document.createElementNS(NS, tag);
  for (const k in attrs) e.setAttribute(k, attrs[k]);
  if (text != null) e.textContent = text;
  if (parent) parent.appendChild(e);
  return e;
}

export function layoutScore(score, width, o = {}) {
  const show = o.show || score.tracks.map((_, i) => i);
  const tracks = show.map(i => score.tracks[i]);
  const lyrics = o.lyrics !== false && tracks.some(t => t.hasLyrics);
  const zoom = o.zoom || 1;
  const left = LEFT + (o.names === false ? 0 : 30) + 36 + Math.abs(score.fifths || 0) * 9 + 10;
  const avail = Math.max(240, width - 12);
  const letters = !!o.letters;
  // רוחב טבעי לכל תיבה
  const nat = score.measures.map((m, mi) => {
    if (m.mr) return { w: 96 * zoom, slots: [] };
    const beats = new Set([m.start]);
    tracks.forEach(t => t.notes.forEach(n => { if (n.beat >= m.start - EPS && n.beat < m.start + m.len - EPS) beats.add(Math.round(n.beat * 1000) / 1000); }));
    const arr = [...beats].sort((a, b) => a - b);
    let minGap = m.len;
    arr.forEach((b, i) => { const nx = i + 1 < arr.length ? arr[i + 1] : m.start + m.len; minGap = Math.min(minGap, nx - b); });
    const sp = (lyrics ? 36 : 26) * zoom;
    const pxb = Math.min(130 * zoom, Math.max(30 * zoom, sp / Math.max(minGap, 0.125)));
    return { w: Math.max(74 * zoom, 2 * PAD + m.len * pxb) };
  });
  // חלוקה לשורות
  const lines = [];
  let cur = [], used = 0;
  const usable = avail - left;
  nat.forEach((n, mi) => {
    if (cur.length && used + n.w > usable) { lines.push(cur); cur = []; used = 0; }
    cur.push(mi); used += n.w;
  });
  if (cur.length) lines.push(cur);
  const trackH = 30 + STAFF_H + (lyrics ? 24 : 6) + (letters ? 14 : 0) + 12;
  const sysH = tracks.length * trackH + 16;
  const systems = lines.map((ms, si) => {
    const tot = ms.reduce((s, mi) => s + nat[mi].w, 0);
    const last = si === lines.length - 1;
    const k = Math.min(usable / tot, last ? 1.35 : 3);
    let x = left;
    const measures = ms.map(mi => {
      const m = score.measures[mi], w = nat[mi].w * k;
      const M = { mi, m, x, w, scale: (w - 2 * PAD) / m.len };
      x += w; return M;
    });
    return { y: si * sysH + 8, x0: LEFT, x1: x, measures, first: si === 0, si };
  });
  return { score, systems, show, tracks, trackH, sysH, width, height: lines.length * sysH + 24, lyrics, letters, zoom, left };
}

export const xOf = (M, beat) => M.x + PAD + (beat - M.m.start) * M.scale;

export function locate(layout, beat) {
  for (const s of layout.systems) for (const M of s.measures) {
    if (beat < M.m.start + M.m.len - EPS) return { sys: s.si, x: xOf(M, Math.max(beat, M.m.start)), M };
  }
  const s = layout.systems[layout.systems.length - 1], M = s.measures[s.measures.length - 1];
  return { sys: s.si, x: M.x + M.w - 4, M };
}
export function measureAt(layout, beat) { return locate(layout, beat).M.mi; }
export function beatAtMeasure(layout, mi) { return layout.score.measures[Math.max(0, Math.min(layout.score.measures.length - 1, mi))].start; }
// הפוך: מקואורדינטות לפעמה (למגע וגרירה)
export function beatAtPoint(layout, x, y) {
  const si = Math.max(0, Math.min(layout.systems.length - 1, Math.floor((y - 8) / layout.sysH)));
  const s = layout.systems[si];
  let M = s.measures.find(m => x < m.x + m.w) || s.measures[s.measures.length - 1];
  const b = M.m.start + Math.max(0, Math.min(M.m.len, (x - M.x - PAD) / M.scale));
  return { beat: b, M, sys: si };
}

export function drawScore(svg, layout, o = {}) {
  svg.innerHTML = '';
  svg.setAttribute('width', layout.width); svg.setAttribute('height', layout.height);
  svg.setAttribute('viewBox', `0 0 ${layout.width} ${layout.height}`);
  const { score, systems, trackH, tracks, show } = layout;
  const bad = new Set(score.suspect.map(s => s.track + ':' + s.measure));
  const noteEls = score.tracks.map(() => []), lyricEls = score.tracks.map(() => []);
  const colors = o.colors || [], names = o.names || score.tracks.map(t => t.short || t.name);
  systems.forEach(s => {
    const g = el('g', {}, svg);
    s.measures.forEach(M => el('rect', { x: M.x, y: s.y, width: M.w, height: layout.sysH - 6, fill: 'transparent', 'data-m': M.mi, class: 'mrect' }, g));
    tracks.forEach((t, k) => {
      const ti = show[k];
      const top = s.y + k * trackH + 30, bot = top + STAFF_H, col = colors[ti] || 'var(--ink)';
      const base = baseOf(t.clef), kind = clefKind(t.clef);
      const yOf = d => bot - (d - base) * GAP / 2;
      const tg = el('g', {}, g);
      s.measures.forEach(M => { if (bad.has(ti + ':' + M.mi)) el('rect', { x: M.x, y: top - 12, width: M.w, height: STAFF_H + 24, class: 'badbar' }, tg); });
      for (let i = 0; i < 5; i++) el('line', { x1: s.x0, x2: s.x1, y1: top + i * GAP, y2: top + i * GAP, class: 'sl' }, tg);
      if (layout.tracks.length > 0) el('text', { x: s.x0, y: top - 9, class: 'vname', fill: col }, tg, s.first ? names[ti] : '');
      el('text', { x: s.x0 + 18 + 2, y: kind === 'treble' ? bot - 3 : top + 2.7 * GAP, 'font-size': kind === 'treble' ? 4 * GAP : 3.1 * GAP, class: 'clef' }, tg, kind === 'treble' ? '𝄞' : '𝄢');
      if (t.clef === 'treble8') el('text', { x: s.x0 + 26, y: bot + 14, 'font-size': 10, class: 'clef8', 'text-anchor': 'middle' }, tg, '8');
      const fifths = s.measures[0].m.fifths || 0, kd = (fifths > 0 ? KEY_SHARPS : KEY_FLATS)[kind];
      for (let i = 0; i < Math.abs(fifths); i++) el('text', { x: s.x0 + 46 + i * 9, y: yOf(kd[i] - (t.clef === 'treble8' ? 7 : 0)) + 4, 'font-size': 14, class: 'acc' }, tg, fifths > 0 ? '♯' : '♭');
      if (s.first) {
        const tx = s.x0 + 52 + Math.abs(fifths) * 9 + 8, mm = s.measures[0].m;
        el('text', { x: tx, y: top + 2 * GAP - 1, class: 'timesig', 'text-anchor': 'middle' }, tg, String(mm.beats));
        el('text', { x: tx, y: top + 4 * GAP - 1, class: 'timesig', 'text-anchor': 'middle' }, tg, String(mm.beatType));
      }
      s.measures.forEach(M => {
        const xr = M.x + M.w, lastM = M.mi === score.measures.length - 1;
        el('line', { x1: xr, x2: xr, y1: top, y2: bot, class: 'bl', 'stroke-width': lastM ? 2.8 : 1.2 }, tg);
        if (k === 0) el('text', { x: M.x + 3, y: top - 14, class: 'barno' }, tg, M === s.measures[0] || (M.m.number) % 5 === 0 ? String(M.m.number) : '');
        if (M.m.mr) {
          const cx = M.x + M.w / 2;
          el('rect', { x: cx - 26, y: top + GAP * 1.5, width: 52, height: 6, class: 'mr' }, tg);
          el('line', { x1: cx - 26, x2: cx - 26, y1: top + GAP, y2: top + 3 * GAP, class: 'bl' }, tg);
          el('line', { x1: cx + 26, x2: cx + 26, y1: top + GAP, y2: top + 3 * GAP, class: 'bl' }, tg);
          el('text', { x: cx, y: top - 4, class: 'mrnum', 'text-anchor': 'middle' }, tg, String(M.m.mr));
        }
      });
      const mOf = beat => s.measures.find(M => beat >= M.m.start - EPS && beat < M.m.start + M.m.len - EPS);
      // תווים
      const items = [];
      t.notes.forEach((n, ni) => {
        const M = mOf(n.beat); if (!M || M.m.mr) return;
        const x = xOf(M, n.beat);
        if (n.rest) { drawRest(tg, x, top, n.dur); return; }
        items.push({ n, ni, M, x, y: yOf(n.d) });
      });
      // קיבוץ קורות
      const beamOf = new Map(); let grp = [];
      const flush = () => { if (grp.length > 1) { const avg = grp.reduce((a, b) => a + b.n.d, 0) / grp.length; const up = avg < base + 4; grp.forEach(it => beamOf.set(it, { grp, up })); } grp = []; };
      const unit = score.clickEvery || 1;
      let lastKey = null;
      items.forEach(it => {
        if (it.n.dur < 1 - EPS) {
          const key = it.M.mi + ':' + Math.floor((it.n.beat - it.M.m.start + EPS) / unit);
          const contiguous = grp.length && Math.abs(grp[grp.length - 1].n.beat + grp[grp.length - 1].n.dur - it.n.beat) < EPS;
          if (key !== lastKey || !contiguous) flush();
          grp.push(it); lastKey = key;
        } else flush();
      });
      flush();
      const beamDone = new Set();
      items.forEach(it => {
        const { n, ni, x, y, M } = it;
        const ng = el('g', { 'data-t': ti, 'data-n': ni, class: 'note' }, tg);
        for (let d = base - 2; d >= n.d; d -= 2) el('line', { x1: x - 9, x2: x + 9, y1: yOf(d), y2: yOf(d), class: 'sl' }, ng);
        for (let d = base + 10; d <= n.d; d += 2) el('line', { x1: x - 9, x2: x + 9, y1: yOf(d), y2: yOf(d), class: 'sl' }, ng);
        const filled = n.dur < 2 - EPS;
        el('ellipse', { cx: x, cy: y, rx: 6.2, ry: 4.5, transform: `rotate(-20 ${x} ${y})`, class: 'head' + (filled ? ' fill' : ''), stroke: col, fill: filled ? col : 'var(--paper)', 'stroke-width': 1.7 }, ng);
        el('circle', { cx: x, cy: y, r: 13, fill: 'transparent' }, ng);
        const bm = beamOf.get(it);
        if (n.dur < 4 - EPS) {
          const up = bm ? bm.up : n.d < base + 4;
          const sx = up ? x + 5.6 : x - 5.6;
          let ey = up ? y - 31 : y + 31;
          if (bm) ey = up ? Math.min(...bm.grp.map(q => q.y)) - 30 : Math.max(...bm.grp.map(q => q.y)) + 30;
          el('line', { x1: sx, x2: sx, y1: y, y2: ey, class: 'stem', stroke: col, 'stroke-width': 1.5 }, ng);
          if (bm) {
            if (!beamDone.has(bm.grp)) {
              beamDone.add(bm.grp);
              const f = bm.grp[0], l = bm.grp[bm.grp.length - 1], sxf = bm.up ? f.x + 5.6 : f.x - 5.6, sxl = bm.up ? l.x + 5.6 : l.x - 5.6, dy = bm.up ? 5.5 : -5.5;
              el('line', { x1: sxf, x2: sxl, y1: ey, y2: ey, class: 'beam', stroke: col, 'stroke-width': 4 }, tg);
              if (bm.grp.every(q => q.n.dur <= 0.25 + EPS)) el('line', { x1: sxf, x2: sxl, y1: ey + dy, y2: ey + dy, class: 'beam', stroke: col, 'stroke-width': 3.4 }, tg);
            }
            if (n.dur <= 0.25 + EPS && !bm.grp.every(q => q.n.dur <= 0.25 + EPS)) el('line', { x1: sx, x2: sx + (bm.grp.indexOf(it) === 0 ? 8 : -8), y1: ey + (up ? 6 : -6), y2: ey + (up ? 6 : -6), stroke: col, 'stroke-width': 3 }, ng);
          } else {
            const flags = n.dur <= 0.5 + EPS ? (n.dur <= 0.25 + EPS ? 2 : 1) : 0;
            for (let f = 0; f < flags; f++) { const fy = up ? ey + f * 6 : ey - f * 6; el('path', { d: up ? `M${sx} ${fy} q9 6 5 16` : `M${sx} ${fy} q9 -6 5 -16`, fill: 'none', stroke: col, 'stroke-width': 1.8, class: 'flag' }, ng); }
          }
        }
        if ([0.75, 1.5, 3, 6].some(v => Math.abs(n.dur - v) < 1e-3)) el('circle', { cx: x + 11, cy: y - ((n.d - base) % 2 === 0 ? 4 : 0), r: 1.8, fill: col }, ng);
        if (n.showAcc) el('text', { x: x - 19, y: y + 5, 'font-size': 15, class: 'acc' }, ng, n.alter > 0 ? '♯' : n.alter < 0 ? '♭' : '♮');
        if (o.dyn !== false && n.dyn) el('text', { x, y: bot + 26, class: 'dyn', 'text-anchor': 'middle' }, tg, n.dyn);
        noteEls[ti][ni] = ng;
        let ly = bot + 24;
        if (o.letters) { el('text', { x, y: ly - 2, class: 'nlabel', 'text-anchor': 'middle', fill: col }, tg, o.letters(n)); ly += 14; }
        if (layout.lyrics && n.lyric) lyricEls[ti][ni] = el('text', { x, y: ly + 2, class: 'lyr', 'text-anchor': 'middle' }, tg, n.lyric.replace(/[-–]$/, '') + (/[-–]$/.test(n.lyric) ? '' : ''));
        if (n.tieNext) {
          const nx = items.find(q => q.ni > ni && q.n.beat >= n.beat + n.dur - EPS);
          if (nx && nx.M.mi >= 0 && s.measures.includes(nx.M) && nx.n.midi === n.midi) {
            const under = !(bm ? bm.up : n.d < base + 4);
            const yy = y + (under ? 8 : -8), x1 = x + 5, x2 = nx.x - 5;
            el('path', { d: `M${x1} ${yy} Q${(x1 + x2) / 2} ${yy + (under ? 8 : -8)} ${x2} ${yy}`, fill: 'none', stroke: col, 'stroke-width': 1.6 }, tg);
          }
        }
      });
    });
    const y0 = s.y + 30, y1 = s.y + (tracks.length - 1) * trackH + 30 + STAFF_H;
    el('line', { x1: s.x0, x2: s.x0, y1: y0, y2: y1, class: 'bl', 'stroke-width': 1.8 }, g);
  });
  const ph = el('line', { x1: 0, x2: 0, y1: 0, y2: 0, class: 'playhead', opacity: 0, 'pointer-events': 'none' }, svg);
  return { noteEls, lyricEls, playhead: ph };
}

function drawRest(g, x, top, dur) {
  const c = 'rest';
  if (dur >= 4 - EPS) el('rect', { x: x - 6, y: top + GAP, width: 12, height: 5, class: c }, g);
  else if (dur >= 2 - EPS) el('rect', { x: x - 6, y: top + 2 * GAP - 5, width: 12, height: 5, class: c }, g);
  else if (dur >= 1 - EPS) el('path', { d: `M${x - 3} ${top + 8} l7 8 l-6 6 l7 8`, fill: 'none', class: c, 'stroke-width': 2.2 }, g);
  else el('path', { d: `M${x + 2} ${top + 12} q-6 0 -4 5 q1 2 5 -1 l-5 12`, fill: 'none', class: c, 'stroke-width': 1.8 }, g);
}

export function placePlayhead(layout, h, beat) {
  const { sys, x } = locate(layout, Math.max(0, beat));
  const s = layout.systems[sys];
  h.playhead.setAttribute('x1', x); h.playhead.setAttribute('x2', x);
  h.playhead.setAttribute('y1', s.y + 14); h.playhead.setAttribute('y2', s.y + layout.sysH - 12);
  h.playhead.setAttribute('opacity', 0.9);
  return { y: s.y, h: layout.sysH, sys };
}
