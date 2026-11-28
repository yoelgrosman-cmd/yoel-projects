(function () {
  const $ = (id) => document.getElementById(id);
  const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  const state = { values: {}, meta: {}, lastResult: null };

  /* ---------- mode pill ---------- */
  fetch('/api/status').then((r) => r.json()).then(({ mode }) => {
    const el = $('mode');
    el.textContent = mode === 'live' ? 'מצב חי – Claude' : 'מצב DEMO (ללא מפתח API)';
    el.className = 'pill ' + mode;
  }).catch(() => { $('mode').textContent = 'אין חיבור לשרת'; });

  /* ---------- dictation (browser speech recognition) ---------- */
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  let rec = null, listening = false;
  const mic = $('micBtn'), micStatus = $('micStatus'), dict = $('dictation');

  function setListening(on) {
    listening = on;
    mic.setAttribute('aria-pressed', String(on));
    mic.textContent = on ? '⏹ עצור הכתבה' : '🎙️ התחל הכתבה';
  }
  mic.addEventListener('click', () => {
    if (!SR) { micStatus.textContent = 'הדפדפן לא תומך בזיהוי דיבור – אפשר להקליד.'; return; }
    if (listening) { rec.stop(); return; }
    rec = new SR();
    rec.lang = 'he-IL'; rec.continuous = true; rec.interimResults = true;
    let base = '';
    rec.onstart = () => { base = dict.value ? dict.value.replace(/\s*$/, ' ') : ''; setListening(true); micStatus.textContent = 'מקשיב…'; };
    rec.onresult = (e) => {
      let finalT = '', interim = '';
      for (let i = 0; i < e.results.length; i++) (e.results[i].isFinal ? (finalT += e.results[i][0].transcript) : (interim += e.results[i][0].transcript));
      dict.value = base + finalT + interim;
      refreshPreview();
    };
    rec.onerror = (e) => { micStatus.textContent = 'שגיאת הקלטה: ' + e.error; };
    rec.onend = () => { setListening(false); if (micStatus.textContent === 'מקשיב…') micStatus.textContent = ''; };
    rec.start();
  });

  /* ---------- reports ---------- */
  function addReport(type = '', text = '') {
    const d = document.createElement('div');
    d.className = 'report';
    d.innerHTML = `<div class="row"><input type="text" class="rtype" placeholder="סוג הדוח (מעבדה / אקו / אק״ג / שחרור קודם)" aria-label="סוג הדוח"><button type="button" class="ghost rm" aria-label="הסר דוח">✕</button></div>
      <textarea class="rtext" rows="4" placeholder="הדבק כאן את טקסט הדוח" aria-label="טקסט הדוח"></textarea>`;
    d.querySelector('.rtype').value = type;
    d.querySelector('.rtext').value = text;
    d.querySelector('.rm').addEventListener('click', () => { d.remove(); refreshPreview(); });
    $('reports').appendChild(d);
    return d;
  }
  $('addReport').addEventListener('click', () => addReport());
  addReport();

  function collect() {
    return {
      dictation: dict.value,
      reports: [...document.querySelectorAll('.report')]
        .map((d) => ({ type: d.querySelector('.rtype').value, text: d.querySelector('.rtext').value }))
        .filter((r) => r.text.trim()),
    };
  }
  const blocklist = () => $('blocklist').value.split(/[,،]/).map((s) => s.trim()).filter(Boolean);

  /* ---------- privacy preview ---------- */
  function scrubbedAll() {
    const { dictation, reports } = collect();
    const opts = { blocklist: blocklist() };
    const d = Scrub.scrub(dictation, opts);
    const rs = reports.map((r) => ({ type: r.type, ...Scrub.scrub(r.text, opts), originalText: r.text }));
    return { dictation: d.text, reports: rs.map((r) => ({ type: r.type, text: r.text })),
      findings: [...d.findings, ...rs.flatMap((r) => r.findings)] };
  }
  let timer;
  function refreshPreview() { clearTimeout(timer); timer = setTimeout(renderPreview, 150); }
  function renderPreview() {
    const s = scrubbedAll();
    const parts = [s.dictation, ...s.reports.map((r) => `— ${r.type || 'דוח'} —\n${r.text}`)].filter((t) => t.trim());
    $('preview').innerHTML = parts.length
      ? esc(parts.join('\n\n')).replace(/\[[^\]\n]{1,40}\]/g, (m) => `<mark>${m}</mark>`)
      : '<span class="muted">הטקסט שיישלח יופיע כאן, עם הפרטים שהוסרו מסומנים.</span>';
    const counts = {};
    s.findings.forEach((f) => { counts[f.type] = (counts[f.type] || 0) + 1; });
    const list = Object.entries(counts).map(([k, v]) => `${k} ×${v}`).join(' · ');
    $('scrubSummary').textContent = list ? 'הוסרו אוטומטית: ' + list : 'לא זוהו פרטים מזהים. בדוק בעצמך לפני שליחה.';
  }
  document.addEventListener('input', (e) => { if (e.target.closest('#step1, #blocklist')) refreshPreview(); });

  /* ---------- fill ---------- */
  $('fillBtn').addEventListener('click', async () => {
    const s = scrubbedAll();
    if (!s.dictation.trim() && !s.reports.length) { $('fillStatus').textContent = 'אין מה למלא – הכתב או הדבק דוח.'; return; }
    $('fillBtn').disabled = true; $('fillStatus').textContent = 'ממלא…';
    try {
      // Only the SCRUBBED text is sent. Original text and blocklist never leave the browser.
      const resp = await fetch('/api/fill', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ dictation: s.dictation, reports: s.reports }) });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || resp.status);
      showResult(data);
      $('fillStatus').textContent = data.mode === 'demo' ? 'תוצאת DEMO (מוכנה מראש).' : 'הושלם.';
    } catch (e) { $('fillStatus').textContent = 'שגיאה: ' + e.message; }
    finally { $('fillBtn').disabled = false; }
  });

  /* ---------- result form ---------- */
  const SRC = { dictation: 'מהכתבה', report: 'מדוח', suggestion: 'הצעה' };

  function showResult(data) {
    state.values = {}; state.meta = {};
    (data.fields || []).forEach((f) => { state.values[f.id] = f.value; state.meta[f.id] = f; });
    const alerts = [];
    if (data.contradictions && data.contradictions.length)
      alerts.push(`<div class="alert bad"><h4>סתירות שזוהו</h4><ul>${data.contradictions.map((c) => `<li>${esc(c)}</li>`).join('')}</ul></div>`);
    if (data.missing_questions && data.missing_questions.length)
      alerts.push(`<div class="alert info"><h4>מה עוד כדאי לשאול</h4><ul>${data.missing_questions.map((c) => `<li>${esc(c)}</li>`).join('')}</ul></div>`);
    $('alerts').innerHTML = alerts.join('');

    $('form').innerHTML = TEMPLATE.map((sec) => `
      <div class="sec"><h3>${esc(sec.title)}</h3>
      ${sec.fields.map((f) => {
        const m = state.meta[f.id]; const has = !!(state.values[f.id] || '').trim();
        const tags = !has ? '<span class="tag empty">חסר</span>'
          : `<span class="tag ${m.source}">${SRC[m.source] || ''}</span>${m.verify ? '<span class="tag verify">⚠ לאימות</span>' : ''}`;
        return `<div class="field ${has ? '' : 'empty'}"><label for="f_${f.id}">${esc(f.label)} ${tags}${f.hint ? `<span class="hint">${esc(f.hint)}</span>` : ''}</label>
          <textarea id="f_${f.id}" data-id="${f.id}" rows="2">${esc(state.values[f.id] || '')}</textarea></div>`;
      }).join('')}</div>`).join('');

    $('form').querySelectorAll('textarea').forEach((ta) => {
      autosize(ta);
      ta.addEventListener('input', () => { state.values[ta.dataset.id] = ta.value; autosize(ta); ta.closest('.field').classList.toggle('empty', !ta.value.trim()); });
    });
    $('step3').hidden = false;
    $('step3').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  function autosize(ta) { ta.style.height = 'auto'; ta.style.height = ta.scrollHeight + 4 + 'px'; }

  /* ---------- export ---------- */
  function buildText() {
    const out = ['קבלה – טיוטה (נוצרה בעזרת עוזר קבלה; נדרש אישור רופא)', ''];
    for (const sec of TEMPLATE) {
      const lines = sec.fields.filter((f) => (state.values[f.id] || '').trim())
        .map((f) => `${f.label}: ${state.values[f.id].trim()}${(state.meta[f.id] || {}).source === 'suggestion' ? ' [הצעה]' : ''}`);
      if (lines.length) out.push(sec.title, '-'.repeat(12), ...lines, '');
    }
    return out.join('\n');
  }
  $('copyBtn').addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(buildText()); $('copyBtn').textContent = 'הועתק ✓'; }
    catch { $('copyBtn').textContent = 'ההעתקה נכשלה'; }
    setTimeout(() => ($('copyBtn').textContent = 'העתק'), 1800);
  });
  $('dlBtn').addEventListener('click', () => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([buildText()], { type: 'text/plain;charset=utf-8' }));
    a.download = 'kabala-draft.txt'; a.click(); URL.revokeObjectURL(a.href);
  });

  /* ---------- fictional sample ---------- */
  function fmt(daysAgo) {
    const d = new Date(Date.now() - daysAgo * 86400000);
    return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
  }
  $('sampleBtn').addEventListener('click', () => {
    dict.value = 'שם המטופל: ישראל ישראלי, ת.ז 123456789, טלפון 050-1234567. בן 74, נשוי, מתגורר ברחוב הרצל 12 בחולון עם אשתו שרה, עצמאי בתפקוד. ברקע יתר לחץ דם ואי ספיקת לב. אין סוכרת. מטופל בראמיפריל, פורוסמיד וביסופרולול. אין רגישות לתרופות. עבר כריתת כיס מרה לפני 10 שנים. הגיע עקב קוצר נשימה מתגבר כשבוע, בעיקר במאמץ, אורתופניאה ובצקות בשוקיים. ללא כאבי חזה, ללא חום. לא נטל פורוסמיד בימים האחרונים. אק"ג: קצב סינוס 95 לדקה, LBBB ידוע, ללא שינויי ST חדשים. בבדיקה במחלקה: לחץ דם 150/90, דופק 98, סטורציה 92% באוויר חדר, רטלים דו צדדיים בבסיסי הריאות, בצקות 2+ בשוקיים, JVP מורם.';
    $('blocklist').value = 'ישראלי, שרה';
    $('reports').innerHTML = '';
    addReport('מעבדה – מלר"ד', `תאריך ${fmt(0)}. Hb 12.1, WBC 9.8, Creatinine 1.4 (בסיס 1.1), Na 133, K 4.9, NT-proBNP 4200, hs-Troponin 18 ng/L, HbA1c 8.1%, CRP 12. מס' תיק 7654321.`);
    addReport('אקו קודם', `אקו מתאריך ${fmt(240)}: EF 40%, היפוקינזיה גלובלית, MR קל, הרחבת פרוזדור שמאלי. ד"ר כהן.`);
    refreshPreview();
  });

  refreshPreview();
})();
