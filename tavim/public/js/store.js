// ספרייה (localStorage), סריקות (IndexedDB), הגדרות, ושיתוף בקישור.
const LIB = 'tavim.library.v1', SET = 'tavim.settings.v1';
export const defaults = { instrument: 'piano', labels: 'latin', provider: 'gemini', geminiKey: '', claudeKey: '', myVoice: -1, scrollMode: 'page', countIn: true, metro: false, theme: 'auto', zoom: 1 };
export const getSettings = () => { try { return { ...defaults, ...JSON.parse(localStorage.getItem(SET) || '{}') }; } catch { return { ...defaults }; } };
export const saveSettings = s => localStorage.setItem(SET, JSON.stringify(s));

export function listPieces() { try { return JSON.parse(localStorage.getItem(LIB) || '[]'); } catch { return []; } }
export function getPiece(id) { return listPieces().find(p => p.id === id) || null; }
export function savePiece(p) {
  const all = listPieces(), i = all.findIndex(x => x.id === p.id);
  p.updated = Date.now();
  if (i >= 0) all[i] = p; else all.unshift(p);
  localStorage.setItem(LIB, JSON.stringify(all));
  return p;
}
export function deletePiece(id) { localStorage.setItem(LIB, JSON.stringify(listPieces().filter(p => p.id !== id))); scanDel(id); }

// ---- סריקות ----
const idb = () => new Promise((res, rej) => { const r = indexedDB.open('tavim', 1); r.onupgradeneeded = () => r.result.createObjectStore('scans'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
export async function scanPut(id, arr) { try { const d = await idb(); d.transaction('scans', 'readwrite').objectStore('scans').put(arr, id); } catch {} }
export async function scanGet(id) { try { const d = await idb(); return await new Promise(r => { const q = d.transaction('scans').objectStore('scans').get(id); q.onsuccess = () => r(q.result || null); q.onerror = () => r(null); }); } catch { return null; } }
export async function scanDel(id) { try { const d = await idb(); d.transaction('scans', 'readwrite').objectStore('scans').delete(id); } catch {} }

// ---- שיתוף: JSON → deflate-raw → base64url (תואם לקישורי "קולות") ----
const b64u = u8 => { let s = ''; u8.forEach(b => s += String.fromCharCode(b)); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
const unb64u = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
async function pipe(data, stream) { return new Uint8Array(await new Response(new Blob([data]).stream().pipeThrough(stream)).arrayBuffer()); }
export async function encodePiece(p) {
  const q = { ...p }; delete q.src; delete q.updated;
  return b64u(await pipe(new TextEncoder().encode(JSON.stringify(q)), new CompressionStream('deflate-raw')));
}
export async function decodePiece(s) {
  return JSON.parse(new TextDecoder().decode(await pipe(unb64u(s), new DecompressionStream('deflate-raw'))));
}
export async function shareUrl(p) { return location.origin + location.pathname + '#p=' + await encodePiece(p); }
export function hashPiece() { const m = /[#&]p=([A-Za-z0-9_-]+)/.exec(location.hash); return m ? m[1] : null; }
