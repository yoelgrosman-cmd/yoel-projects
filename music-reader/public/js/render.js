// פריסה וציור של דף התווים כשורות (מערכות) שמתאימות לרוחב המסך.
const NS = 'http://www.w3.org/2000/svg';
const GAP = 9;                       // מרווח בין קווי החמשה
const STAFF_H = GAP * 4;
const KEY_SHARPS = { G: [38, 35, 39, 36, 33, 37, 34], F: [24, 28, 25, 22, 19, 23, 20] };
const KEY_FLATS  = { G: [34, 37, 33, 36, 32, 35, 31], F: [20, 23, 19, 22, 18, 21, 17] };
const SHARP_ORDER = ['F', 'C', 'G', 'D', 'A', 'E', 'B'];
const FLAT_ORDER = ['B', 'E', 'A', 'D', 'G', 'C', 'F'];
const EPS = 1e-4;

export function keyAlterFor(fifths, step) {
  if (fifths > 0 && SHARP_ORDER.indexOf(step) < fifths) return 1;
  if (fifths < 0 && FLAT_ORDER.indexOf(step) < -fifths) return -1;
  return 0;
}
const key = b => Math.round(b / EPS);

function el(tag, attrs, parent, text) {
  const e = document.createElementNS(NS, tag);
  for (const k in attrs) e.setAttribute(k, attrs[k]);
  if (text != null) e.textContent = text;
  if (parent) parent.appendChild(e);
  return e;
}

// ---- פריסה ----
export function layoutScore(score, width, opts = {}) {
  const zoom = opts.zoom || 1;
  const avail = Math.max(260, width - 16);
  const showLyrics = opts.lyrics !== false && score.tracks.some(t => t.hasLyrics);
  // 1. תיבות: חריצי זמן (onsets) ורוחב טבעי
  const meas = score.measures.map((m, mi) => {
    const set = new Map();                                     // key(beat) -> {beat, minW, next}
    const add = (b, w) => { const k = key(b); const o = set.get(k) || { beat: b, minW: 0 }; o.minW = Math.max(o.minW, w); set.set(k, o); };
    score.tracks.forEach(t => {
      t.notes.forEach(n => {
        if (n.beat < m.start - EPS || n.beat >= m.start + m.len - EPS) return;
        let w = 22;
        if (!n.rest && n.lyric) w = Math.max(w, n.lyric.length * 7 + 8);
        add(n.beat, w * zoom);
      });
    });
    if (!set.size) add(m.start, 40);
    const slots = [...set.values()].sort((a, b) => a.beat - b.beat);
    slots.forEach((s, i) => {
      const nextBeat = i + 1 < slots.length ? slots[i + 1].beat : m.start + m.len;
      const gap = Math.max(0.125, nextBeat - s.beat);
      s.w = Math.max(s.minW, (20 + 24 * Math.sqrt(gap)) * zoom);
    });
    const padL = 14 * zoom, padR = 8 * zoom;
    let x = padL;
    slots.forEach(s => { s.off = x; x += s.w; });
    return { mi, m, slots, width: x + padR, padL };
  });
  // 2. מערכות (שורות)
  const first = score.measures[0];
  const sysList = [];
  let cur = null;
  const leftFor = (mIdx, isFirstSys) => {
    const f = Math.abs(score.measures[mIdx].fifths || 0);
    return (34 + f * 9 + 6 + (isFirstSys ? 26 : 0)) * zoom;
  };
  meas.forEach(M => {
    const isFirstSys = sysList.length === 0 && !cur;
    if (!cur) cur = { measures: [], sum: 0, left: leftFor(M.mi, sysList.length === 0), first: sysList.length === 0 };
    if (cur.measures.length && cur.left + cur.sum + M.width > avail) {
      sysList.push(cur);
      cur = { measures: [], sum: 0, left: leftFor(M.mi, false), first: false };
    }
    cur.measures.push(M); cur.sum += M.width;
  });
  if (cur) sysList.push(cur);
  // 3. גבהים
  const trackH = STAFF_H + 44 + (showLyrics ? 20 : 0) + 16;
  const sysGap = 26;
  const sysH = score.tracks.length * trackH;
  sysList.forEach((s, i) => {
    const isLast = i === sysList.length - 1;
    const room = avail - s.left;
    const scale = isLast ? Math.min(1.15, room / s.sum) : room / s.sum;
    let x = s.left + 8;
    s.y = 8 + i * (sysH + sysGap);
    s.x0 = 8; s.x1 = isLast ? x + s.sum * Math.max(0.5, scale) : 8 + avail;
    s.measures.forEach(M => {
      M.x = x; M.w = M.width * scale; M.sys = i;
      M.slotX = M.slots.map(sl => ({ beat: sl.beat, x: x + (M.padL + (sl.off - M.padL)) * scale + 10 * zoom, w: sl.w * scale }));
      x += M.w;
    });
    s.x1 = x;
  });
  const totalH = 8 + sysList.length * (sysH + sysGap);
  return { score, systems: sysList, meas, trackH, sysH, width: Math.max(avail + 16, ...sysList.map(s => s.x1 + 12)), height: totalH, showLyrics, zoom };
}

// ---- מיקום של ביט על המסך ----
export function locate(layout, beat) {
  const M = layout.meas;
  let m = M.length - 1;
  for (let i = 0; i < M.length; i++) if (beat < M[i].m.start + M[i].m.len - EPS) { m = i; break; }
  const mm = M[m];
  let x = mm.x;
  const sl = mm.slotX;
  if (beat <= sl[0].beat) x = mm.x + Math.max(0, (sl[0].x - mm.x)) * Math.max(0, Math.min(1, (beat - mm.m.start) / Math.max(EPS, sl[0].beat - mm.m.start || 1)));
  else {
    x = sl[sl.length - 1].x;
    for (let i = 0; i < sl.length; i++) {
      const nextBeat = i + 1 < sl.length ? sl[i + 1].beat : mm.m.start + mm.m.len;
      if (beat < nextBeat - EPS) {
        const nextX = i + 1 < sl.length ? sl[i + 1].x : mm.x + mm.w;
        x = sl[i].x + (nextX - sl[i].x) * (beat - sl[i].beat) / Math.max(EPS, nextBeat - sl[i].beat);
        break;
      }
    }
  }
  return { sys: mm.sys, x, measure: m };
}
export function beatAtMeasure(layout, mi) { return layout.meas[Math.max(0, Math.min(layout.meas.length - 1, mi))].m.start; }

// ---- ציור ----
export function drawScore(svg, layout, o = {}) {
  svg.innerHTML = '';
  svg.setAttribute('width', layout.width); svg.setAttribute('height', layout.height);
  svg.setAttribute('viewBox', `0 0 ${layout.width} ${layout.height}`);
  const { score, systems, trackH } = layout;
  const suspect = new Set(score.suspect.map(s => s.track + ':' + s.measure));
  const noteEls = score.tracks.map(() => []);
  const colors = o.colors || [];
  const names = o.names || score.tracks.map(t => t.name);
  const zoom = layout.zoom;

  systems.forEach((s, si) => {
    const g = el('g', {}, svg);
    const sysTop = s.y;
    // רקע תיבות (מגע + סימון חשד)
    s.measures.forEach(M => {
      const r = el('rect', { x: M.x, y: sysTop, width: M.w, height: layout.sysH, fill: 'transparent', 'data-m': M.mi, class: 'mrect' }, g);
    });
    score.tracks.forEach((t, ti) => {
      const top = sysTop + ti * trackH + 30;
      const bot = top + STAFF_H;
      const col = colors[ti] || '#222';
      const tg = el('g', {}, g);
      s.measures.forEach(M => { if (suspect.has(ti + ':' + M.mi)) el('rect', { x: M.x, y: top - 14, width: M.w, height: STAFF_H + 28, fill: '#e0556b', opacity: 0.1 }, tg); });
      for (let k = 0; k < 5; k++) el('line', { x1: s.x0, x2: s.x1, y1: top + k * GAP, y2: top + k * GAP, stroke: '#555', 'stroke-width': 1 }, tg);
      // שם הקול
      if (si === 0) el('text', { x: s.x0 + 2, y: top - 12, 'font-size': 11, fill: col, 'font-weight': 700, class: 'vname' }, tg, names[ti]);
      // מפתח, סימני סולם, משקל
      const clefSize = (t.clef === 'G' ? 4.0 : 3.1) * GAP;
      el('text', { x: s.x0 + 4, y: t.clef === 'G' ? bot - 3 : top + 2.7 * GAP, 'font-size': clefSize, fill: '#222', 'font-family': '"Noto Music","Segoe UI Symbol","Apple Symbols","Bravura Text",serif' }, tg, t.clef === 'G' ? '𝄞' : '𝄢');
      const base = t.clef === 'G' ? 30 : 18;
      const yOf = d => bot - (d - base) * GAP / 2;
      const firstM = s.measures[0].m;
      const fifths = firstM.fifths || 0;
      const kd = (fifths > 0 ? KEY_SHARPS : KEY_FLATS)[t.clef];
      for (let i = 0; i < Math.abs(fifths); i++) el('text', { x: s.x0 + 34 * zoom + i * 9, y: yOf(kd[i]) + 4, 'font-size': 14, fill: '#222' }, tg, fifths > 0 ? '♯' : '♭');
      if (s.first) {
        const tx = s.x0 + (34 + Math.abs(fifths) * 9 + 6) * zoom;
        el('text', { x: tx, y: top + 2 * GAP - 1, 'font-size': 19, 'font-weight': 700, fill: '#222', 'text-anchor': 'middle', 'font-family': 'serif' }, tg, String(firstM.beats));
        el('text', { x: tx, y: top + 4 * GAP - 1, 'font-size': 19, 'font-weight': 700, fill: '#222', 'text-anchor': 'middle', 'font-family': 'serif' }, tg, String(firstM.beatType));
      }
      // קווי תיבה
      s.measures.forEach(M => {
        const last = M.mi === score.measures.length - 1;
        const xr = M.x + M.w;
        el('line', { x1: xr, x2: xr, y1: top, y2: bot, stroke: '#333', 'stroke-width': last ? 2.6 : 1.2 }, tg);
        if (last) el('line', { x1: xr - 4, x2: xr - 4, y1: top, y2: bot, stroke: '#333', 'stroke-width': 1 }, tg);
        if (ti === 0 && (M === s.measures[0] || true)) el('text', { x: M.x + 3, y: top - 14 - (si === 0 ? 14 : 0) + (si === 0 ? 0 : 0), 'font-size': 9, fill: '#999' }, tg, M === s.measures[0] || (M.mi + 1) % 4 === 1 ? String(M.m.number) : '');
      });
      // תווים
      const mByBeat = [];
      s.measures.forEach(M => M.slotX.forEach(sl => mByBeat.push([M, sl])));
      t.notes.forEach((n, ni) => {
        const M = s.measures.find(m => n.beat >= m.m.start - EPS && n.beat < m.m.start + m.m.len - EPS);
        if (!M) return;
        const sl = M.slotX.find(q => Math.abs(q.beat - n.beat) < EPS);
        if (!sl) return;
        const x = sl.x;
        if (n.rest) { drawRest(tg, x, top, n.dur); return; }
        const y = yOf(n.d);
        for (let d = base - 2; d >= n.d; d -= 2) el('line', { x1: x - 9, x2: x + 9, y1: yOf(d), y2: yOf(d), stroke: '#333' }, tg);
        for (let d = base + 10; d <= n.d; d += 2) el('line', { x1: x - 9, x2: x + 9, y1: yOf(d), y2: yOf(d), stroke: '#333' }, tg);
        const ng = el('g', { 'data-t': ti, 'data-n': ni, style: 'cursor:pointer', class: 'note' }, tg);
        const filled = n.dur < 2 - EPS;
        el('ellipse', { cx: x, cy: y, rx: 6.2, ry: 4.5, transform: `rotate(-20 ${x} ${y})`, fill: filled ? col : '#fbfaf5', stroke: col, 'stroke-width': 1.8, class: 'head' }, ng);
        el('circle', { cx: x, cy: y, r: 12, fill: 'transparent' }, ng);
        if (n.dur < 4 - EPS) {
          const up = n.d < base + 4;
          const sx = up ? x + 5.6 : x - 5.6, ey = up ? y - 31 : y + 31;
          el('line', { x1: sx, x2: sx, y1: y, y2: ey, stroke: col, 'stroke-width': 1.5 }, ng);
          const flags = n.dur <= 0.5 + EPS ? (n.dur <= 0.25 + EPS ? 2 : 1) : 0;
          for (let f = 0; f < flags; f++) {
            const fy = up ? ey + f * 6 : ey - f * 6;
            el('path', { d: up ? `M${sx} ${fy} q9 6 5 16` : `M${sx} ${fy} q9 -6 5 -16`, fill: 'none', stroke: col, 'stroke-width': 1.8 }, ng);
          }
        }
        if ([0.75, 1.5, 3, 6].some(v => Math.abs(n.dur - v) < 1e-3)) el('circle', { cx: x + 11, cy: y - ((n.d - base) % 2 === 0 ? 4 : 0), r: 1.8, fill: col }, ng);
        const ka = keyAlterFor(M.m.fifths || 0, n.step);
        if (n.alter !== ka) el('text', { x: x - 20, y: y + 5, 'font-size': 15, fill: col }, ng, n.alter > 0 ? '♯' : n.alter < 0 ? '♭' : '♮');
        if (o.letters) el('text', { x, y: bot + 38, 'text-anchor': 'middle', 'font-size': 10, fill: col, 'font-weight': 600 }, tg, o.letters(n));
        if (layout.showLyrics && n.lyric) el('text', { x, y: bot + 36 + (o.letters ? 12 : 0), 'text-anchor': 'middle', 'font-size': 13, fill: '#333', direction: 'rtl', style: 'unicode-bidi:plaintext' }, tg, n.lyric + (n.syl === 'begin' || n.syl === 'middle' ? '-' : ''));
        noteEls[ti][ni] = ng;
      });
    });
    // קו חיבור שמאלי
    const y0 = sysTop + 30, y1 = sysTop + (score.tracks.length - 1) * trackH + 30 + STAFF_H;
    el('line', { x1: s.x0, x2: s.x0, y1: y0, y2: y1, stroke: '#333', 'stroke-width': 1.6 }, g);
  });
  const ph = el('line', { x1: 0, x2: 0, y1: 0, y2: 0, stroke: '#e0556b', 'stroke-width': 2.2, opacity: 0, class: 'playhead', 'pointer-events': 'none' }, svg);
  return { noteEls, playhead: ph };
}

function drawRest(g, x, top, dur) {
  const c = '#666';
  if (dur >= 4 - EPS) el('rect', { x: x - 6, y: top + GAP, width: 12, height: 5, fill: c }, g);
  else if (dur >= 2 - EPS) el('rect', { x: x - 6, y: top + 2 * GAP - 5, width: 12, height: 5, fill: c }, g);
  else if (dur >= 1 - EPS) el('path', { d: `M${x - 3} ${top + 8} l7 8 l-6 6 l7 8`, fill: 'none', stroke: c, 'stroke-width': 2.2 }, g);
  else el('path', { d: `M${x + 2} ${top + 12} q-6 0 -4 5 q1 2 5 -1 l-5 12`, fill: 'none', stroke: c, 'stroke-width': 1.8 }, g);
}

export function placePlayhead(layout, handles, beat) {
  const { sys, x } = locate(layout, Math.max(0, beat));
  const s = layout.systems[sys];
  const ph = handles.playhead;
  ph.setAttribute('x1', x); ph.setAttribute('x2', x);
  ph.setAttribute('y1', s.y + 10); ph.setAttribute('y2', s.y + layout.sysH - 12);
  ph.setAttribute('opacity', 0.85);
  return { y: s.y, h: layout.sysH, sys };
}
