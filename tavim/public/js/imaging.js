// עיבוד תמונה טהור (ללא DOM): עובד גם בדפדפן וגם ב-Node לבדיקות.
// כל התמונות כאן הן גווני אפור: Uint8ClampedArray באורך w*h.

export function boxDown(src, w, h, f) {
  const sw = Math.max(1, Math.floor(w / f)), sh = Math.max(1, Math.floor(h / f));
  const out = new Uint8ClampedArray(sw * sh);
  for (let y = 0; y < sh; y++) for (let x = 0; x < sw; x++) {
    let s = 0, c = 0;
    for (let j = 0; j < f; j++) { const yy = y * f + j; if (yy >= h) break; const row = yy * w + x * f; for (let i = 0; i < f; i++) { if (x * f + i >= w) break; s += src[row + i]; c++; } }
    out[y * sw + x] = s / c;
  }
  return { data: out, w: sw, h: sh };
}
export function resizeBilinear(src, sw, sh, w, h) {
  const out = new Uint8ClampedArray(w * h);
  const xr = sw > 1 ? (sw - 1) / Math.max(1, w - 1) : 0, yr = sh > 1 ? (sh - 1) / Math.max(1, h - 1) : 0;
  for (let y = 0; y < h; y++) {
    const fy = y * yr, y0 = Math.floor(fy), y1 = Math.min(sh - 1, y0 + 1), wy = fy - y0;
    for (let x = 0; x < w; x++) {
      const fx = x * xr, x0 = Math.floor(fx), x1 = Math.min(sw - 1, x0 + 1), wx = fx - x0;
      const a = src[y0 * sw + x0], b = src[y0 * sw + x1], c = src[y1 * sw + x0], d = src[y1 * sw + x1];
      out[y * w + x] = (a * (1 - wx) + b * wx) * (1 - wy) + (c * (1 - wx) + d * wx) * wy;
    }
  }
  return out;
}
function maxFilter(src, w, h, r) {
  const tmp = new Uint8ClampedArray(src.length), out = new Uint8ClampedArray(src.length);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let m = 0; const a = Math.max(0, x - r), b = Math.min(w - 1, x + r);
    for (let i = a; i <= b; i++) { const v = src[y * w + i]; if (v > m) m = v; }
    tmp[y * w + x] = m;
  }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let m = 0; const a = Math.max(0, y - r), b = Math.min(h - 1, y + r);
    for (let j = a; j <= b; j++) { const v = tmp[j * w + x]; if (v > m) m = v; }
    out[y * w + x] = m;
  }
  return out;
}
function boxBlur(src, w, h, r) {
  const tmp = new Float32Array(src.length), out = new Uint8ClampedArray(src.length);
  for (let y = 0; y < h; y++) {
    let s = 0, c = 0;
    for (let x = -r; x < w; x++) {
      const add = x + r, rem = x - r - 1;
      if (add < w) { s += src[y * w + add]; c++; }
      if (rem >= 0) { s -= src[y * w + rem]; c--; }
      if (x >= 0) tmp[y * w + x] = s / c;
    }
  }
  for (let x = 0; x < w; x++) {
    let s = 0, c = 0;
    for (let y = -r; y < h; y++) {
      const add = y + r, rem = y - r - 1;
      if (add < h) { s += tmp[add * w + x]; c++; }
      if (rem >= 0) { s -= tmp[rem * w + x]; c--; }
      if (y >= 0) out[y * w + x] = s / c;
    }
  }
  return out;
}

// הסרת צללים: מעריכים את בהירות הנייר (בלי הדיו) ומחלקים בה
export function flatten(gray, w, h) {
  const f = Math.max(2, Math.round(Math.max(w, h) / 500));
  const s = boxDown(gray, w, h, f);
  const r = Math.max(3, Math.round(s.w / 40));
  const bgSmall = boxBlur(maxFilter(s.data, s.w, s.h, r), s.w, s.h, Math.max(1, r >> 1));
  const bg = resizeBilinear(bgSmall, s.w, s.h, w, h);
  const out = new Uint8ClampedArray(gray.length);
  for (let i = 0; i < gray.length; i++) { const v = gray[i] * 250 / (bg[i] + 1); out[i] = v > 255 ? 255 : v; }
  return out;
}

// איתור הדף (אזור בהיר גדול) וחיתוכו מהרקע. מחזיר {x,y,w,h} או null
export function findPageBox(gray, w, h) {
  const f = Math.max(2, Math.round(Math.max(w, h) / 160));
  const s = boxDown(gray, w, h, f);
  const sorted = Uint8Array.from(s.data).sort();
  const hi = sorted[Math.floor(sorted.length * 0.9)];
  const lo = sorted[Math.floor(sorted.length * 0.1)];
  if (hi - lo < 25) return null;
  const thr = (hi + lo) / 2 + (hi - lo) * 0.05;
  const rows = new Float32Array(s.h), cols = new Float32Array(s.w);
  for (let y = 0; y < s.h; y++) for (let x = 0; x < s.w; x++) if (s.data[y * s.w + x] > thr) { rows[y]++; cols[x]++; }
  const find = (arr, n) => { let a = 0, b = arr.length - 1; while (a < b && arr[a] < n * 0.5) a++; while (b > a && arr[b] < n * 0.5) b--; return [a, b]; };
  const [y0, y1] = find(rows, s.w), [x0, x1] = find(cols, s.h);
  if ((x1 - x0) * (y1 - y0) < s.w * s.h * 0.55) return null;
  const m = 1;
  const bx = Math.max(0, (x0 - m) * f), by = Math.max(0, (y0 - m) * f);
  const bw = Math.min(w - bx, (x1 - x0 + 2 * m + 1) * f), bh = Math.min(h - by, (y1 - y0 + 2 * m + 1) * f);
  return bw > w * 0.4 && bh > h * 0.4 ? { x: bx, y: by, w: bw, h: bh } : null;
}
export function cropGray(gray, w, h, r) {
  const x = Math.max(0, Math.round(r.x)), y = Math.max(0, Math.round(r.y));
  const cw = Math.min(w - x, Math.round(r.w)), ch = Math.min(h - y, Math.round(r.h));
  const out = new Uint8ClampedArray(cw * ch);
  for (let j = 0; j < ch; j++) out.set(gray.subarray((y + j) * w + x, (y + j) * w + x + cw), j * cw);
  return { data: out, w: cw, h: ch };
}

// זווית הטיה: הזווית שבה קווי החמשה הכי חדים בהיסטוגרמה אנכית
export function estimateSkew(gray, w, h) {
  const f = Math.max(1, Math.round(Math.max(w, h) / 900));
  const s = f > 1 ? boxDown(gray, w, h, f) : { data: gray, w, h };
  const pts = [];
  const step = Math.max(1, Math.floor((s.w * s.h) / 150000));
  for (let i = 0; i < s.data.length; i += step) if (s.data[i] < 140) pts.push(i % s.w, Math.floor(i / s.w));
  if (pts.length < 600) return 0;
  const score = a => {
    const rad = a * Math.PI / 180, sn = Math.sin(rad), cs = Math.cos(rad);
    const off = s.w + 4, bins = new Float32Array(s.h * 2 + s.w + 8);
    for (let i = 0; i < pts.length; i += 2) bins[Math.round(pts[i + 1] * cs + pts[i] * sn) + off]++;
    let sum = 0; for (let i = 0; i < bins.length; i++) sum += bins[i] * bins[i];
    return sum;
  };
  let best = 0, bs = -1;
  for (let a = -8; a <= 8; a += 0.5) { const v = score(a); if (v > bs) { bs = v; best = a; } }
  for (let a = best - 0.5; a <= best + 0.5; a += 0.1) { const v = score(a); if (v > bs) { bs = v; best = a; } }
  return Math.abs(best) < 0.15 ? 0 : best;
}
// סיבוב (מעלות, בכיוון השעון) סביב המרכז, רקע לבן
export function rotateGray(gray, w, h, deg) {
  if (!deg) return { data: gray, w, h };
  const rad = deg * Math.PI / 180, c = Math.cos(rad), s = Math.sin(rad);
  const out = new Uint8ClampedArray(w * h).fill(255);
  const cx = w / 2, cy = h / 2;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const dx = x - cx, dy = y - cy;
    const sx = c * dx + s * dy + cx, sy = -s * dx + c * dy + cy;
    if (sx < 0 || sy < 0 || sx >= w - 1 || sy >= h - 1) continue;
    const x0 = sx | 0, y0 = sy | 0, wx = sx - x0, wy = sy - y0, i = y0 * w + x0;
    out[y * w + x] = (gray[i] * (1 - wx) + gray[i + 1] * wx) * (1 - wy) + (gray[i + w] * (1 - wx) + gray[i + w + 1] * wx) * wy;
  }
  return { data: out, w, h };
}

// ---------- איתור חמשות ומערכות ----------
const median = a => { const b = [...a].sort((x, y) => x - y); return b[b.length >> 1]; };

function stavesInStrip(gray, w, h, xa, xb) {
  const DARK = 185, sw = xb - xa;
  const rowCount = new Float32Array(h);
  for (let y = 0; y < h; y++) { let c = 0; const o = y * w; for (let x = xa; x < xb; x++) if (gray[o + x] < DARK) c++; rowCount[y] = c; }
  const srt = Float32Array.from(rowCount).sort();
  const mx = srt[Math.floor(srt.length * 0.965)];
  if (mx < sw * 0.3) return { staves: [], spacing: 0 };
  const thr = mx * 0.4, lines = [];
  for (let y = 0; y < h; y++) {
    if (rowCount[y] > thr) { let y1 = y; while (y1 + 1 < h && rowCount[y1 + 1] > thr) y1++; lines.push((y + y1) / 2); y = y1; }
  }
  if (lines.length < 5) return { staves: [], spacing: 0 };
  const gaps = []; for (let i = 1; i < lines.length; i++) gaps.push(lines[i] - lines[i - 1]);
  const small = gaps.filter(g => g < h * 0.03);
  const spacing = median(small.length ? small : gaps);
  const staves = [];
  for (let i = 0; i + 4 < lines.length; i++) {
    const avg = (lines[i + 4] - lines[i]) / 4;
    if (avg < 5 || avg > h * 0.03) continue;
    let ok = true;
    for (let k = 1; k <= 4; k++) { const g = lines[i + k] - lines[i + k - 1]; if (g < avg * 0.75 || g > avg * 1.3) { ok = false; break; } }
    if (ok) { staves.push({ top: lines[i], bottom: lines[i + 4] }); i += 4; }
  }
  return { staves, spacing };
}

// חמשות: מזהים בפסים אנכיים צרים (עמיד לתמונה מוטה/מעוקמת) ומאחדים לפי חפיפה בציר y
export function findStaves(gray, w, h) {
  const N = 8, res = [];
  for (let i = 0; i < N; i++) res.push(stavesInStrip(gray, w, h, Math.floor(i * w / N), Math.floor((i + 1) * w / N)));
  const good = res.filter(r => r.staves.length);
  if (!good.length) return { staves: [], spacing: 0 };
  const spacing = median(good.map(r => r.spacing));
  const all = [];
  good.forEach(r => r.staves.forEach(st => all.push({ top: st.top, bottom: st.bottom, c: (st.top + st.bottom) / 2 })));
  all.sort((a, b) => a.c - b.c);
  const clusters = [];
  for (const st of all) {
    const cl = clusters[clusters.length - 1];
    if (cl && st.c - cl.c < spacing * 3.5) { cl.top = Math.min(cl.top, st.top); cl.bottom = Math.max(cl.bottom, st.bottom); cl.n++; cl.c = (cl.top + cl.bottom) / 2; }
    else clusters.push({ top: st.top, bottom: st.bottom, c: st.c, n: 1 });
  }
  const base = clusters.filter(c => c.n >= 2).map(c => ({ top: c.top, bottom: c.bottom }));
  const DARK = 165;
  base.forEach(st => {
    let x0 = w, x1 = 0;
    const need = Math.round(spacing * 6);
    for (const y of [st.top, (st.top + st.bottom) / 2, st.bottom].map(Math.round)) {
      const dk = x => gray[(y - 1) * w + x] < DARK || gray[y * w + x] < DARK || gray[(y + 1) * w + x] < DARK;
      let run = 0, miss = 0, a = -1;
      for (let x = 0; x < w; x++) { if (dk(x)) { miss = 0; run++; if (run >= need) { a = x - run + 1; break; } } else if (++miss > 3) { run = 0; miss = 0; } else run++; }
      run = 0; miss = 0; let b = -1;
      for (let x = w - 1; x >= 0; x--) { if (dk(x)) { miss = 0; run++; if (run >= need) { b = x + run - 1; break; } } else if (++miss > 3) { run = 0; miss = 0; } else run++; }
      if (a >= 0 && a < x0) x0 = a; if (b > x1) x1 = b;
    }
    st.x0 = x0; st.x1 = Math.max(x1, x0 + 1);
  });
  return { staves: base, spacing };
}

// האם שתי חמשות מחוברות בקו מערכת אנכי בצד שמאל (אותה מערכת)?
export function connScore(gray, w, a, b, spacing) {
  const y0 = Math.ceil(a.bottom + 1), y1 = Math.floor(b.top - 1);
  if (y1 - y0 < 3) return 1;
  const xs = Math.round(Math.min(a.x0, b.x0));
  let best = 0;
  for (let x = Math.max(0, xs - Math.round(spacing * 3)); x <= Math.min(w - 1, xs + Math.round(spacing * 5)); x++) {
    let run = 0, mx = 0;
    for (let y = y0; y <= y1; y++) { if (gray[y * w + x] < 170) { run++; if (run > mx) mx = run; } else run = 0; }
    best = Math.max(best, mx / (y1 - y0 + 1));
  }
  return best;
}

let opts_debug = null;
export function setDebug(o) { opts_debug = o; }
export function groupSystems(gray, w, h, staves, spacing, perSystem = 0) {
  if (!staves.length) return { systems: [], method: 'none' };
  let groups = [[staves[0]]];
  let method = 'barline';
  if (perSystem > 0) {
    method = 'count'; groups = [];
    for (let i = 0; i < staves.length; i += perSystem) groups.push(staves.slice(i, i + perSystem));
  } else {
    const sc = [];
    for (let i = 1; i < staves.length; i++) sc.push(connScore(gray, w, staves[i - 1], staves[i], spacing));
    if (opts_debug) opts_debug.scores = sc;
    const lo = Math.min(...sc), hi = Math.max(...sc);
    const cut = (lo + hi) / 2;
    if (hi - lo < 0.15) method = 'unknown';
    // גודל מערכת שכיח: אורך רצף מחוברים בביטחון (ציון>0.9) + 1
    const runs = []; let cur = 1;
    for (let i = 0; i < sc.length; i++) { if (sc[i] > 0.9) cur++; else { runs.push(cur); cur = 1; } }
    runs.push(cur);
    const freq = {}; runs.filter(n => n > 1).forEach(n => freq[n] = (freq[n] || 0) + 1);
    const best = Object.keys(freq).sort((a, b) => freq[b] - freq[a])[0];
    if (best && staves.length % +best === 0) {
      method = 'modal'; groups = [];
      for (let i = 0; i < staves.length; i += +best) groups.push(staves.slice(i, i + +best));
    } else
    for (let i = 1; i < staves.length; i++) {
      if (hi - lo >= 0.15 && sc[i - 1] > cut) groups[groups.length - 1].push(staves[i]); else groups.push([staves[i]]);
    }
  }
  const x0 = Math.min(...staves.map(s => s.x0)), x1 = Math.max(...staves.map(s => s.x1));
  const systems = groups.map((g, i) => {
    const top = g[0].top, bottom = g[g.length - 1].bottom;
    const prevB = i > 0 ? groups[i - 1][groups[i - 1].length - 1].bottom : 0;
    const nextT = i + 1 < groups.length ? groups[i + 1][0].top : h;
    const y0 = Math.max(prevB + (top - prevB) * 0.35, top - spacing * 6, 0);
    const y1 = Math.min(bottom + spacing * 7.5, bottom + (nextT - bottom) * 0.72, h);
    const gx0 = Math.min(...g.map(s => s.x0)), gx1 = Math.max(...g.map(s => s.x1));
    return { staves: g, voices: g.length, x: Math.max(0, gx0 - spacing * 9), y: y0, w: Math.min(w, gx1 + spacing * 2) - Math.max(0, gx0 - spacing * 9), h: y1 - y0, spacing };
  });
  return { systems, method, x0, x1 };
}

// כל השרשרת על תמונת אפור גולמית. מחזיר {gray,w,h,systems,...}
export function analyzePage(gray0, w0, h0, opts = {}) {
  let g = gray0, w = w0, h = h0, cropped = false;
  const box = opts.crop === false ? null : findPageBox(g, w, h);
  if (box) { const m = Math.round(Math.min(box.w, box.h) * 0.004); const c = cropGray(g, w, h, { x: box.x + m, y: box.y + m, w: box.w - 2 * m, h: box.h - 2 * m }); g = c.data; w = c.w; h = c.h; cropped = true; }
  g = flatten(g, w, h);
  const angle = estimateSkew(g, w, h);
  if (angle) { const r = rotateGray(g, w, h, angle); g = r.data; }
  const { staves, spacing } = findStaves(g, w, h);
  const { systems, method } = groupSystems(g, w, h, staves, spacing, opts.perSystem || 0);
  return { gray: g, w, h, angle, cropped, staves, spacing, systems, method };
}
