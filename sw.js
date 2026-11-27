/* Service worker LMS HUB — cache app shell (statis). Panggilan ke script.google.com TIDAK pernah di-cache. */
const VER = 'lmshub-v1.0.1', SHELL = ['./', 'index.html', 'css/app.css', 'js/config.js', 'js/ui.js', 'js/api.js', 'js/qr.js', 'js/app.js', 'js/lib.js', 'js/v-dash.js', 'js/v-courses.js', 'js/v-player.js', 'js/v-staff.js', 'js/v-admin.js', 'manifest.json', 'icons/icon.svg', 'icons/icon-192.png', 'icons/icon-512.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(VER).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== VER).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  if (u.hostname.endsWith('script.google.com') || u.hostname.endsWith('googleusercontent.com') || u.hostname === 'accounts.google.com') return;   // API & login: langsung ke jaringan
  if (u.origin === location.origin) {
    // stale-while-revalidate: tampil cepat dari cache, perbarui di belakang layar
    e.respondWith(caches.open(VER).then(async c => { const hit = await c.match(e.request, { ignoreSearch: true }); const net = fetch(e.request).then(r => { if (r.ok) c.put(e.request, r.clone()); return r; }).catch(() => hit); return hit || net; }));
  } else if (/fonts\.(googleapis|gstatic)\.com$/.test(u.hostname)) {
    e.respondWith(caches.open(VER).then(async c => { const hit = await c.match(e.request); return hit || fetch(e.request).then(r => { c.put(e.request, r.clone()); return r; }).catch(() => hit); }));
  }
});
