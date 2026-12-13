// POST /api/transcribe  {image: base64, mime, ctx:{voices,first,time,flats,sharps,clefs,feedback}, provider?}
// מפתחות: משתני סביבה GEMINI_API_KEY / ANTHROPIC_API_KEY, או כותרות x-gemini-key / x-anthropic-key (BYOK).
import { buildPrompt, callGemini, callClaude } from '../lib/model.js';

export const config = { maxDuration: 60 };

export default async function handler(req, res) {
  res.setHeader('cache-control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ ok: false, error: 'POST only' });
  let body = req.body;
  if (typeof body === 'string') { try { body = JSON.parse(body); } catch { body = null; } }
  if (!body || typeof body.image !== 'string' || body.image.length < 100) return res.status(400).json({ ok: false, error: 'חסרה תמונה' });
  if (body.image.length > 4_300_000) return res.status(413).json({ ok: false, error: 'התמונה גדולה מדי' });
  const provider = body.provider === 'claude' ? 'claude' : 'gemini';
  const prompt = buildPrompt(body.ctx || {});
  try {
    if (provider === 'claude') {
      const key = req.headers['x-anthropic-key'] || process.env.ANTHROPIC_API_KEY;
      if (!key) return res.status(400).json({ ok: false, code: 'nokey', error: 'אין מפתח Claude' });
      const r = await callClaude({ key, image: body.image, mime: body.mime, prompt, base: process.env.ANTHROPIC_BASE });
      return res.status(200).json({ ok: true, ...r });
    }
    const key = req.headers['x-gemini-key'] || process.env.GEMINI_API_KEY;
    if (!key) return res.status(400).json({ ok: false, code: 'nokey', error: 'אין מפתח Gemini. הוסיפו GEMINI_API_KEY ב-Vercel או מפתח אישי בהגדרות.' });
    const models = (process.env.GEMINI_MODELS || 'gemini-2.5-pro,gemini-2.5-flash,gemini-2.0-flash').split(',').map(s => s.trim()).filter(Boolean);
    const r = await callGemini({ key, models, image: body.image, mime: body.mime, prompt, base: process.env.GEMINI_BASE || undefined });
    return res.status(200).json({ ok: true, ...r });
  } catch (e) {
    const quota = e.status === 429;
    return res.status(quota ? 429 : 502).json({ ok: false, code: quota ? 'quota' : 'model', error: quota ? 'מכסת המודל החינמי התמלאה. נסו שוב עוד דקה, או הוסיפו מפתח אישי בהגדרות.' : String(e.message || e).slice(0, 300) });
  }
}
