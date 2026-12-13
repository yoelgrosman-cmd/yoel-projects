// קריאה למודלי ראייה: Gemini (ברירת מחדל, חינמי) ו-Claude (אופציונלי).
// קובץ זה משותף לפונקציית Vercel ולבדיקות.

import { SCHEMA, buildPrompt } from '../public/js/prompt.js';
export { SCHEMA, buildPrompt };

const sleep = ms => new Promise(r => setTimeout(r, ms));

async function geminiOnce(model, key, image, mime, prompt, base) {
  const url = `${base}/v1beta/models/${model}:generateContent?key=${encodeURIComponent(key)}`;
  const body = {
    contents: [{ role: 'user', parts: [{ inline_data: { mime_type: mime, data: image } }, { text: prompt }] }],
    generationConfig: { temperature: 0, responseMimeType: 'application/json', responseSchema: SCHEMA, maxOutputTokens: 16000 },
  };
  const res = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const text = await res.text();
  if (!res.ok) { const e = new Error(`gemini ${model} ${res.status}: ${text.slice(0, 200)}`); e.status = res.status; throw e; }
  const j = JSON.parse(text);
  const out = j.candidates?.[0]?.content?.parts?.map(p => p.text || '').join('') || '';
  if (!out) throw Object.assign(new Error('gemini: empty response'), { status: 502 });
  return { data: JSON.parse(out.replace(/^```json\s*|```$/g, '')), model };
}

export async function callGemini({ key, models, image, mime = 'image/jpeg', prompt, base = 'https://generativelanguage.googleapis.com', retries = 2 }) {
  let last;
  for (const model of models) {
    for (let a = 0; a <= retries; a++) {
      try { return await geminiOnce(model, key, image, mime, prompt, base); }
      catch (e) {
        last = e;
        if (e.status === 429 || e.status === 503 || e.status === 500) { if (a < retries) await sleep(800 * 2 ** a); else break; }
        else if (e instanceof SyntaxError) { if (a >= 1) break; }
        else break;
      }
    }
  }
  throw last || new Error('no models');
}

export async function callClaude({ key, model = 'claude-sonnet-5-5', image, mime = 'image/jpeg', prompt, base = 'https://api.anthropic.com' }) {
  const body = {
    model, max_tokens: 16000, temperature: 0,
    messages: [{ role: 'user', content: [
      { type: 'image', source: { type: 'base64', media_type: mime, data: image } },
      { type: 'text', text: prompt + '\nהחזר JSON בלבד, בלי טקסט נוסף, במבנה: {"key":{"flats":0,"sharps":0},"time":[4,4],"tempo":90,"voices":[{"clef":"treble","bars":[{"multirest":0,"ev":[{"p":"C4","d":1,"l":"syl","tie":false}]}]}]}' },
    ] }],
  };
  const res = await fetch(base + '/v1/messages', { method: 'POST', headers: { 'content-type': 'application/json', 'x-api-key': key, 'anthropic-version': '2023-06-01' }, body: JSON.stringify(body) });
  const text = await res.text();
  if (!res.ok) { const e = new Error(`claude ${res.status}: ${text.slice(0, 200)}`); e.status = res.status; throw e; }
  const out = JSON.parse(text).content?.map(c => c.text || '').join('') || '';
  const m = /\{[\s\S]*\}/.exec(out);
  if (!m) throw Object.assign(new Error('claude: no JSON'), { status: 502 });
  return { data: JSON.parse(m[0]), model };
}
