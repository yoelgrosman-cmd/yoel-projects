export default function handler(req, res) {
  res.setHeader('cache-control', 'no-store');
  res.status(200).json({ ok: true, gemini: !!process.env.GEMINI_API_KEY, claude: !!process.env.ANTHROPIC_API_KEY });
}
