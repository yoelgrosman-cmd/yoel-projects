import { parseMusicXML } from './musicxml.js';
import { layoutScore, drawScore, placePlayhead, beatAtMeasure } from './render.js';
import { getCtx, playTone, playClick, INSTRUMENTS, noteLabel, speak, stopSpeech } from './audio.js';
import * as api from './api.js';

const $ = (s, r = document) => r.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const COLORS = ['#2f6fdc', '#d9534f', '#1f9a63', '#c58a12', '#8a5bd6', '#cf4f95', '#0e8fa3', '#7a6a55'];
const EPS = 1e-6;
const view = $('#view');
let cleanup = null;               // מנקה את המסך הנוכחי
let cfg = { needsCode: false, omr: false };

function toast(msg, ms = 2600) {
  const t = $('#toast'); t.textContent = msg; t.classList.add('show');
  clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('show'), ms);
}
function setTop({ title, back, menu }) {
  $('#title').textContent = title || '🎼 לומדים תווים';
  $('#btnBack').hidden = !back;
  $('#btnMenu').hidden = !menu;
  $('#btnBack').onclick = () => (typeof back === 'string' ? (location.hash = back) : history.back());
}
function fmtDate(iso) { try { return new Date(iso).toLocaleDateString('he-IL'); } catch { return ''; } }

// ---------------- התקנה ----------------
let deferredInstall = null;
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); deferredInstall = e; $('#btnInstall').hidden = false; });
$('#btnInstall').onclick = async () => {
  if (!deferredInstall) return;
  deferredInstall.prompt(); await deferredInstall.userChoice; deferredInstall = null; $('#btnInstall').hidden = true;
};
window.addEventListener('appinstalled', () => { $('#btnInstall').hidden = true; });
if ('serviceWorker' in navigator && !api.isNative()) navigator.serviceWorker.register('/sw.js').catch(() => {});

// ---------------- ניתוב ----------------
async function route() {
  if (cleanup) { try { cleanup(); } catch {} cleanup = null; }
  const h = location.hash.replace(/^#/, '') || '/';
  try {
    if (h === '/') await viewLibrary();
    else if (h === '/add') await viewAdd();
    else if (h === '/server') await viewServer();
    else if (h === '/sample') await viewPlayer({ sample: true });
    else if (h.startsWith('/p/')) await viewPlayer({ id: h.slice(3) });
    else location.hash = '#/';
  } catch (e) {
    if (e.status === 401) return askCode(route);
    const offline = /fetch|network|load failed/i.test(e.message);
    view.innerHTML = `<div class="page"><div class="card"><b>${offline ? 'אין חיבור לשרת' : 'שגיאה'}</b><p class="muted">${esc(offline ? 'בדקו שהשרת פועל ושאתם באותה רשת (או שהכתובת נכונה).' : e.message)}</p>
      <div class="row"><button class="primary" id="eRetry">נסו שוב</button>${api.isNative() || api.getServer() ? '<button id="eSrv">הגדרות שרת</button>' : ''}<button id="eSample">נסו דוגמה</button></div></div></div>`;
    $('#eRetry').onclick = () => route();
    if ($('#eSrv')) $('#eSrv').onclick = () => (location.hash = '#/server');
    $('#eSample').onclick = () => (location.hash = '#/sample');
  }
}
window.addEventListener('hashchange', route);

function askCode(then) {
  const code = prompt('הכניסו את קוד הגישה של המקהלה:');
  if (code == null) return;
  api.setCode(code.trim());
  api.check().then(() => then()).catch(() => { toast('הקוד שגוי'); askCode(then); });
}

// ---------------- ספרייה ----------------
async function viewLibrary() {
  if (api.isNative() && !api.getServer()) { location.hash = '#/server'; return; }
  setTop({ title: '🎼 לומדים תווים', menu: api.isNative() || !!api.getServer() });
  $('#btnMenu').onclick = () => (location.hash = '#/server');
  view.innerHTML = `<div class="page" id="lib"><div class="spin"></div></div>
    <button class="primary fab" id="fabAdd">＋ הוספת קטע</button>`;
  $('#fabAdd').onclick = () => (location.hash = '#/add');
  let timer = null;
  const load = async () => {
    const pieces = await api.list();
    const box = $('#lib'); if (!box) return;
    if (!pieces.length) {
      box.innerHTML = `<div class="empty"><div class="big">🎼</div>
        <h2>הספרייה ריקה</h2>
        <p class="muted">צלמו דף תווים או העלו קובץ, והוא יישמר כאן לתרגול.</p>
        <p><button id="sampleBtn">נסו דוגמה (4 קולות)</button></p></div>`;
      $('#sampleBtn').onclick = () => (location.hash = '#/sample');
    } else {
      box.innerHTML = pieces.map(p => `
        <div class="card piece" data-id="${p.id}">
          <div style="font-size:34px">${p.status === 'ready' ? '🎵' : p.status === 'error' ? '⚠️' : '⏳'}</div>
          <div class="meta"><div class="name">${esc(p.title)}</div>
            <div class="muted">${badge(p)} ${fmtDate(p.created)}${p.report ? ` · ${p.report.parts} חלקים, ${p.report.measures} תיבות` : ''}</div></div>
          <div class="muted">›</div></div>`).join('') +
        `<p class="muted" style="text-align:center"><a href="#/sample" style="color:var(--acc)">פתיחת הדוגמה</a></p>`;
      box.querySelectorAll('.piece').forEach(el => el.onclick = () => (location.hash = '#/p/' + el.dataset.id));
    }
    const busy = pieces.some(p => p.status === 'queued' || p.status === 'processing');
    timer = busy ? setTimeout(() => load().catch(() => {}), 3000) : null;
  };
  cleanup = () => clearTimeout(timer);
  await load();
}
function badge(p) {
  if (p.status === 'ready') return '<span class="badge b-ready">מוכן</span>';
  if (p.status === 'error') return '<span class="badge b-err">שגיאה</span>';
  return `<span class="badge b-proc">${esc(p.stage || 'בעיבוד')}</span>`;
}

// ---------------- הגדרות שרת (אפליקציית אנדרואיד) ----------------
async function viewServer() {
  setTop({ title: 'חיבור לשרת', back: api.getServer() ? '#/' : '#/sample' });
  view.innerHTML = `<div class="page">
    <div class="card">
      <p>האפליקציה בטלפון מתחברת לשרת שמחזיק את הספרייה ומזהה תווים: אפליקציית המחשב (אפשרות "שיתוף עם הטלפון") או שרת באינטרנט.</p>
      <label class="muted">כתובת השרת</label>
      <input type="text" id="srv" dir="ltr" placeholder="http://192.168.1.20:38600" value="${esc(api.getServer())}" autocapitalize="off" autocorrect="off" spellcheck="false">
      <p class="muted" id="srvMsg"></p>
      <div class="row"><button class="primary grow" id="srvGo">בדיקה וחיבור</button>
        <button id="srvSample">נסו דוגמה בלי שרת</button></div>
    </div></div>`;
  $('#srvSample').onclick = () => (location.hash = '#/sample');
  $('#srvGo').onclick = async () => {
    let u = $('#srv').value.trim();
    if (!u) return toast('הכניסו כתובת');
    if (!/^https?:\/\//i.test(u)) u = 'http://' + u;
    const prev = api.getServer();
    api.setServer(u); $('#srvMsg').textContent = 'בודק…';
    try {
      const c = await Promise.race([api.config(), new Promise((_, r) => setTimeout(() => r(new Error('timeout')), 8000))]);
      if (!c || c.version == null) throw new Error('bad');
      toast('מחובר ✓'); location.hash = '#/';
    } catch {
      api.setServer(prev); $('#srvMsg').textContent = 'לא הצלחתי להתחבר. בדקו שהכתובת נכונה, שהשרת פועל ושהטלפון באותה רשת.';
    }
  };
}

// ---------------- הוספה ----------------
async function viewAdd() {
  setTop({ title: 'הוספת קטע', back: '#/' });
  cfg = await api.config().catch(() => cfg);
  let files = [];
  view.innerHTML = `<div class="page">
    <div class="card">
      <label class="muted">שם הקטע (לא חובה)</label>
      <input type="text" id="ttl" placeholder="למשל: שירת הים">
    </div>
    <div class="card">
      <div class="row">
        <button class="primary grow" id="btnCam">📷 צילום דף</button>
        <button class="grow" id="btnPick">📁 בחירת קבצים</button>
      </div>
      <input type="file" id="fCam" accept="image/*" capture="environment" hidden>
      <input type="file" id="fPick" accept="image/*,application/pdf,.pdf,.xml,.musicxml,.mxl" multiple hidden>
      <div id="thumbs" class="thumbs"></div>
      <p class="muted" id="hint">אפשר להוסיף כמה עמודים. הסדר שמוצג הוא סדר הקריאה.</p>
    </div>
    <div class="card muted">
      <b>הכי מדויק: סריקה.</b> סרקו את הדף ל-PDF ברזולוציה 300 DPI (אפליקציית סריקה בטלפון כמו "סריקה" ב-Google Drive או ב-Notes של אייפון, או סורק רגיל) והעלו את ה-PDF.
      <br><b>אם מצלמים:</b> אור אחיד בלי צל, הדף ישר ומלא את המסגרת, ורזולוציה מלאה.
      קובץ MusicXML נותן תוצאה מושלמת.
    </div>
    ${cfg.omr ? '' : '<div class="banner err" style="border-radius:10px;margin-bottom:12px">זיהוי תווים מתמונה לא מותקן בשרת הזה. אפשר להעלות קובץ MusicXML (‎.xml / .musicxml / .mxl).</div>'}
    <div id="prog" hidden><div class="progress"><div></div></div><p class="muted" id="progTxt">מעלה…</p></div>
    <button class="primary" id="btnSend" style="width:100%" disabled>שליחה לזיהוי</button>
  </div>`;
  const thumbs = $('#thumbs'), send = $('#btnSend');
  const kind = f => /\.(xml|musicxml|mxl)$/i.test(f.name) ? 'score' : (/pdf$/i.test(f.name) || f.type === 'application/pdf') ? 'pdf' : 'image';
  const redraw = () => {
    thumbs.querySelectorAll('img').forEach(i => URL.revokeObjectURL(i.src));
    thumbs.innerHTML = '';
    files.forEach((f, i) => {
      const d = document.createElement('div'); d.className = 'thumb';
      const k = kind(f);
      d.innerHTML = (k === 'image' ? `<img alt="">` : `<div>${k === 'pdf' ? '📄 PDF' : '🎼 MusicXML'}<br><span class="muted">${esc(f.name)}</span></div>`) +
        `<button class="x" aria-label="הסרה">✕</button><span class="n">${i + 1}</span>`;
      if (k === 'image') d.querySelector('img').src = URL.createObjectURL(f);
      d.querySelector('.x').onclick = () => { files.splice(i, 1); redraw(); };
      thumbs.appendChild(d);
    });
    send.disabled = !files.length;
  };
  const addFiles = list => {
    const incoming = [...list];
    const kinds = new Set([...files, ...incoming].map(kind));
    if (kinds.has('score') && kinds.size > 1) return toast('אי אפשר לערבב קובץ תווים עם תמונות');
    if (kinds.has('pdf') && kinds.size > 1) return toast('אי אפשר לערבב PDF עם תמונות');
    files.push(...incoming);
    if (kinds.has('pdf') && files.length > 1) { files = files.slice(-1); toast('אפשר PDF אחד בכל פעם'); }
    if (kinds.has('score') && files.length > 1) { files = files.slice(-1); toast('אפשר קובץ תווים אחד בכל פעם'); }
    redraw();
  };
  $('#btnCam').onclick = () => $('#fCam').click();
  $('#btnPick').onclick = () => $('#fPick').click();
  $('#fCam').onchange = e => { addFiles(e.target.files); e.target.value = ''; };
  $('#fPick').onchange = e => { addFiles(e.target.files); e.target.value = ''; };
  send.onclick = async () => {
    if (!cfg.omr && files.some(f => kind(f) !== 'score')) return toast('השרת לא מזהה תמונות. העלו MusicXML.');
    send.disabled = true; $('#prog').hidden = false;
    try {
      const p = await api.upload(files, $('#ttl').value, r => { $('#prog .progress>div').style.width = Math.round(r * 100) + '%'; $('#progTxt').textContent = r < 1 ? 'מעלה…' : 'ההעלאה הסתיימה'; });
      location.hash = '#/p/' + p.id;
    } catch (e) {
      if (e.status === 401) { send.disabled = false; return askCode(() => send.click()); }
      toast(e.message, 5000); send.disabled = false; $('#prog').hidden = true;
    }
  };
  cleanup = () => thumbs.querySelectorAll('img').forEach(i => URL.revokeObjectURL(i.src));
}

// ---------------- נגן ----------------
const loadPrefs = id => { try { return JSON.parse(localStorage.getItem('mr:p:' + id)) || {}; } catch { return {}; } };
const savePrefs = (id, p) => { try { localStorage.setItem('mr:p:' + id, JSON.stringify(p)); } catch {} };

async function viewPlayer({ id, sample }) {
  setTop({ title: '…', back: '#/' });
  let meta = null, xml;
  if (sample) {
    xml = await (await fetch('/samples/ode-to-joy.musicxml')).text();
  } else {
    meta = await api.get(id);
    if (meta.status !== 'ready') return viewProcessing(id, meta);
    xml = await api.scoreText(id);
  }
  let score;
  try { score = parseMusicXML(xml); } catch (e) {
    view.innerHTML = `<div class="page"><div class="card">לא ניתן לקרוא את הקובץ: ${esc(e.message)}</div></div>`; return;
  }
  const key = sample ? 'sample' : id;
  const prefs = loadPrefs(key);
  const names = (meta && meta.voiceNames) || prefs.names || score.tracks.map(t => t.name);
  const P = {
    score, id, sample, meta,
    names: score.tracks.map((t, i) => names[i] || t.name),
    tr: score.tracks.map((t, i) => ({ mute: false, solo: false, vol: 0.85, inst: 'piano', ...(prefs.tr?.[i] || {}) })),
    myVoice: prefs.myVoice ?? -1, mode: prefs.mode || 'all',
    bpm: prefs.bpm || Math.min(220, Math.max(30, score.bpm)),
    metro: prefs.metro ?? true, countIn: prefs.countIn ?? true, speakMode: prefs.speakMode || 'off', speakTrack: prefs.speakTrack ?? 'auto',
    speakSound: prefs.speakSound ?? true, showNames: prefs.showNames ?? false, showLyrics: prefs.showLyrics ?? true, zoom: prefs.zoom || (window.innerWidth < 520 ? 0.85 : 1),
    loop: { on: false, from: 0, to: score.measures.length - 1 },
    pos: 0, playing: false, session: null, raf: 0, layout: null, handles: null, wake: null, lastActive: [],
  };
  const persist = () => savePrefs(key, { tr: P.tr, myVoice: P.myVoice, mode: P.mode, bpm: P.bpm, metro: P.metro, countIn: P.countIn, speakMode: P.speakMode, speakTrack: P.speakTrack, speakSound: P.speakSound, showNames: P.showNames, showLyrics: P.showLyrics, zoom: P.zoom, names: P.names });

  setTop({ title: meta?.title || score.title || 'דוגמה: אודה לשמחה', back: '#/', menu: !sample });
  const conf = score.confidence, nSus = score.suspect.length;
  view.innerHTML = `
    ${nSus ? `<div class="banner ${conf < 0.8 ? 'err' : ''}">⚠ ${nSus} קטעי תיבה נראים חשודים (מסומנים באדום). ייתכן שהתווים שם לא זוהו נכון.</div>` : ''}
    <div id="scoreScroll"><svg id="svg" xmlns="http://www.w3.org/2000/svg"></svg></div>
    <div id="info">לחצו על תו כדי לשמוע אותו. לחצו על תיבה כדי להתחיל ממנה.</div>
    <div id="bar">
      <button id="bPlay" class="primary play">▶ נגן</button>
      <button id="bStop" aria-label="עצור">■</button>
      <div class="bpm"><button id="bMinus" aria-label="האט">−</button><b id="bBpm"></b><button id="bPlus" aria-label="הגבר">＋</button></div>
      <button id="bMetro" class="chip" aria-pressed="true">מטרונום</button>
      <button id="bSet" aria-label="הגדרות" title="הגדרות">⚙</button>
    </div>
    <dialog id="dlg"><div class="in" id="dlgIn"></div></dialog>`;
  const svg = $('#svg'), scroller = $('#scoreScroll');

  // ---- ציור ----
  const colorOf = i => COLORS[i % COLORS.length];
  const redraw = () => {
    const w = scroller.clientWidth || 360;
    P.layout = layoutScore(score, w, { zoom: P.zoom, lyrics: P.showLyrics });
    P.handles = drawScore(svg, P.layout, {
      colors: score.tracks.map((_, i) => colorOf(i)), names: P.names,
      letters: P.showNames ? n => noteLabel(n, 'solfege').split(' ')[0] + (n.alter > 0 ? '♯' : n.alter < 0 ? '♭' : '') : null,
    });
    P.lastActive = [];
    placePlayhead(P.layout, P.handles, P.pos);
  };
  let rt; const onResize = () => { clearTimeout(rt); rt = setTimeout(() => { const keep = P.pos; redraw(); P.pos = keep; placePlayhead(P.layout, P.handles, P.pos); }, 150); };
  window.addEventListener('resize', onResize);

  // ---- חישובי עוצמה לפי מצב תרגול ----
  const anySolo = () => P.tr.some(t => t.solo);
  const gainOf = i => {
    const t = P.tr[i];
    if (t.mute) return 0;
    if (anySolo() && !t.solo) return 0;
    let v = t.vol;
    const mine = P.myVoice === i;
    if (P.myVoice >= 0) {
      if (P.mode === 'solo') return mine ? v : 0;
      if (P.mode === 'boost') return mine ? Math.min(1, v * 1.1) : v * 0.3;
      if (P.mode === 'minus') return mine ? 0 : v;
    }
    return v;
  };
  const speakIdx = () => {
    if (P.speakTrack === 'auto') {
      if (P.myVoice >= 0) return P.myVoice;
      const i = score.tracks.findIndex((_, k) => gainOf(k) > 0); return i < 0 ? 0 : i;
    }
    return +P.speakTrack;
  };

  // ---- ניגון ----
  const measureIndexAt = b => { const M = score.measures; for (let i = M.length - 1; i >= 0; i--) if (b >= M[i].start - EPS) return i; return 0; };
  const endOfMeasure = mi => score.measures[mi].start + score.measures[mi].len;
  function stopNodes() {
    cancelAnimationFrame(P.raf);
    if (P.session) { try { P.session.out.gain.cancelScheduledValues(0); P.session.out.gain.value = 0; P.session.out.disconnect(); } catch {} P.session = null; }
    stopSpeech();
  }
  function start({ noCount = false } = {}) {
    const c = getCtx(); stopNodes();
    const spb = 60 / P.bpm;
    const endBeat = P.loop.on ? endOfMeasure(P.loop.to) : score.total;
    if (P.pos >= endBeat - EPS || (P.loop.on && P.pos < score.measures[P.loop.from].start - EPS)) P.pos = P.loop.on ? score.measures[P.loop.from].start : 0;
    const mi = measureIndexAt(P.pos), m = score.measures[mi];
    const atBar = Math.abs(P.pos - m.start) < 1e-3;
    const cb = (P.countIn && !noCount && atBar) ? m.beats * 4 / m.beatType : 0;
    const out = c.createGain(); const comp = c.createDynamicsCompressor();
    out.connect(comp); comp.connect(c.destination);
    const t0 = c.currentTime + 0.15, origin = P.pos - cb;
    const when = b => t0 + (b - origin) * spb;
    const withSound = P.speakMode === 'off' || P.speakSound;
    score.tracks.forEach((t, ti) => {
      const g = gainOf(ti); if (g <= 0 || !withSound) return;
      t.notes.forEach(n => { if (!n.rest && n.beat >= P.pos - EPS && n.beat < endBeat - EPS) playTone(c, out, when(n.beat), n.dur * spb * 0.97, n.midi, g, P.tr[ti].inst); });
    });
    if (P.metro) {
      const starts = new Set(score.measures.map(x => Math.round(x.start * 1000)));
      const step = score.clickEvery;
      for (let k = 0; ; k++) {
        const b = origin + k * step; if (b >= endBeat - EPS) break;
        const accent = b < P.pos - EPS ? k === 0 : starts.has(Math.round(b * 1000));
        playClick(c, out, when(b), accent);
      }
    }
    let speakList = [];
    if (P.speakMode !== 'off') { const ti = speakIdx(); speakList = score.tracks[ti].notes.filter(n => !n.rest && n.beat >= P.pos - EPS && n.beat < endBeat - EPS); }
    P.session = { out, t0, origin, spb, endBeat, speakList, si: 0 };
    P.playing = true; $('#bPlay').textContent = '⏸ השהה';
    if (navigator.wakeLock) navigator.wakeLock.request('screen').then(w => (P.wake = w)).catch(() => {});
    tick();
  }
  function tick() {
    if (!P.playing) return;
    const s = P.session, c = getCtx();
    const beat = s.origin + (c.currentTime - s.t0) / s.spb;
    while (s.si < s.speakList.length && beat >= s.speakList[s.si].beat - 0.04) {
      speak(noteLabel(s.speakList[s.si], P.speakMode), P.speakMode === 'solfege' ? 'he-IL' : 'en-US'); s.si++;
    }
    if (beat >= s.endBeat) {
      if (P.loop.on) { P.pos = score.measures[P.loop.from].start; start({ noCount: true }); return; }
      stop(); return;
    }
    if (beat >= 0 && beat >= P.pos - 1e-9 && beat > (P._cur ?? -1)) P._cur = beat;
    const cur = Math.max(P.pos, beat);
    P._cur = cur;
    const pl = placePlayhead(P.layout, P.handles, cur);
    highlight(cur);
    const sr = scroller.getBoundingClientRect();
    const svgTop = svg.getBoundingClientRect().top - sr.top;       // היסט הציור בתוך אזור הגלילה
    const y0 = svgTop + pl.y, y1 = y0 + pl.h;
    if (y0 < 0 || y1 > sr.height) scroller.scrollBy({ top: y0 - 12, behavior: 'smooth' });
    P.raf = requestAnimationFrame(tick);
  }
  function highlight(beat) {
    score.tracks.forEach((t, ti) => {
      const notes = t.notes; let lo = 0, hi = notes.length - 1, idx = -1;
      while (lo <= hi) { const mid = (lo + hi) >> 1; if (notes[mid].beat <= beat + 1e-6) { idx = mid; lo = mid + 1; } else hi = mid - 1; }
      let act = -1;
      if (idx >= 0 && !notes[idx].rest && beat < notes[idx].beat + notes[idx].dur - 1e-6) act = idx;
      const prev = P.lastActive[ti];
      if (prev === act) return;
      if (prev != null && prev >= 0 && P.handles.noteEls[ti][prev]) P.handles.noteEls[ti][prev].classList.remove('on');
      if (act >= 0 && P.handles.noteEls[ti][act]) P.handles.noteEls[ti][act].classList.add('on');
      P.lastActive[ti] = act;
    });
  }
  function clearHighlight() {
    P.lastActive.forEach((a, ti) => { if (a >= 0 && P.handles.noteEls[ti][a]) P.handles.noteEls[ti][a].classList.remove('on'); });
    P.lastActive = [];
  }
  function pause() {
    const keep = P._cur ?? P.pos;
    P.playing = false; stopNodes(); P.pos = Math.max(0, keep); $('#bPlay').textContent = '▶ נגן';
    if (P.wake) { P.wake.release().catch(() => {}); P.wake = null; }
  }
  function stop() {
    P.playing = false; stopNodes(); P._cur = 0; P.pos = P.loop.on ? score.measures[P.loop.from].start : 0;
    $('#bPlay').textContent = '▶ נגן'; clearHighlight(); placePlayhead(P.layout, P.handles, P.pos);
    if (P.wake) { P.wake.release().catch(() => {}); P.wake = null; }
    scroller.scrollTo({ top: 0, behavior: 'smooth' });
  }
  const restart = () => { if (P.playing) { P.pos = P._cur ?? P.pos; start({ noCount: true }); } };
  cleanup = () => { P.playing = false; stopNodes(); window.removeEventListener('resize', onResize); document.removeEventListener('keydown', onKey); if (P.wake) P.wake.release().catch(() => {}); };

  // ---- אינטראקציה ----
  svg.addEventListener('click', e => {
    const ng = e.target.closest('.note');
    if (ng) {
      const ti = +ng.dataset.t, n = score.tracks[ti].notes[+ng.dataset.n];
      const c = getCtx(); const out = c.createGain(); out.connect(c.destination);
      playTone(c, out, c.currentTime + 0.02, 0.7, n.midi, 0.9, P.tr[ti].inst);
      if (P.speakMode !== 'off') speak(noteLabel(n, P.speakMode), P.speakMode === 'solfege' ? 'he-IL' : 'en-US');
      $('#info').innerHTML = `<b>${noteLabel(n, 'solfege')}</b> &nbsp;(${n.step}${n.oct}${n.alter > 0 ? '♯' : n.alter < 0 ? '♭' : ''}) — ${esc(P.names[ti])}`;
      return;
    }
    const mr = e.target.closest('.mrect');
    if (mr) {
      const mi = +mr.dataset.m;
      P.pos = beatAtMeasure(P.layout, mi); P._cur = P.pos;
      if (P.loop.on) { P.loop.from = Math.min(mi, P.loop.to); }
      placePlayhead(P.layout, P.handles, P.pos);
      $('#info').textContent = `מתיבה ${score.measures[mi].number}`;
      if (P.playing) start({ noCount: true });
    }
  });
  $('#bPlay').onclick = () => (P.playing ? pause() : start());
  $('#bStop').onclick = stop;
  const setBpm = v => { P.bpm = Math.max(30, Math.min(220, Math.round(v))); $('#bBpm').textContent = P.bpm; persist(); restart(); };
  $('#bMinus').onclick = () => setBpm(P.bpm - 4);
  $('#bPlus').onclick = () => setBpm(P.bpm + 4);
  $('#bBpm').onclick = () => { const v = prompt('קצב (פעימות בדקה, 30–220):', P.bpm); if (v) setBpm(+v || P.bpm); };
  const metroBtn = $('#bMetro');
  const syncMetro = () => { metroBtn.classList.toggle('on', P.metro); metroBtn.setAttribute('aria-pressed', P.metro); };
  metroBtn.onclick = () => { P.metro = !P.metro; syncMetro(); persist(); restart(); };
  const onKey = e => {
    if (['INPUT', 'SELECT', 'TEXTAREA'].includes(e.target.tagName) || $('#dlg').open) return;
    if (e.code === 'Space') { e.preventDefault(); $('#bPlay').click(); }
    else if (e.key === '+' || e.key === '=') setBpm(P.bpm + 4);
    else if (e.key === '-') setBpm(P.bpm - 4);
  };
  document.addEventListener('keydown', onKey);
  $('#bBpm').textContent = P.bpm; syncMetro();
  $('#bSet').onclick = () => openSettings();
  $('#btnMenu').onclick = () => openMenu();

  // ---- מסך הגדרות ----
  function openSettings() {
    const d = $('#dlg'), box = $('#dlgIn');
    const modeBtn = (m, label) => `<button class="chip ${P.mode === m ? 'on' : ''}" data-mode="${m}">${label}</button>`;
    box.innerHTML = `
      <h3>התרגול שלי</h3>
      <div class="kv"><span>הקול שלי</span>
        <select id="sMy"><option value="-1">— לא נבחר —</option>${P.names.map((n, i) => `<option value="${i}" ${P.myVoice === i ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select></div>
      <div class="chips" id="sModes">
        ${modeBtn('all', 'כולם יחד')}${modeBtn('solo', 'רק הקול שלי')}${modeBtn('boost', 'הקול שלי בולט')}${modeBtn('minus', 'בלעדיי')}
      </div>
      <p class="muted">"בלעדיי": הקול שלי מושתק והאחרים מנגנים. כדי להשתמש ב-3 המצבים האחרונים בחרו קול.</p>

      <h3>קולות</h3>
      <div id="sVoices">${P.names.map((n, i) => `
        <div class="vrow" data-i="${i}">
          <div class="nm"><span class="dot" style="background:${colorOf(i)}"></span>${esc(n)}</div>
          <button class="chip ${P.tr[i].mute ? 'on' : ''}" data-act="mute">השתק</button>
          <button class="chip ${P.tr[i].solo ? 'on' : ''}" data-act="solo">סולו</button>
          <input type="range" min="0" max="1" step="0.05" value="${P.tr[i].vol}" data-act="vol" aria-label="עוצמה">
          <select data-act="inst">${Object.entries(INSTRUMENTS).map(([k, v]) => `<option value="${k}" ${P.tr[i].inst === k ? 'selected' : ''}>${v.label}</option>`).join('')}</select>
        </div>`).join('')}</div>

      <h3>קצב ומטרונום</h3>
      <label class="sw"><input type="checkbox" id="sCount" ${P.countIn ? 'checked' : ''}> ספירת פתיחה (תיבה שלמה)</label>
      <label class="sw"><input type="checkbox" id="sLoop" ${P.loop.on ? 'checked' : ''}> חזרה על קטע</label>
      <div class="kv"><span>מתיבה</span><input type="number" id="sFrom" min="1" max="${score.measures.length}" value="${P.loop.from + 1}"></div>
      <div class="kv"><span>עד תיבה</span><input type="number" id="sTo" min="1" max="${score.measures.length}" value="${P.loop.to + 1}"></div>

      <h3>הקראת שמות תווים</h3>
      <div class="kv"><span>סגנון</span><select id="sSpeak"><option value="off">כבוי</option><option value="solfege">דו רה מי</option><option value="letters">C D E</option></select></div>
      <div class="kv"><span>קול להקראה</span><select id="sSpeakT"><option value="auto">הקול שלי / הראשון שנשמע</option>${P.names.map((n, i) => `<option value="${i}">${esc(n)}</option>`).join('')}</select></div>
      <label class="sw"><input type="checkbox" id="sSpeakSound" ${P.speakSound ? 'checked' : ''}> להשמיע גם את צליל התו</label>

      <h3>תצוגה</h3>
      <label class="sw"><input type="checkbox" id="sNames" ${P.showNames ? 'checked' : ''}> שמות תווים מתחת לתווים</label>
      <label class="sw"><input type="checkbox" id="sLyr" ${P.showLyrics ? 'checked' : ''} ${score.tracks.some(t => t.hasLyrics) ? '' : 'disabled'}> מילים ${score.tracks.some(t => t.hasLyrics) ? '' : '(אין בקטע)'}</label>
      <div class="kv"><span>גודל</span><input type="range" id="sZoom" min="0.7" max="1.6" step="0.1" value="${P.zoom}"></div>

      <h3>שמות הקולות</h3>
      ${P.names.map((n, i) => `<div class="kv"><span style="flex:0 0 22px;color:${colorOf(i)}">●</span><input type="text" data-name="${i}" value="${esc(n)}"></div>`).join('')}

      <p><button class="primary" id="sClose" style="width:100%">סגירה</button></p>`;
    $('#sSpeak').value = P.speakMode; $('#sSpeakT').value = String(P.speakTrack);
    box.onclick = e => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.mode) {
        if (b.dataset.mode !== 'all' && P.myVoice < 0) return toast('קודם בחרו "הקול שלי"');
        P.mode = b.dataset.mode; box.querySelectorAll('[data-mode]').forEach(x => x.classList.toggle('on', x === b)); persist(); restart();
      }
      const row = b.closest('.vrow'); if (row && b.dataset.act) {
        const i = +row.dataset.i, a = b.dataset.act;
        P.tr[i][a] = !P.tr[i][a]; b.classList.toggle('on', P.tr[i][a]); persist(); restart();
      }
      if (b.id === 'sClose') d.close();
    };
    box.oninput = box.onchange = e => {
      const t = e.target, row = t.closest('.vrow');
      if (row) { const i = +row.dataset.i; if (t.dataset.act === 'vol') P.tr[i].vol = +t.value; if (t.dataset.act === 'inst') P.tr[i].inst = t.value; persist(); if (e.type === 'change') restart(); return; }
      if (t.id === 'sMy') { P.myVoice = +t.value; if (P.myVoice < 0) P.mode = 'all'; box.querySelectorAll('[data-mode]').forEach(x => x.classList.toggle('on', x.dataset.mode === P.mode)); }
      else if (t.id === 'sCount') P.countIn = t.checked;
      else if (t.id === 'sLoop' || t.id === 'sFrom' || t.id === 'sTo') {
        const n = score.measures.length;
        const f = Math.max(1, Math.min(n, +$('#sFrom').value || 1)), to = Math.max(f, Math.min(n, +$('#sTo').value || n));
        P.loop = { on: $('#sLoop').checked, from: f - 1, to: to - 1 };
        if (P.loop.on && !P.playing) { P.pos = score.measures[P.loop.from].start; placePlayhead(P.layout, P.handles, P.pos); }
      }
      else if (t.id === 'sSpeak') P.speakMode = t.value;
      else if (t.id === 'sSpeakT') P.speakTrack = t.value === 'auto' ? 'auto' : +t.value;
      else if (t.id === 'sSpeakSound') P.speakSound = t.checked;
      else if (t.id === 'sNames') { P.showNames = t.checked; redraw(); }
      else if (t.id === 'sLyr') { P.showLyrics = t.checked; redraw(); }
      else if (t.id === 'sZoom') { if (e.type === 'change') { P.zoom = +t.value; redraw(); } }
      else if (t.dataset.name != null) {
        P.names[+t.dataset.name] = t.value.trim() || score.tracks[+t.dataset.name].name;
        if (e.type === 'change') { if (!P.sample) api.patch(P.id, { voiceNames: P.names }).catch(() => {}); redraw(); }
      }
      persist(); if (e.type === 'change') restart();
    };
    d.showModal();
  }
  async function openMenu() {
    const a = prompt('פעולה:\n1 — שינוי שם הקטע\n2 — מחיקת הקטע\n3 — עיבוד מחדש (זיהוי)\n(הכניסו מספר)');
    if (a === '1') { const t = prompt('שם חדש:', meta.title); if (t) { await api.patch(P.id, { title: t }); $('#title').textContent = t; } }
    else if (a === '2') { if (confirm('למחוק את הקטע לצמיתות?')) { await api.remove(P.id); location.hash = '#/'; } }
    else if (a === '3') { await api.retry(P.id); location.hash = '#/p/' + P.id; route(); }
  }

  redraw();
  const startM = score.measures[0];
  $('#info').innerHTML = `${P.names.length} קולות · ${score.measures.length} תיבות · משקל ${startM.beats}/${startM.beatType}` + (nSus ? '' : ' · ✓ נבדק');
}

// ---------------- עיבוד ברקע ----------------
async function viewProcessing(id, meta) {
  setTop({ title: meta.title, back: '#/', menu: false });
  const render = m => {
    if (m.status === 'error') {
      view.innerHTML = `<div class="page"><div class="card"><h3>הזיהוי נכשל</h3><p>${esc(m.error || 'שגיאה לא ידועה')}</p>
        <p class="muted">אפשר לנסות שוב, או לצלם מחדש באור טוב / להעלות PDF או MusicXML.</p>
        <div class="row"><button class="primary" id="rt">נסו שוב</button><button class="danger" id="dl">מחיקה</button></div></div></div>`;
      $('#rt').onclick = async () => { await api.retry(id); route(); };
      $('#dl').onclick = async () => { if (confirm('למחוק?')) { await api.remove(id); location.hash = '#/'; } };
    } else {
      view.innerHTML = `<div class="page"><div class="card" style="text-align:center"><div class="spin"></div><h3>${esc(m.stage || 'מעבד')}</h3>
        <p class="muted">אפשר לצאת מהמסך. הקטע יופיע בספרייה כשיהיה מוכן.</p></div></div>`;
    }
  };
  render(meta);
  let alive = true, t;
  const poll = async () => {
    if (!alive) return;
    try {
      const m = await api.get(id);
      if (m.status === 'ready') return route();
      render(m);
      if (m.status !== 'error') t = setTimeout(poll, 2500);
    } catch { t = setTimeout(poll, 5000); }
  };
  if (meta.status !== 'error') t = setTimeout(poll, 2000);
  cleanup = () => { alive = false; clearTimeout(t); };
}

// ---------------- התחלה ----------------
(async () => {
  cfg = await api.config().catch(() => cfg);
  if (cfg.needsCode) { try { await api.check(); } catch (e) { if (e.status === 401) return askCode(route); } }
  route();
})();
