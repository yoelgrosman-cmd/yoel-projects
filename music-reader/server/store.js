// אחסון קטעים על הדיסק: data/pieces/<id>/{meta.json, pages/*, score.musicxml}
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const SCORE_EXT = new Set(['.xml', '.musicxml', '.mxl']);

export class PieceStore {
  constructor(dir) {
    this.dir = dir;
    this.piecesDir = path.join(dir, 'pieces');
    fs.mkdirSync(this.piecesDir, { recursive: true });
    fs.mkdirSync(this.tmpDir(), { recursive: true });
  }
  tmpDir() { const d = path.join(this.dir, 'tmp'); fs.mkdirSync(d, { recursive: true }); return d; }
  _dir(id) {
    if (!/^[a-z0-9-]{8,40}$/.test(id)) return null;
    return path.join(this.piecesDir, id);
  }
  _metaPath(id) { const d = this._dir(id); return d && path.join(d, 'meta.json'); }
  _read(id) {
    const p = this._metaPath(id);
    try { return p ? JSON.parse(fs.readFileSync(p, 'utf8')) : null; } catch { return null; }
  }
  _write(meta) {
    const p = this._metaPath(meta.id);
    const tmp = p + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(meta, null, 2));
    fs.renameSync(tmp, p);
  }
  create({ title, files }) {
    const id = crypto.randomUUID();
    const d = this._dir(id);
    const pagesDir = path.join(d, 'pages');
    fs.mkdirSync(pagesDir, { recursive: true });
    const stored = [];
    let hasScore = false, hasImage = false;
    files.forEach((f, i) => {
      const ext = path.extname(f.originalname || f.filename).toLowerCase() || path.extname(f.filename);
      const isScore = SCORE_EXT.has(ext);
      if (isScore) hasScore = true; else hasImage = true;
      const name = String(i + 1).padStart(2, '0') + ext;
      fs.renameSync(f.path, path.join(pagesDir, name));
      stored.push({ name, original: f.originalname, kind: isScore ? 'score' : (ext === '.pdf' ? 'pdf' : 'image') });
    });
    if (hasScore && hasImage) {
      fs.rmSync(d, { recursive: true, force: true });
      throw new Error('אי אפשר לערבב קבצי תווים (MusicXML) עם תמונות באותה העלאה');
    }
    const now = new Date().toISOString();
    const meta = {
      id, title, status: 'queued', stage: 'ממתין בתור', error: null,
      files: stored, source: hasScore ? 'musicxml' : 'omr',
      created: now, updated: now,
      voiceNames: null, report: null,
    };
    this._write(meta);
    return meta;
  }
  publicMeta(id) {
    const m = this._read(id);
    if (!m) return null;
    return { ...m, hasScore: !!this.scorePath(id), pages: m.files.filter(f => f.kind !== 'score').length };
  }
  meta(id) { return this._read(id); }
  list() {
    const out = [];
    for (const id of fs.readdirSync(this.piecesDir)) {
      const m = this.publicMeta(id);
      if (m) out.push(m);
    }
    return out.sort((a, b) => b.created.localeCompare(a.created));
  }
  patch(id, changes, internal = false) {
    const m = this._read(id);
    if (!m) return null;
    const allowed = internal ? ['status', 'stage', 'error', 'report', 'voiceNames', 'title']
                             : ['title', 'voiceNames'];
    for (const k of allowed) if (k in changes) m[k] = changes[k];
    if (typeof m.title === 'string') m.title = m.title.trim().slice(0, 120) || 'ללא שם';
    if (m.voiceNames && !Array.isArray(m.voiceNames)) m.voiceNames = null;
    m.updated = new Date().toISOString();
    this._write(m);
    return this.publicMeta(id);
  }
  scorePath(id) {
    const d = this._dir(id); if (!d) return null;
    const p = path.join(d, 'score.musicxml');
    return fs.existsSync(p) ? p : null;
  }
  writeScore(id, xml) { fs.writeFileSync(path.join(this._dir(id), 'score.musicxml'), xml); }
  pagePath(id, n) {
    const m = this._read(id); if (!m) return null;
    const f = m.files.filter(x => x.kind !== 'score')[n];
    if (!f) return null;
    const p = path.join(this._dir(id), 'pages', f.name);
    return fs.existsSync(p) ? p : null;
  }
  filesDir(id) { return path.join(this._dir(id), 'pages'); }
  workDir(id) { const w = path.join(this._dir(id), 'work'); fs.mkdirSync(w, { recursive: true }); return w; }
  remove(id) {
    const d = this._dir(id);
    if (!d || !fs.existsSync(d)) return false;
    fs.rmSync(d, { recursive: true, force: true });
    return true;
  }
}
