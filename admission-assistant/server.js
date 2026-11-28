/* Admission assistant — dependency-free Node server.
 *   node server.js                     → http://localhost:3000
 *   ANTHROPIC_API_KEY=... node server.js → real filling with Claude
 * Without a key it runs in DEMO mode (canned answer for the built-in sample only).
 * The server never logs or stores request content. */
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const TEMPLATE = require('./public/template.js');
const { scrub, looksIdentifying } = require('./public/scrub.js');
const { demoResult } = require('./demo.js');

const PORT = process.env.PORT || 3000;
const MODEL = process.env.ADMISSION_MODEL || 'claude-sonnet-5-5';
const API_KEY = process.env.ANTHROPIC_API_KEY || '';
const PUBLIC = path.join(__dirname, 'public');
const FIELD_IDS = TEMPLATE.flatMap((s) => s.fields.map((f) => f.id));

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml' };

const SYSTEM = `You help an internal-medicine physician write an admission note (קבלה) in Hebrew.
You receive (1) the physician's dictation, transcribed from speech, and (2) pasted reports from hospital systems (labs, echo, ECG, earlier discharge letters).
All identifying details were removed beforehand; placeholders like [שם] or [לפני 8 חודשים] are expected. Never try to guess identity.

Rules:
- Fill ONLY from the provided material. Never invent findings, values, doses or history. If a field is not covered, omit it.
- Write each value in concise Hebrew medical style (standard abbreviations and English terms are fine).
- "source": "dictation" if it came from the physician's words, "report" if from a pasted report, "suggestion" if it is your own inference (e.g. differential diagnosis, plan ideas).
- "verify": true for every numeric value read from a report and for anything uncertain or poorly transcribed.
- "contradictions": list conflicts between dictation and reports (e.g. "no diabetes" said, but HbA1c is elevated). Be specific.
- "missing_questions": short questions the physician has not yet asked that the template expects (PQRST details, medication compliance, infectious exposure, family history, etc.).
- differential: use the VITAMIN CDE categories, only those relevant, marked as suggestion.
- You support a clinician; do not present anything as a final diagnosis.`;

const TOOL = {
  name: 'fill_admission',
  description: 'Return the filled admission note fields.',
  input_schema: {
    type: 'object',
    properties: {
      fields: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            id: { type: 'string', enum: FIELD_IDS },
            value: { type: 'string' },
            source: { type: 'string', enum: ['dictation', 'report', 'suggestion'] },
            verify: { type: 'boolean' },
          },
          required: ['id', 'value', 'source', 'verify'],
        },
      },
      contradictions: { type: 'array', items: { type: 'string' } },
      missing_questions: { type: 'array', items: { type: 'string' } },
    },
    required: ['fields', 'contradictions', 'missing_questions'],
  },
};

function readBody(req, limit = 300_000) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on('data', (c) => { size += c.length; if (size > limit) { reject(new Error('too large')); req.destroy(); } else chunks.push(c); });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

function json(res, code, obj) {
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(obj));
}

async function callClaude(dictation, reports) {
  const content = [
    `<dictation>\n${dictation}\n</dictation>`,
    ...reports.map((r, i) => `<report index="${i + 1}" type="${r.type || 'דוח'}">\n${r.text}\n</report>`),
  ].join('\n\n');
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 90_000);
  try {
    const resp = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      signal: ctl.signal,
      headers: { 'x-api-key': API_KEY, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
      body: JSON.stringify({
        model: MODEL, max_tokens: 4000, system: SYSTEM,
        tools: [TOOL], tool_choice: { type: 'tool', name: TOOL.name },
        messages: [{ role: 'user', content }],
      }),
    });
    if (!resp.ok) throw new Error(`Claude API ${resp.status}`);
    const data = await resp.json();
    const block = (data.content || []).find((b) => b.type === 'tool_use');
    if (!block) throw new Error('no structured result');
    return block.input;
  } finally { clearTimeout(timer); }
}

async function handleFill(req, res) {
  let body;
  try { body = JSON.parse(await readBody(req)); } catch { return json(res, 400, { error: 'bad request' }); }
  const blocklist = Array.isArray(body.blocklist) ? body.blocklist.map(String) : [];
  // Defense in depth: scrub again server-side, even though the browser already did.
  const dictation = scrub(String(body.dictation || ''), { blocklist }).text;
  const reports = (Array.isArray(body.reports) ? body.reports : []).slice(0, 12)
    .map((r) => ({ type: String(r.type || '').slice(0, 40), text: scrub(String(r.text || ''), { blocklist }).text }));
  if (looksIdentifying(dictation) || reports.some((r) => looksIdentifying(r.text))) {
    return json(res, 422, { error: 'הטקסט עדיין מכיל מזהה אפשרי – הסר אותו ונסה שוב.' });
  }
  if (!dictation.trim() && !reports.length) return json(res, 400, { error: 'אין תוכן למילוי' });

  if (!API_KEY) return json(res, 200, { mode: 'demo', ...demoResult(dictation, reports) });
  try {
    return json(res, 200, { mode: 'live', ...(await callClaude(dictation, reports)) });
  } catch (e) {
    return json(res, 502, { error: 'שגיאה בשירות המילוי: ' + e.message });
  }
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://x');
    if (req.method === 'POST' && url.pathname === '/api/fill') return await handleFill(req, res);
    if (req.method === 'GET' && url.pathname === '/api/status') return json(res, 200, { mode: API_KEY ? 'live' : 'demo' });
    if (req.method !== 'GET') { res.writeHead(405); return res.end(); }
    const rel = url.pathname === '/' ? 'index.html' : url.pathname.slice(1);
    const file = path.normalize(path.join(PUBLIC, rel));
    if (!file.startsWith(PUBLIC + path.sep) || !fs.existsSync(file)) { res.writeHead(404); return res.end('not found'); }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    fs.createReadStream(file).pipe(res);
  } catch { res.writeHead(500); res.end(); }
});

if (require.main === module) {
  server.listen(PORT, () => console.log(`Admission assistant on http://localhost:${PORT}  (${API_KEY ? 'LIVE – Claude ' + MODEL : 'DEMO mode – no ANTHROPIC_API_KEY'})`));
}
module.exports = { server };
