// Service worker: מאפשר התקנה ושומר את מעטפת האפליקציה במטמון. ציונים שנפתחו נשמרים גם הם.
const VER = 'mr-v1';
const SHELL = ['/', '/index.html', '/styles.css', '/manifest.webmanifest', '/js/app.js', '/js/api.js', '/js/audio.js', '/js/musicxml.js', '/js/render.js', '/icons/icon-192.png', '/icons/icon-512.png', '/icons/icon.svg', '/samples/ode-to-joy.musicxml'];
self.addEventListener('install', e => { e.waitUntil(caches.open(VER).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== VER).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;
  const isScore = /^\/api\/pieces\/[^/]+\/score$/.test(url.pathname);
  if (url.pathname.startsWith('/api/') && !isScore) return;         // שאר ה-API תמיד מהרשת
  if (isScore) {                                                      // ציונים: רשת קודם, ואם אין — מהמטמון
    e.respondWith(fetch(req).then(r => { const c = r.clone(); caches.open(VER).then(x => x.put(req, c)); return r; }).catch(() => caches.match(req)));
    return;
  }
  // מעטפת: מהמטמון מיד, ומתעדכן ברקע
  e.respondWith(caches.match(req).then(hit => {
    const net = fetch(req).then(r => { if (r.ok) { const c = r.clone(); caches.open(VER).then(x => x.put(req, c)); } return r; }).catch(() => hit);
    return hit || net;
  }));
});
