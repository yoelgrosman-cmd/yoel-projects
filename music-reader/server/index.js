// שרת "לומדים תווים": מגיש את האפליקציה, שומר ספרייה, ומריץ זיהוי תווים (OMR) ברקע.
import express from 'express';
import multer from 'multer';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PieceStore } from './store.js';
import { JobQueue } from './jobs.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const PORT = +process.env.PORT || 3000;
const DATA_DIR = path.resolve(process.env.DATA_DIR || path.join(ROOT, 'data'));
const ACCESS_CODE = process.env.ACCESS_CODE || '';       // אופציונלי: קוד גישה משותף למקהלה
const MAX_MB = +process.env.MAX_UPLOAD_MB || 40;

const store = new PieceStore(DATA_DIR);
const queue = new JobQueue(store);

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '1mb' }));

// CORS: רק לאפליקציית האנדרואיד (מקור localhost של Capacitor). דפדפן וממשק רגיל באותו מקור לא צריכים.
const NATIVE_ORIGIN = /^(https?|capacitor|ionic):\/\/localhost(:\d+)?$/;
app.use((req, res, next) => {
  const o = req.get('origin');
  if (o && NATIVE_ORIGIN.test(o)) {
    res.setHeader('Access-Control-Allow-Origin', o);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Headers', 'content-type, x-access-code');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, DELETE, OPTIONS');
    if (req.method === 'OPTIONS') return res.sendStatus(204);
  }
  next();
});

// ---- אימות (אם הוגדר ACCESS_CODE) ----
function auth(req, res, next) {
  if (!ACCESS_CODE) return next();
  const given = req.get('x-access-code') || req.query.code || '';
  if (given === ACCESS_CODE) return next();
  res.status(401).json({ error: 'נדרש קוד גישה' });
}
app.get('/api/config', (req, res) => res.json({
  needsCode: !!ACCESS_CODE,
  omr: queue.omrAvailable,
  version: '1.0.0',
}));
app.get('/api/check', auth, (req, res) => res.json({ ok: true }));

// ---- העלאה ----
const upload = multer({
  storage: multer.diskStorage({
    destination: (req, file, cb) => cb(null, store.tmpDir()),
    filename: (req, file, cb) => cb(null, Date.now() + '-' + Math.random().toString(36).slice(2) + path.extname(file.originalname).toLowerCase()),
  }),
  limits: { fileSize: MAX_MB * 1024 * 1024, files: 30 },
});

app.post('/api/pieces', auth, upload.array('files', 30), (req, res) => {
  try {
    const files = req.files || [];
    if (!files.length) return res.status(400).json({ error: 'לא נשלחו קבצים' });
    const title = String(req.body.title || '').trim() || path.parse(files[0].originalname).name || 'קטע חדש';
    const piece = store.create({ title, files });
    queue.enqueue(piece.id);
    res.status(201).json(store.publicMeta(piece.id));
  } catch (e) {
    console.error(e);
    res.status(400).json({ error: e.message });
  }
});

app.get('/api/pieces', auth, (req, res) => res.json(store.list()));
app.get('/api/pieces/:id', auth, (req, res) => {
  const m = store.publicMeta(req.params.id);
  m ? res.json(m) : res.status(404).json({ error: 'לא נמצא' });
});
app.get('/api/pieces/:id/score', auth, (req, res) => {
  const f = store.scorePath(req.params.id);
  if (!f) return res.status(404).json({ error: 'הציון עדיין לא מוכן' });
  res.type('application/xml').sendFile(f);
});
app.get('/api/pieces/:id/pages/:n', auth, (req, res) => {
  const f = store.pagePath(req.params.id, +req.params.n);
  f ? res.sendFile(f) : res.status(404).end();
});
app.patch('/api/pieces/:id', auth, (req, res) => {
  const m = store.patch(req.params.id, req.body || {});
  m ? res.json(m) : res.status(404).json({ error: 'לא נמצא' });
});
app.post('/api/pieces/:id/retry', auth, (req, res) => {
  const m = store.publicMeta(req.params.id);
  if (!m) return res.status(404).json({ error: 'לא נמצא' });
  store.patch(req.params.id, { status: 'queued', error: null }, true);
  queue.enqueue(req.params.id);
  res.json(store.publicMeta(req.params.id));
});
app.delete('/api/pieces/:id', auth, (req, res) => {
  store.remove(req.params.id) ? res.json({ ok: true }) : res.status(404).json({ error: 'לא נמצא' });
});

// ---- קבצים סטטיים ----
app.use(express.static(path.join(ROOT, 'public'), {
  setHeaders(res, p) {
    if (p.endsWith('sw.js')) res.setHeader('Cache-Control', 'no-cache');
    if (p.endsWith('.webmanifest')) res.type('application/manifest+json');
  },
}));

app.use((err, req, res, next) => {
  console.error(err);
  const msg = err.code === 'LIMIT_FILE_SIZE' ? `הקובץ גדול מדי (מקסימום ${MAX_MB}MB)` : (err.message || 'שגיאה');
  res.status(err.status || 400).json({ error: msg });
});

export function start(port = PORT, host = process.env.HOST || undefined) {
  return new Promise((resolve, reject) => {
    const srv = app.listen(port, host, () => {
      console.log(`לומדים תווים רץ על http://localhost:${srv.address().port}  (נתונים: ${DATA_DIR})`);
      queue.resumePending();
      resolve({ srv, store, queue });
    });
    srv.on('error', reject);
  });
}
if (process.argv[1] === fileURLToPath(import.meta.url)) start();
