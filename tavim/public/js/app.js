// טַבִּים: ממשק. מסכים: ספרייה → הוספה/פענוח → נגן (עם בדיקה ועריכה).
import { fromPiece, normalizePiece, looksLikePiece, validatePiece, barLength, parsePitch, pitchString, computeLines, emptyPiece, STEP_IDX } from './piece.js';
import { layoutScore, drawScore, placePlayhead, locate, beatAtPoint, measureAt, beatAtMeasure } from './render.js';
import { Player } from './player.js';
import { INSTRUMENTS, getCtx } from './audio.js';
import { getSettings, saveSettings, listPieces, getPiece, savePiece, deletePiece, scanPut, scanGet, shareUrl, hashPiece, decodePiece } from './store.js';
import { fileToCanvases, analyzeCanvas } from './scan.js';
import { transcribePage, apiTranscriber } from './pipeline.js';
import { buildPrompt } from './prompt.js';
import { readMusicFile } from './musicxml.js';

const $app = document.getElementById('app');
let S = getSettings();
const COLORS = ['#1d4ed8', '#b45309', '#15803d', '#7e22ce', '#be123c', '#0e7490'];
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const root = document.documentElement;
function applyTheme() { root.dataset.theme = S.theme || 'auto'; }
applyTheme();
function toast(t, ms = 2600) { const e = document.getElementById('toast'); e.textContent = t; e.classList.add('show'); clearTimeout(toast._t); toast._t = setTimeout(() => e.classList.remove('show'), ms); }
const set = (k, v) => { S[k] = v; saveSettings(S); };

// ================= ספרייה =================
function home() {
  stopPlayer();
  const ps = listPieces();
  $app.innerHTML = `
  <div class="bar"><h1>טַבִּים</h1><button class="ib" data-act="settings" aria-label="הגדרות">⚙</button></div>
  <div class="wrap">
    <button class="btn big" data-act="add">＋ הוספת קטע (צילום / סריקה / קובץ)</button>
    <h2>הספרייה שלי</h2>
    ${ps.length ? ps.map(p => `<div class="card piece" data-act="open" data-id="${esc(p.id)}"><div class="dot">♪</div><div style="flex:1"><b>${esc(p.titleHe || p.title || 'ללא שם')}</b><span class="muted">${p.voices.length} קולות · ${(p.voices[0]?.bars.length) || 0} תיבות</span></div><span class="muted">›</span></div>`).join('')
      : `<div class="card muted">עוד אין כאן קטעים. הוסיפו קטע חדש, או נסו את הדוגמה.</div>`}
    <div class="row" style="margin-top:8px"><button class="btn sec" data-act="demo">שיר לדוגמה</button><button class="btn sec" data-act="link">פתיחת קישור מ"קולות"</button></div>
    <p class="muted" style="margin-top:20px">הקטעים נשמרים במכשיר הזה. כדי להעביר למכשיר אחר, השתמשו בשיתוף בקישור מתוך הנגן.</p>
  </div>`;
}

// ================= הוספה =================
const A = { canvases: [], pages: [], perSystem: 0, title: '', timeSel: '', manual: false };
function addView() {
  A.pages = []; A.canvases = [];
  $app.innerHTML = `
  <div class="bar"><button class="ib" data-act="home">›</button><h1>הוספת קטע</h1></div>
  <div class="wrap">
    <div class="card drop">
      <p style="margin:0 0 12px"><b>צלמו או העלו דף תווים מודפס</b><br><span class="muted">סריקה ברורה נותנת תוצאה טובה יותר. אפשר גם PDF, MusicXML, או קובץ JSON של קטע.</span></p>
      <div class="row" style="justify-content:center">
        <label class="btn">📷 צילום<input id="cam" type="file" accept="image/*" capture="environment" hidden></label>
        <label class="btn sec">🖼 בחירת קובץ<input id="file" type="file" accept="image/*,.pdf,.xml,.musicxml,.mxl,.json" multiple hidden></label>
      </div>
    </div>
    <div id="stage"></div>
  </div>`;
  const onFiles = async fl => { if (fl?.length) await handleFiles([...fl]); };
  document.getElementById('cam').onchange = e => onFiles(e.target.files);
  document.getElementById('file').onchange = e => onFiles(e.target.files);
}
async function handleFiles(files) {
  const stage = document.getElementById('stage');
  const f0 = files[0];
  if (/\.(xml|musicxml|mxl|json)$/i.test(f0.name)) {
    try {
      let piece;
      if (/\.json$/i.test(f0.name)) { piece = JSON.parse(await f0.text()); if (!looksLikePiece(piece)) throw new Error('הקובץ אינו קטע תקין'); piece = normalizePiece(piece); }
      else piece = await readMusicFile(f0);
      finishImport(piece);
    } catch (e) { stage.innerHTML = `<div class="card err">${esc(e.message)}</div>`; }
    return;
  }
  stage.innerHTML = `<div class="card">טוען ומנתח את התמונה…</div>`;
  try {
    A.canvases = [];
    for (const f of files) A.canvases.push(...await fileToCanvases(f));
    A.title = f0.name.replace(/\.[^.]+$/, '');
    analyzeAll();
  } catch (e) { stage.innerHTML = `<div class="card err">לא הצלחתי לפתוח את הקובץ: ${esc(e.message)}</div>`; }
}
function analyzeAll() {
  A.pages = A.canvases.map(c => analyzeCanvas(c, { perSystem: A.perSystem }));
  renderStage();
}
function renderStage() {
  const stage = document.getElementById('stage');
  const systems = A.pages.flatMap((p, pi) => p.systems.map(s => ({ ...s, pi })));
  const total = systems.length;
  const counts = [...new Set(systems.map(s => s.voices))];
  stage.innerHTML = `
  <div class="card">
    <label class="f"><span>שם הקטע</span><input type="text" id="ttl" value="${esc(A.title)}"></label>
    <div class="row">
      <label class="f" style="flex:1;min-width:140px"><span>קולות בכל מערכת</span>
        <select id="per"><option value="0">זיהוי אוטומטי</option>${[1, 2, 3, 4, 5, 6].map(n => `<option value="${n}" ${A.perSystem === n ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
      <label class="f" style="flex:1;min-width:140px"><span>משקל (אם ידוע)</span>
        <select id="tsel"><option value="">אוטומטי</option>${['2/4', '3/4', '4/4', '6/8', '3/8', '2/2', '12/8'].map(t => `<option ${A.timeSel === t ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
    </div>
    <p class="muted" style="margin:6px 0">זוהו <b>${total}</b> מערכות${counts.length === 1 ? `, ב-<b>${counts[0]}</b> קולות כל אחת` : ' (מספר קולות שונה בין מערכות – כדאי לקבוע ידנית)'}. בדקו שהחיתוכים נראים נכון:</p>
    <div class="crops">${systems.map((s, i) => `<div><img src="${s.dataUrl}" alt="מערכת ${i + 1}"><div class="muted">מערכת ${i + 1} · ${s.voices} קולות</div></div>`).join('')}</div>
    ${total === 0 ? '<p class="err">לא זוהו חמשות. נסו תמונה ישרה וברורה יותר, או בחרו את מספר הקולות ידנית.</p>' : ''}
  </div>
  <div class="card">
    <button class="btn big" id="go" ${total ? '' : 'disabled'}>פענח וצור את הקטע</button>
    <p class="muted" style="margin:8px 0 0">הפענוח נעשה על ידי מודל ראייה (Gemini). אחרי הפענוח תקבלו בדיקה אוטומטית של כל תיבה, והחשודות יסומנו לתיקון.</p>
    <div class="row" style="margin-top:10px"><button class="btn sec" id="man">פענוח ידני (העתק/הדבק)</button></div>
  </div>
  <div id="prog"></div>`;
  document.getElementById('ttl').oninput = e => A.title = e.target.value;
  document.getElementById('per').onchange = e => { A.perSystem = +e.target.value; analyzeAll(); };
  document.getElementById('tsel').onchange = e => A.timeSel = e.target.value;
  document.getElementById('go').onclick = () => runTranscribe(systems);
  document.getElementById('man').onclick = () => manualAssist(systems);
}
async function runTranscribe(systems) {
  const prog = document.getElementById('prog'), go = document.getElementById('go');
  go.disabled = true;
  const st = systems.map((_, i) => ({ i, text: 'ממתין', cls: 'muted', icon: '·' }));
  const draw = () => prog.innerHTML = `<div class="card"><ul class="steps">${st.map(s => `<li><span class="st ${s.cls}">${s.icon}</span><span>מערכת ${s.i + 1}</span><span class="muted" style="margin-inline-start:auto">${esc(s.text)}</span></li>`).join('')}</ul></div>`;
  draw();
  const time = A.timeSel ? A.timeSel.split('/').map(Number) : undefined;
  const tr = apiTranscriber({ geminiKey: S.geminiKey, claudeKey: S.claudeKey, provider: S.provider });
  let fatal = null;
  const { piece, report } = await transcribePage(tr, systems.map(s => ({ image: s.image, voices: s.voices })), {
    title: A.title, time,
    onProgress: p => {
      if (p.stage === 'read') { st[p.i].text = 'קורא…'; st[p.i].icon = '⏳'; }
      if (p.stage === 'attempt') { st[p.i].text = p.bad ? `ניסיון ${p.a}: ${p.bad} חשדות` : `ניסיון ${p.a}: תקין`; st[p.i].icon = p.bad ? '↻' : '✓'; st[p.i].cls = p.bad ? 'warn' : 'ok'; }
      if (p.stage === 'fatal') fatal = p.error;
      draw();
    },
  });
  report.forEach(r => { if (r.error) { st[r.system].text = r.error.slice(0, 60); st[r.system].icon = '✗'; st[r.system].cls = 'err'; } else { st[r.system].text = r.issues.length ? `${r.issues.length} תיבות לבדיקה` : 'תקין'; st[r.system].icon = r.issues.length ? '!' : '✓'; st[r.system].cls = r.issues.length ? 'warn' : 'ok'; } });
  draw();
  if (!piece.voices.length) {
    go.disabled = false;
    prog.innerHTML += `<div class="card err">${esc(fatal?.message || 'הפענוח נכשל')}${fatal?.code === 'nokey' || fatal?.code === 'quota' ? '<br><button class="btn" data-act="settings" style="margin-top:8px">הגדרות מפתח</button>' : ''}<br><span class="muted">אפשר גם להשתמש בפענוח ידני.</span></div>`;
    return;
  }
  piece.src = { systems: report.filter(r => !r.error).map(r => ({ from: r.from, to: r.to, idx: r.system })) };
  piece.titleHe = piece.title = A.title || 'קטע חדש';
  piece.id = 'p' + Date.now().toString(36);
  savePiece(piece);
  scanPut(piece.id, systems.map(s => s.dataUrl));
  toast('הקטע נשמר בספרייה');
  openPlayer(piece.id, { verify: true });
}
function manualAssist(systems) {
  const prog = document.getElementById('prog');
  const prompt = buildPrompt({ voices: systems[0]?.voices, first: true }) + '\nעבור כל תמונה החזר אובייקט כזה; אם יש כמה מערכות, החזר מערך של אובייקטים (אחד לכל מערכת, לפי הסדר).';
  prog.innerHTML = `<div class="card">
    <p><b>1.</b> שמרו את תמונות המערכות והעלו אותן לצ'אט של מודל כלשהו (Claude / Gemini / ChatGPT) יחד עם ההנחיה.</p>
    <div class="row"><button class="btn sec" id="dl">הורדת חיתוכים</button><button class="btn sec" id="cp">העתקת ההנחיה</button></div>
    <p><b>2.</b> הדביקו כאן את תשובת המודל (JSON):</p>
    <textarea id="pj" placeholder='{"voices":[...]}'></textarea>
    <button class="btn" id="imp" style="margin-top:8px">יצירת הקטע</button></div>`;
  document.getElementById('cp').onclick = async () => { await navigator.clipboard.writeText(prompt); toast('ההנחיה הועתקה'); };
  document.getElementById('dl').onclick = () => systems.forEach((s, i) => { const a = document.createElement('a'); a.href = s.dataUrl; a.download = `system-${i + 1}.jpg`; a.click(); });
  document.getElementById('imp').onclick = async () => {
    try {
      let j = JSON.parse(document.getElementById('pj').value.replace(/^```json|```$/gm, '').trim());
      const arr = Array.isArray(j) ? j : [j];
      let i = 0;
      const tr = async () => ({ data: arr[Math.min(i++, arr.length - 1)] });
      const time = A.timeSel ? A.timeSel.split('/').map(Number) : undefined;
      const { piece } = await transcribePage(tr, arr.map(a => ({ image: 'm', voices: a.voices?.length })), { title: A.title, time });
      piece.titleHe = piece.title = A.title || 'קטע חדש'; piece.id = 'p' + Date.now().toString(36);
      piece.src = { systems: arr.map((_, k) => ({ idx: k })) };
      savePiece(piece); scanPut(piece.id, systems.map(s => s.dataUrl)); openPlayer(piece.id, { verify: true });
    } catch (e) { toast('JSON לא תקין: ' + e.message); }
  };
}
function finishImport(piece) {
  piece = normalizePiece(piece); piece.id = 'p' + Date.now().toString(36);
  savePiece(piece); toast('הקטע נוסף'); openPlayer(piece.id);
}

// ================= נגן =================
const P = { piece: null, score: null, layout: null, h: null, player: null, raf: 0, show: 'all', edit: false, sel: null, loopSel: 0, scan: false, lastSys: -1, active: [], verify: false, scans: null };
function stopPlayer() { cancelAnimationFrame(P.raf); P.player?.stop(); P.player = null; }
const labelFn = () => {
  if (S.labels === 'none') return null;
  const names = { latin: ['Do', 'Re', 'Mi', 'Fa', 'Sol', 'La', 'Si'], he: ['דו', 'רה', 'מי', 'פה', 'סול', 'לה', 'סי'], abc: ['C', 'D', 'E', 'F', 'G', 'A', 'B'] }[S.labels] || [];
  return n => names[STEP_IDX[n.step]] + (n.alter > 0 ? '♯' : n.alter < 0 ? '♭' : '');
};

async function openPlayer(id, opts = {}) {
  let piece = typeof id === 'string' ? (id === 'demo' ? null : getPiece(id)) : id;
  if (id === 'demo') piece = normalizePiece(await (await fetch('/samples/demo.json')).json());
  if (!piece) return home();
  stopPlayer();
  Object.assign(P, { piece, edit: false, sel: null, loopSel: 0, scan: false, lastSys: -1, active: [], verify: !!opts.verify, show: 'all', scans: null });
  rebuildScore();
  const bpm = piece.tempo || 90;
  P.player = new Player(P.score, { onEnd: () => { updateDock(); } });
  P.player.bpm = bpm; P.player.inst = S.instrument; P.player.countIn = S.countIn; P.player.metro = S.metro;
  P.mix = P.score.tracks.map(() => 1);
  applyMix();
  $app.innerHTML = `
  <div class="bar"><button class="ib" data-act="home" aria-label="חזרה">›</button><h1>${esc(piece.titleHe || piece.title)}</h1>
    <button class="ib" id="bScan" data-act="scan" aria-label="סריקה" style="display:${piece.src ? '' : 'none'}">🔍</button>
    <button class="ib" id="bEdit" data-act="edit" aria-label="עריכה">✎</button>
    <button class="ib" data-act="share" aria-label="שיתוף">⤴</button>
    <button class="ib" data-act="settings" aria-label="הגדרות">⚙</button></div>
  <div id="banner"></div>
  <div id="scanp"></div>
  <div id="view"></div>
  <div class="dock">
    <div class="chips" id="chips"></div>
    <div class="tr">
      <button class="ib" data-act="prev" aria-label="תיבה קודמת">⏮</button>
      <button class="play" data-act="play" id="bPlay" aria-label="ניגון">▶</button>
      <button class="ib" data-act="next" aria-label="תיבה הבאה">⏭</button>
      <button class="ib" data-act="loop" id="bLoop" aria-label="לופ">🔁</button>
      <button class="ib" data-act="metro" id="bMetro" aria-label="מטרונום">⏱</button>
    </div>
    <div class="tempo"><span id="pos" style="min-width:56px">תיבה 1</span><input type="range" id="scrub" min="0" max="1000" value="0" aria-label="מיקום"></div>
    <div class="tempo"><span>קצב</span><input type="range" id="tempo" min="40" max="200" value="${bpm}" aria-label="קצב"><b id="bpmv" style="min-width:34px">${bpm}</b></div>
  </div>`;
  layoutAndDraw();
  drawChips(); updateDock(); renderBanner();
  const sc = document.getElementById('scrub'), tp = document.getElementById('tempo');
  tp.oninput = () => { P.player.bpm = +tp.value; document.getElementById('bpmv').textContent = tp.value; };
  sc.oninput = () => { const b = (+sc.value / 1000) * P.score.total; seekTo(b, true); };
  new ResizeObserver(() => { if (P.score && Math.abs((P.layout?.width || 0) - viewWidth()) > 20) layoutAndDraw(); }).observe(document.getElementById('view'));
  loop();
}
const viewWidth = () => document.getElementById('view')?.clientWidth || innerWidth;
function rebuildScore() { P.score = fromPiece(P.piece); if (P.player) { P.player.setScore(P.score); } }
function showIdx() { return P.show === 'all' ? P.score.tracks.map((_, i) => i) : [P.show]; }
function layoutAndDraw() {
  const view = document.getElementById('view'); if (!view) return;
  const top = view.scrollTop;
  view.innerHTML = '<svg dir="ltr"></svg>';
  const svg = view.firstChild;
  P.layout = layoutScore(P.score, view.clientWidth, { show: showIdx(), zoom: S.zoom, letters: !!labelFn() });
  P.h = drawScore(svg, P.layout, { colors: P.score.tracks.map((_, i) => P.score.tracks.length > 1 ? COLORS[i % COLORS.length] : undefined), letters: labelFn(), names: P.score.tracks.map(t => t.short || t.name) });
  P.svg = svg; P.active = []; P.lastSys = -1;
  drawLoop(); markSel();
  view.scrollTop = top;
  view.style.touchAction = 'pan-y';
  svg.onclick = onScoreTap;
  frame(true);
}
function drawLoop() {
  P.svg?.querySelectorAll('.looprange').forEach(e => e.remove());
  const lp = P.player.loop; if (!lp) return;
  P.layout.systems.forEach(s => s.measures.forEach(M => {
    if (M.m.start >= lp[0] - 1e-6 && M.m.start < lp[1] - 1e-6) {
      const r = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
      r.setAttribute('x', M.x); r.setAttribute('y', s.y); r.setAttribute('width', M.w); r.setAttribute('height', P.layout.sysH - 6); r.setAttribute('class', 'looprange'); r.setAttribute('pointer-events', 'none');
      P.svg.insertBefore(r, P.svg.firstChild);
    }
  }));
}
function markSel() {
  P.svg?.querySelectorAll('.note.sel').forEach(e => e.classList.remove('sel'));
  if (P.edit && P.sel?.t != null) P.h.noteEls[P.sel.t]?.[P.sel.n]?.classList.add('sel');
}
function onScoreTap(ev) {
  const note = ev.target.closest?.('.note');
  const pt = svgPoint(ev);
  if (P.edit && note) { P.sel = { t: +note.dataset.t, n: +note.dataset.n }; markSel(); return editSheet(); }
  const { beat, M } = beatAtPoint(P.layout, pt.x, pt.y);
  if (P.edit) { P.sel = { bar: M.m.bar }; return barSheet(M); }
  if (P.loopSel === 1) { P.loopA = M.m; P.loopSel = 2; toast('עכשיו הקישו על תיבת הסיום'); return; }
  if (P.loopSel === 2) { const a = P.loopA, b = M.m; P.player.loop = [Math.min(a.start, b.start), Math.max(a.start + a.len, b.start + b.len)]; P.loopSel = 0; drawLoop(); updateDock(); toast('לופ נקבע. הקישו שוב על 🔁 לביטול'); return; }
  seekTo(M.m.start + (P.verify && false ? 0 : 0) , false);
  if (P.scan) updateScan(M.m.bar);
}
function svgPoint(ev) { const r = P.svg.getBoundingClientRect(); return { x: (ev.clientX - r.left) * (P.layout.width / r.width), y: (ev.clientY - r.top) * (P.layout.width / r.width) }; }
function seekTo(b, scrub) {
  const pl = P.player;
  if (pl.playing) { pl.play(b); } else { pl._pos = b; }
  frame(true);
}

// ---- מיקס קולות ----
function applyMix() { P.player.vol = P.mix.map(v => v); }
function drawChips() {
  const my = S.myVoice;
  const chip = (cls, act, label) => `<button class="chip ${cls}" data-act="${act}">${label}</button>`;
  const voices = P.score.tracks.map((t, i) => { const v = P.mix[i]; const cls = v === 0 ? 'dim' : v > 1 ? 'on' : ''; return chip(cls, 'mix:' + i, `${v === 0 ? '🔇' : v > 1 ? '🔊' : '♪'} ${esc(t.short || t.name)}${i === my ? ' ★' : ''}`); }).join('');
  document.getElementById('chips').innerHTML =
    chip('', 'mixall', 'כולם') + chip('', 'mixme', 'רק אני') + chip('', 'mixbo', 'אני מודגש') + chip('', 'mixno', 'בלעדיי') + voices;
}
function mixPreset(kind) {
  const my = S.myVoice;
  if (kind !== 'all' && (my < 0 || my >= P.mix.length)) { toast('בחרו קודם "הקול שלי" בהגדרות'); settingsSheet(); return; }
  P.mix = P.mix.map((_, i) => kind === 'all' ? 1 : kind === 'me' ? (i === my ? 1 : 0) : kind === 'boost' ? (i === my ? 1.7 : 0.35) : (i === my ? 0 : 1));
  applyMix(); drawChips();
  if (kind === 'me' || kind === 'boost') { if (P.show !== 'all' && 0) {} }
}

// ---- בנר ובדיקה ----
function renderBanner() {
  const b = document.getElementById('banner'); if (!b) return;
  const bad = P.score.issues.length;
  const pct = Math.round(P.score.confidence * 100);
  if (!P.verify && !bad) { b.innerHTML = ''; return; }
  const cls = bad === 0 ? 'good' : pct > 85 ? 'mid' : 'low';
  b.innerHTML = `<div class="wrap" style="padding-bottom:0"><div class="card" style="margin:0"><div class="row sp"><span><span class="badge ${cls}">${bad === 0 ? 'כל התיבות תקינות' : bad + ' תיבות לבדיקה'}</span> <span class="muted">${bad ? 'מסומנות באדום. הקישו ✎ כדי לתקן' : 'הסכומים תואמים. עדיין כדאי להקשיב'}</span></div><button class="ib" style="color:inherit;width:32px;height:32px" data-act="closebanner">✕</button></div></div></div>`;
}

// ---- תצוגת סריקה ----
async function updateScan(bar) {
  const el = document.getElementById('scanp'); if (!el) return;
  if (!P.scan) { el.innerHTML = ''; return; }
  if (!P.scans) P.scans = await scanGet(P.piece.id) || [];
  const sys = P.piece.src?.systems || [];
  let k = sys.findIndex(s => bar + 1 >= s.from && bar + 1 <= s.to); if (k < 0) k = 0;
  const idx = sys[k]?.idx ?? k;
  el.innerHTML = P.scans[idx] ? `<div style="background:#fff;border-bottom:1px solid var(--line);position:sticky;top:60px;z-index:15;max-height:34vh;overflow:auto"><img src="${P.scans[idx]}" style="width:100%;display:block" alt="סריקה"></div>` : `<div class="wrap muted">אין סריקה שמורה למערכת הזו.</div>`;
}

// ---- עריכה ----
const NOTE_DURS = [['𝅘𝅥𝅯', 0.25, '1/16'], ['♪', 0.5, '1/8'], ['♩', 1, '1/4'], ['𝅗𝅥', 2, '1/2'], ['𝅝', 4, 'שלם']];
function sheet(html) {
  closeSheet();
  const d = document.createElement('div'); d.id = 'sh';
  d.innerHTML = `<div class="scrim" data-act="closesheet"></div><div class="sheet">${html}</div>`;
  document.body.appendChild(d);
}
function closeSheet() { document.getElementById('sh')?.remove(); }
function evOf(ref) { const [vi, bi, ei] = ref; return { v: P.piece.voices[vi], b: P.piece.voices[vi].bars[bi], e: P.piece.voices[vi].bars[bi].ev[ei], vi, bi, ei }; }
function commit(keepSheet) {
  savePiece(P.piece); const keep = P.sel;
  rebuildScore(); layoutAndDraw(); renderBanner(); drawChips();
  P.sel = keep; markSel();
  if (!keepSheet) closeSheet(); else if (P.sel?.t != null) editSheet(true);
}
function editSheet(re) {
  const t = P.score.tracks[P.sel.t], n = t.notes[P.sel.n]; if (!n) return;
  if (n.mr) return toast('מנוחה מרובת תיבות: לא ניתנת לעריכה כאן');
  const { e, b } = evOf(n.ref);
  const dur = +e.d, base = [0.25, 0.5, 1, 2, 4].find(x => Math.abs(dur - x) < 1e-6 || Math.abs(dur - x * 1.5) < 1e-6);
  const dotted = base && Math.abs(dur - base * 1.5) < 1e-6;
  const sum = b.ev.reduce((s, x) => s + (+x.d || 0), 0), exp = barLength(P.piece);
  sheet(`<div class="row sp"><b>${n.rest ? 'מנוחה' : 'תו ' + esc(e.p)}</b><span class="muted">סכום התיבה: ${sum} / ${exp}${Math.abs(sum - exp) > 0.01 ? ' ⚠' : ' ✓'}</span></div>
   ${n.rest ? '' : `<h2>צליל</h2><div class="grid"><button data-ed="step:1">⬆ חצי טון למעלה</button><button data-ed="step:-1">⬇ חצי טון למטה</button><button data-ed="dia:1">⬆ דרגה</button><button data-ed="dia:-1">⬇ דרגה</button><button data-ed="oct:1">אוקטבה ⬆</button><button data-ed="oct:-1">אוקטבה ⬇</button><button data-ed="acc:#" class="${/#/.test(e.p) ? 'on' : ''}">♯</button><button data-ed="acc:b" class="${/b/.test(e.p.slice(1)) ? 'on' : ''}">♭</button><button data-ed="acc:n">♮</button></div>`}
   <h2>משך</h2><div class="grid">${NOTE_DURS.map(([g, v, l]) => `<button data-ed="dur:${v}" class="${base === v ? 'on' : ''}">${l}</button>`).join('')}<button data-ed="dot" class="${dotted ? 'on' : ''}">נקודה</button></div>
   <h2>עוד</h2><div class="grid"><button data-ed="rest">${n.rest ? 'הפוך לתו' : 'הפוך למנוחה'}</button>${n.rest ? '' : `<button data-ed="tie" class="${e.tie ? 'on' : ''}">קשירה</button>`}<button data-ed="del">מחיקה</button><button data-ed="addafter">הוספת תו אחריו</button></div>
   ${n.rest ? '' : `<label class="f"><span>הברה</span><input type="text" id="lyr" value="${esc(e.l || e.he || '')}"></label>`}
   <button class="btn big" data-act="closesheet" style="margin-top:8px">סיום</button>`);
  const inp = document.getElementById('lyr');
  if (inp) inp.onchange = () => { const x = evOf(P.score.tracks[P.sel.t].notes[P.sel.n].ref).e; delete x.he; x.l = inp.value.trim(); if (!x.l) delete x.l; commit(true); };
}
function applyEdit(code) {
  const n = P.score.tracks[P.sel.t].notes[P.sel.n]; const { e, b, ei } = evOf(n.ref);
  const [op, arg] = code.split(':');
  const pp = e.p && e.p !== 'r' ? parsePitch(e.p) : null;
  const setP = (step, alter, oct) => { e.p = pitchString(step, alter, oct); };
  const STEPS = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];
  if (op === 'step' && pp) { const m = pp.midi + +arg; const sharp = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']; e.p = sharp[((m % 12) + 12) % 12] + (Math.floor(m / 12) - 1); }
  else if (op === 'dia' && pp) { const d = pp.d + +arg; const st = STEPS[((d % 7) + 7) % 7]; setP(st, 0, Math.floor(d / 7)); const ka = P.score.fifths; }
  else if (op === 'oct' && pp) setP(pp.step, pp.alter, pp.oct + +arg);
  else if (op === 'acc' && pp) setP(pp.step, arg === '#' ? (pp.alter > 0 ? 0 : 1) : arg === 'b' ? (pp.alter < 0 ? 0 : -1) : 0, pp.oct);
  else if (op === 'dur') e.d = +arg;
  else if (op === 'dot') { const base = [0.25, 0.5, 1, 2, 4].find(x => Math.abs(e.d - x) < 1e-6 || Math.abs(e.d - x * 1.5) < 1e-6); if (base) e.d = Math.abs(e.d - base) < 1e-6 ? base * 1.5 : base; }
  else if (op === 'rest') { if (e.p) { e._p = e.p; e.p = null; } else e.p = e._p || 'C4'; delete e.tie; }
  else if (op === 'tie') e.tie = !e.tie || undefined;
  else if (op === 'del') { b.ev.splice(ei, 1); P.sel = null; return commit(); }
  else if (op === 'addafter') { b.ev.splice(ei + 1, 0, { p: e.p || null, d: Math.max(0.25, Math.min(1, +e.d)) }); }
  if (e.tie === undefined) delete e.tie;
  commit(true);
}
function barSheet(M) {
  const bi = M.m.bar, vis = showIdx();
  sheet(`<b>תיבה ${M.m.number}</b><p class="muted">בחרו קול כדי להוסיף בסוף התיבה:</p><div class="grid">${vis.map(ti => `<button data-ed="addbar:${ti}">＋ ${esc(P.score.tracks[ti].short || P.score.tracks[ti].name)}</button>`).join('')}</div>
  <h2>תיבות</h2><div class="grid"><button data-ed="barins">הוספת תיבה ריקה אחריה</button><button data-ed="bardel">מחיקת התיבה</button></div><button class="btn big" data-act="closesheet" style="margin-top:8px">סיום</button>`);
}
function applyBar(code) {
  const bi = P.sel.bar; const [op, arg] = code.split(':');
  if (op === 'addbar') { P.piece.voices[+arg].bars[bi].ev.push({ p: 'C4', d: 1 }); }
  if (op === 'barins') P.piece.voices.forEach(v => v.bars.splice(bi + 1, 0, { ev: [{ p: null, d: barLength(P.piece) }] }));
  if (op === 'bardel') { if (P.piece.voices[0].bars.length < 2) return toast('אי אפשר למחוק את התיבה האחרונה'); P.piece.voices.forEach(v => v.bars.splice(bi, 1)); }
  P.piece.voices.forEach(v => v.bars.forEach((b, k) => b.n = k + 1));
  commit();
}

// ---- הגדרות / שיתוף ----
function settingsSheet() {
  const inGame = !!P.piece && !!document.getElementById('view');
  sheet(`<b style="font-size:18px">הגדרות</b>
  <label class="f"><span>כלי ניגון</span><select id="s_inst">${Object.entries(INSTRUMENTS).map(([k, v]) => `<option value="${k}" ${S.instrument === k ? 'selected' : ''}>${v.label}</option>`).join('')}</select></label>
  <label class="f"><span>שמות תווים מעל השורות</span><select id="s_lab">${[['latin', 'Do Re Mi'], ['he', 'דו רה מי'], ['abc', 'C D E'], ['none', 'ללא']].map(([k, l]) => `<option value="${k}" ${S.labels === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
  ${inGame ? `<label class="f"><span>הקול שלי</span><select id="s_my"><option value="-1">לא נבחר</option>${P.score.tracks.map((t, i) => `<option value="${i}" ${S.myVoice === i ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}</select></label>
  <label class="f"><span>תצוגה</span><select id="s_show"><option value="all">כל הקולות</option>${P.score.tracks.map((t, i) => `<option value="${i}" ${P.show === i ? 'selected' : ''}>רק ${esc(t.name)}</option>`).join('')}</select></label>
  <label class="f"><span>גלילה בזמן ניגון</span><select id="s_scroll"><option value="page" ${S.scrollMode === 'page' ? 'selected' : ''}>עמוד שלם (קפיצה בין שורות)</option><option value="smooth" ${S.scrollMode === 'smooth' ? 'selected' : ''}>גלילה רציפה</option><option value="off" ${S.scrollMode === 'off' ? 'selected' : ''}>ללא</option></select></label>` : ''}
  <label class="f"><span>גודל תווים: <b id="zv">${S.zoom}</b></span><input type="range" id="s_zoom" min="0.7" max="1.6" step="0.1" value="${S.zoom}"></label>
  <label class="f"><span>ספירה לאחור לפני ניגון</span><select id="s_ci"><option value="1" ${S.countIn ? 'selected' : ''}>כן</option><option value="0" ${!S.countIn ? 'selected' : ''}>לא</option></select></label>
  <label class="f"><span>מראה</span><select id="s_theme"><option value="auto">לפי המכשיר</option><option value="light" ${S.theme === 'light' ? 'selected' : ''}>בהיר</option><option value="dark" ${S.theme === 'dark' ? 'selected' : ''}>כהה</option></select></label>
  <h2>פענוח תמונות</h2>
  <label class="f"><span>מודל</span><select id="s_prov"><option value="gemini">Gemini (חינמי)</option><option value="claude" ${S.provider === 'claude' ? 'selected' : ''}>Claude</option></select></label>
  <label class="f"><span>מפתח Gemini אישי (אופציונלי, מגדיל מכסה)</span><input type="password" id="s_gk" value="${esc(S.geminiKey)}" placeholder="AIza…" autocomplete="off"></label>
  <label class="f"><span>מפתח Claude אישי (אופציונלי)</span><input type="password" id="s_ck" value="${esc(S.claudeKey)}" placeholder="sk-ant-…" autocomplete="off"></label>
  <p class="muted">המפתחות נשמרים רק במכשיר הזה ונשלחים לשרת האפליקציה לצורך קריאה אחת למודל, בלי שמירה.</p>
  ${inGame ? `<div class="row"><button class="btn sec" data-act="export">הורדת JSON</button><button class="btn sec" data-act="del" style="color:#b91c1c;border-color:#b91c1c">מחיקת הקטע</button></div>` : ''}
  <button class="btn big" data-act="closesheet" style="margin-top:12px">סגירה</button>`);
  const on = (id, fn) => { const e = document.getElementById(id); if (e) e.onchange = e.oninput = fn; };
  on('s_inst', e => { set('instrument', e.target.value); if (P.player) P.player.inst = S.instrument; });
  on('s_lab', e => { set('labels', e.target.value); if (P.layout) layoutAndDraw(); });
  on('s_my', e => { set('myVoice', +e.target.value); drawChips(); });
  on('s_show', e => { P.show = e.target.value === 'all' ? 'all' : +e.target.value; layoutAndDraw(); });
  on('s_scroll', e => set('scrollMode', e.target.value));
  on('s_zoom', e => { document.getElementById('zv').textContent = e.target.value; set('zoom', +e.target.value); if (P.layout) { clearTimeout(on.t); on.t = setTimeout(layoutAndDraw, 150); } });
  on('s_ci', e => { set('countIn', e.target.value === '1'); if (P.player) P.player.countIn = S.countIn; });
  on('s_theme', e => { set('theme', e.target.value); applyTheme(); });
  on('s_prov', e => set('provider', e.target.value));
  on('s_gk', e => set('geminiKey', e.target.value.trim()));
  on('s_ck', e => set('claudeKey', e.target.value.trim()));
}
async function sharePiece() {
  try {
    const url = await shareUrl(P.piece);
    if (navigator.share) { try { await navigator.share({ title: P.piece.titleHe || P.piece.title, url }); return; } catch (e) { if (e.name === 'AbortError') return; } }
    await navigator.clipboard.writeText(url); toast('הקישור הועתק');
  } catch (e) { toast('שיתוף נכשל: ' + e.message); }
}
async function openLinkDialog() {
  sheet(`<b>פתיחת קישור</b><p class="muted">הדביקו קישור של קטע (מכאן, או מ"קולות").</p><textarea id="lk" style="direction:ltr"></textarea><button class="btn big" id="lkgo" style="margin-top:8px">פתיחה</button>`);
  document.getElementById('lkgo').onclick = async () => {
    const m = /[#&]p=([A-Za-z0-9_-]+)/.exec(document.getElementById('lk').value);
    if (!m) return toast('לא נמצא קטע בקישור');
    try { const p = await decodePiece(m[1]); if (!looksLikePiece(p)) throw 0; closeSheet(); await openShared(m[1]); } catch { toast('הקישור אינו תקין'); }
  };
}
async function openShared(code) {
  const p = normalizePiece(await decodePiece(code)); p.id = 'p' + Date.now().toString(36);
  if (!getPiece(p.id)) savePiece(p);
  history.replaceState(null, '', location.pathname);
  openPlayer(p.id);
}

// ---- מעקב ניגון (קריוקי, ראש נגינה, גלילה) ----
function updateDock() {
  const pl = P.player; if (!pl) return;
  const b = document.getElementById('bPlay'); if (b) b.textContent = pl.playing ? '⏸' : '▶';
  document.getElementById('bLoop')?.classList.toggle('on', !!pl.loop || P.loopSel > 0);
  document.getElementById('bMetro')?.classList.toggle('on', pl.metro);
  document.getElementById('bEdit')?.classList.toggle('on', P.edit);
  document.getElementById('bScan')?.classList.toggle('on', P.scan);
}
function frame(force) {
  const pl = P.player; if (!pl || !P.layout) return;
  const beat = Math.max(0, pl.beat());
  const place = placePlayhead(P.layout, P.h, beat);
  const view = document.getElementById('view');
  if (view && (place.sys !== P.lastSys) && (pl.playing || force && P.lastSys === -1) && S.scrollMode !== 'off') {
    view.scrollTo({ top: Math.max(0, place.y - 10), behavior: P.lastSys === -1 ? 'auto' : 'smooth' });
  }
  if (S.scrollMode === 'smooth' && pl.playing && view) { const want = place.y - view.clientHeight * 0.3; if (Math.abs(view.scrollTop - want) > 4) view.scrollTop += (want - view.scrollTop) * 0.12; }
  P.lastSys = place.sys;
  // הדגשת תווים והברות פעילים
  const now = new Set();
  const live = pl.playing || beat > 0;
  P.score.tracks.forEach((t, ti) => {
    if (!P.h.noteEls[ti]?.length) return;
    for (const n of t.play) {
      if (n.beat > beat) break;
      if (beat < n.beat + n.dur - 1e-6 && live) { now.add(ti + ':' + P.score.tracks[ti].notes.indexOf(n.note)); }
    }
  });
  const prev = P.active;
  prev.forEach(k => { if (!now.has(k)) { const [a, b] = k.split(':'); P.h.noteEls[a]?.[b]?.classList.remove('on'); P.h.lyricEls[a]?.[b]?.classList.remove('on'); } });
  now.forEach(k => { if (!prev.includes(k)) { const [a, b] = k.split(':'); P.h.noteEls[a]?.[b]?.classList.add('on'); P.h.lyricEls[a]?.[b]?.classList.add('on'); } });
  P.active = [...now];
  const m = measureAt(P.layout, beat);
  const posEl = document.getElementById('pos'); if (posEl) posEl.textContent = 'תיבה ' + P.score.measures[m].number;
  const sc = document.getElementById('scrub'); if (sc && document.activeElement !== sc) sc.value = Math.round(beat / P.score.total * 1000);
}
function loop() { cancelAnimationFrame(P.raf); const tick = () => { if (P.player) { if (P.player.playing) frame(); P.raf = requestAnimationFrame(tick); } }; P.raf = requestAnimationFrame(tick); }

// ================= אירועים =================
document.addEventListener('click', async e => {
  const ed = e.target.closest('[data-ed]');
  if (ed) { return P.sel?.bar != null && P.sel.t == null ? applyBar(ed.dataset.ed) : applyEdit(ed.dataset.ed); }
  const t = e.target.closest('[data-act]'); if (!t) return;
  const [act, arg] = t.dataset.act.split(':');
  switch (act) {
    case 'home': stopPlayer(); closeSheet(); P.piece = null; history.replaceState(null, '', location.pathname); home(); break;
    case 'add': addView(); break;
    case 'open': openPlayer(t.dataset.id); break;
    case 'demo': openPlayer('demo'); break;
    case 'link': openLinkDialog(); break;
    case 'settings': settingsSheet(); break;
    case 'closesheet': closeSheet(); break;
    case 'share': sharePiece(); break;
    case 'closebanner': document.getElementById('banner').innerHTML = ''; P.verify = false; break;
    case 'play': { const pl = P.player; getCtx(); if (pl.playing) pl.pause(); else pl.play(); updateDock(); frame(true); break; }
    case 'prev': case 'next': { const pl = P.player, m = measureAt(P.layout, pl.beat()); const cur = P.score.measures[m]; const to = act === 'next' ? m + 1 : (pl.beat() - cur.start > 0.6 ? m : m - 1); seekTo(beatAtMeasure(P.layout, to), false); break; }
    case 'loop': { const pl = P.player; if (pl.loop) { pl.loop = null; P.loopSel = 0; drawLoop(); toast('לופ בוטל'); } else if (P.loopSel) { P.loopSel = 0; } else { P.loopSel = 1; toast('הקישו על תיבת ההתחלה של הלופ'); } updateDock(); break; }
    case 'metro': P.player.metro = !P.player.metro; set('metro', P.player.metro); updateDock(); break;
    case 'edit': P.edit = !P.edit; P.sel = null; markSel(); updateDock(); toast(P.edit ? 'מצב עריכה: הקישו על תו או תיבה' : 'סיום עריכה'); break;
    case 'scan': P.scan = !P.scan; updateDock(); updateScan(measureAt(P.layout, P.player.beat())); break;
    case 'mix': P.mix[+arg] = P.mix[+arg] === 1 ? 1.7 : P.mix[+arg] > 1 ? 0 : 1; applyMix(); drawChips(); break;
    case 'mixall': mixPreset('all'); break;
    case 'mixme': mixPreset('me'); break;
    case 'mixbo': mixPreset('boost'); break;
    case 'mixno': mixPreset('minus'); break;
    case 'export': { const q = { ...P.piece }; delete q.src; const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(q)], { type: 'application/json' })); a.download = (P.piece.titleHe || 'piece') + '.json'; a.click(); break; }
    case 'del': if (confirm('למחוק את הקטע מהספרייה?')) { deletePiece(P.piece.id); closeSheet(); stopPlayer(); home(); } break;
  }
});

// ================= התחלה =================
(async () => {
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
  const code = hashPiece();
  if (code) { try { await openShared(code); return; } catch { toast('הקישור אינו תקין'); } }
  home();
})();
