// Mode hors ligne : l'app s'ouvre même sans réseau.
// - Pages : on essaie le réseau (5 s max), sinon on montre la dernière version gardée.
// - Fichiers de l'app (/_next/static) : ils ne changent jamais de contenu, on les garde dès le premier passage.
// - /api : jamais gardé (les ventes sans réseau sont gérées par l'app elle-même).
const C = 'myauto-v21';
const BASE = ['/', '/manifest.json', '/logo-192.png', '/logo.png', '/logo-hermes.png', '/favicon.ico', '/fonts/outfit-latin-800-normal.woff2'];

async function preparer() {
  const c = await caches.open(C);
  await c.addAll(BASE);
  // Garde aussi les fichiers JavaScript et CSS de la page d'accueil, pour qu'elle s'ouvre sans réseau dès la 1re visite
  try {
    const html = await (await c.match('/')).text();
    const urls = [...new Set([...html.matchAll(/(?:src|href)="(\/_next\/static\/[^"]+)"/g)].map(m => m[1]))];
    await Promise.all(urls.map(u => c.add(u).catch(() => {})));
  } catch {}
}
self.addEventListener('install', e => { self.skipWaiting(); e.waitUntil(preparer()); });
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x !== C).map(x => caches.delete(x)))).then(() => self.clients.claim())));

const avecDelai = (p, ms) => new Promise((ok, ko) => { const t = setTimeout(() => ko(new Error('lent')), ms); p.then(r => { clearTimeout(t); ok(r); }, err => { clearTimeout(t); ko(err); }); });

self.addEventListener('fetch', e => {
  const req = e.request;
  const u = new URL(req.url);
  if (req.method !== 'GET' || u.origin !== location.origin || u.pathname.startsWith('/api/')) return;

  if (u.pathname.startsWith('/_next/static/')) {
    e.respondWith(caches.match(req).then(r => r || fetch(req).then(res => { if (res.ok) { const copie = res.clone(); caches.open(C).then(c => c.put(req, copie)); } return res; })));
    return;
  }

  if (req.mode === 'navigate') {
    const reseau = fetch(req).then(res => { if (res.ok && res.type === 'basic' && !res.redirected) { const copie = res.clone(); caches.open(C).then(c => c.put(u.pathname, copie)); } return res; });
    e.respondWith(avecDelai(reseau, 5000).catch(() => caches.match(req, { ignoreSearch: true }).then(r => r || (u.pathname === '/' ? caches.match('/') : null)).then(r => r || reseau)));
    return;
  }

  e.respondWith(fetch(req).then(res => { if (res.ok) { const copie = res.clone(); caches.open(C).then(c => c.put(req, copie)); } return res; }).catch(() => caches.match(req)));
});
