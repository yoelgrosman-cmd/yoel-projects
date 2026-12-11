let code = localStorage.getItem('mr:code') || '';
// כתובת שרת: ריקה = אותו מקור (דפדפן / אפליקציית מחשב). באפליקציית אנדרואיד היא נקבעת בהגדרות.
let base = (localStorage.getItem('mr:server') || '').replace(/\/+$/, '');
export const getServer = () => base;
export const setServer = u => { base = (u || '').trim().replace(/\/+$/, ''); localStorage.setItem('mr:server', base); };
export const isNative = () => !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform());
export const setCode = c => { code = c; localStorage.setItem('mr:code', c); };

async function req(path, opts = {}) {
  const r = await fetch(base + path, { ...opts, headers: { ...(opts.headers || {}), 'x-access-code': code } });
  if (r.status === 401) { const e = new Error('נדרש קוד גישה'); e.status = 401; throw e; }
  if (!r.ok) {
    let m = 'שגיאה (' + r.status + ')';
    try { m = (await r.json()).error || m; } catch {}
    throw new Error(m);
  }
  return r;
}
export const config = () => fetch(base + '/api/config').then(r => r.json());
export const check = () => req('/api/check').then(r => r.json());
export const list = () => req('/api/pieces').then(r => r.json());
export const get = id => req('/api/pieces/' + id).then(r => r.json());
export const scoreText = id => req('/api/pieces/' + id + '/score').then(r => r.text());
export const patch = (id, body) => req('/api/pieces/' + id, { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }).then(r => r.json());
export const retry = id => req('/api/pieces/' + id + '/retry', { method: 'POST' }).then(r => r.json());
export const remove = id => req('/api/pieces/' + id, { method: 'DELETE' }).then(r => r.json());
export const pageUrl = (id, n) => `${base}/api/pieces/${id}/pages/${n}` + (code ? `?code=${encodeURIComponent(code)}` : '');

export function upload(files, title, onProgress) {
  return new Promise((resolve, reject) => {
    const fd = new FormData();
    fd.append('title', title || '');
    files.forEach(f => fd.append('files', f, f.name));
    const x = new XMLHttpRequest();
    x.open('POST', base + '/api/pieces');
    x.setRequestHeader('x-access-code', code);
    x.upload.onprogress = e => e.lengthComputable && onProgress && onProgress(e.loaded / e.total);
    x.onload = () => {
      let body = {}; try { body = JSON.parse(x.responseText); } catch {}
      if (x.status === 401) { const e = new Error('נדרש קוד גישה'); e.status = 401; return reject(e); }
      x.status >= 200 && x.status < 300 ? resolve(body) : reject(new Error(body.error || 'ההעלאה נכשלה'));
    };
    x.onerror = () => reject(new Error('אין חיבור לשרת'));
    x.send(fd);
  });
}
