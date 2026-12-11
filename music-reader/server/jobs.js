// תור עיבוד: טיפול בקבצי MusicXML, או עיבוד תמונה + זיהוי תווים (Audiveris).
import fs from 'node:fs';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import AdmZip from 'adm-zip';
import { preparePdfForOmr } from './imaging.js';

const AUDIVERIS_CMD = process.env.AUDIVERIS_CMD || 'audiveris';
const OMR_TIMEOUT_MS = (+process.env.OMR_TIMEOUT_MIN || 10) * 60 * 1000;

function findExecutable(cmd) {
  if (cmd.includes('/') || cmd.includes('\\')) return fs.existsSync(cmd);
  const exts = process.platform === 'win32' ? ['.exe', '.bat', '.cmd', ''] : [''];
  for (const dir of (process.env.PATH || '').split(path.delimiter)) {
    for (const e of exts) if (dir && fs.existsSync(path.join(dir, cmd + e))) return true;
  }
  return false;
}

export class JobQueue {
  constructor(store) {
    this.store = store;
    this.pending = [];
    this.running = false;
    this.omrAvailable = findExecutable(AUDIVERIS_CMD);
    if (!this.omrAvailable) console.warn(`אזהרה: מנוע הזיהוי (${AUDIVERIS_CMD}) לא נמצא. העלאת MusicXML תעבוד, צילום/PDF לא.`);
  }
  resumePending() {
    for (const m of this.store.list()) {
      if (m.status === 'queued' || m.status === 'processing') {
        this.store.patch(m.id, { status: 'queued', stage: 'ממתין בתור' }, true);
        this.enqueue(m.id);
      }
    }
  }
  enqueue(id) { this.pending.push(id); this._next(); }
  async _next() {
    if (this.running) return;
    const id = this.pending.shift();
    if (!id) return;
    this.running = true;
    try { await this._process(id); }
    catch (e) {
      console.error('עיבוד נכשל', id, e);
      this.store.patch(id, { status: 'error', stage: 'נכשל', error: e.message || String(e) }, true);
    }
    this.running = false;
    setImmediate(() => this._next());
  }
  _stage(id, stage) { this.store.patch(id, { status: 'processing', stage }, true); }

  async _process(id) {
    const meta = this.store.meta(id);
    if (!meta) return;
    this._stage(id, 'מתחיל');
    let xml;
    if (meta.source === 'musicxml') {
      this._stage(id, 'קורא קובץ תווים');
      const f = meta.files[0];
      xml = readMusicXml(path.join(this.store.filesDir(id), f.name));
    } else {
      if (!this.omrAvailable) throw new Error('מנוע זיהוי התווים (Audiveris) אינו מותקן בשרת. אפשר להעלות קובץ MusicXML במקום.');
      this._stage(id, 'משפר את התמונה');
      const work = this.store.workDir(id);
      const input = await preparePdfForOmr(meta.files.map(f => ({ ...f, path: path.join(this.store.filesDir(id), f.name) })), work);
      this._stage(id, 'מזהה תווים (זה יכול לקחת כמה דקות)');
      const outDir = path.join(work, 'omr');
      fs.rmSync(outDir, { recursive: true, force: true });
      fs.mkdirSync(outDir, { recursive: true });
      await runAudiveris(input, outDir);
      const out = findScoreFile(outDir);
      if (!out) throw new Error('המנוע לא הפיק קובץ תווים. ייתכן שהתמונה לא ברורה מספיק.');
      xml = readMusicXml(out);
      fs.rmSync(work, { recursive: true, force: true });
    }
    this._stage(id, 'בודק את התוצאה');
    const report = analyze(xml);
    if (!report.notes) throw new Error('לא זוהו תווים בקובץ');
    this.store.writeScore(id, xml);
    this.store.patch(id, { status: 'ready', stage: 'מוכן', error: null, report }, true);
  }
}

export function readMusicXml(file) {
  const ext = path.extname(file).toLowerCase();
  if (ext === '.mxl') {
    const zip = new AdmZip(file);
    const entries = zip.getEntries().filter(e => !e.isDirectory);
    let rootName = null;
    const c = entries.find(e => e.entryName === 'META-INF/container.xml');
    if (c) {
      const m = /full-path="([^"]+)"/.exec(c.getData().toString('utf8'));
      if (m) rootName = m[1];
    }
    const e = (rootName && entries.find(x => x.entryName === rootName))
      || entries.find(x => /\.(xml|musicxml)$/i.test(x.entryName) && !x.entryName.startsWith('META-INF'));
    if (!e) throw new Error('קובץ MXL ריק או לא תקין');
    return e.getData().toString('utf8');
  }
  return fs.readFileSync(file, 'utf8');
}

function findScoreFile(dir) {
  let best = null;
  const walk = d => {
    for (const n of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, n.name);
      if (n.isDirectory()) walk(p);
      else if (/\.(mxl|musicxml)$/i.test(n.name) || (/\.xml$/i.test(n.name) && !/\.omr$/i.test(n.name))) {
        if (!best || fs.statSync(p).size > fs.statSync(best).size) best = p;
      }
    }
  };
  walk(dir);
  return best;
}

function runAudiveris(input, outDir) {
  return new Promise((resolve, reject) => {
    const args = ['-batch', '-transcribe', '-export', '-output', outDir, '--', input];
    const p = spawn(AUDIVERIS_CMD, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    let log = '';
    const add = d => { log = (log + d).slice(-4000); };
    p.stdout.on('data', add); p.stderr.on('data', add);
    const t = setTimeout(() => { p.kill('SIGKILL'); reject(new Error('זמן הזיהוי חרג מהמותר')); }, OMR_TIMEOUT_MS);
    p.on('error', e => { clearTimeout(t); reject(new Error('הפעלת מנוע הזיהוי נכשלה: ' + e.message)); });
    p.on('close', code => {
      clearTimeout(t);
      code === 0 ? resolve() : reject(new Error(`מנוע הזיהוי הסתיים בשגיאה (${code}). ${log.split('\n').slice(-5).join(' ')}`));
    });
  });
}

// בדיקה גסה בצד השרת: כמה חלקים, תיבות ותווים. הבדיקה המלאה (משכים בתיבה) נעשית באפליקציה.
export function analyze(xml) {
  const parts = (xml.match(/<part\s+id=/g) || []).length;
  const measures = (xml.match(/<measure[\s>]/g) || []).length;
  const notes = (xml.match(/<note[\s>]/g) || []).length;
  const rests = (xml.match(/<rest[\s/>]/g) || []).length;
  return { parts, measures, notes: notes - rests, rests };
}
