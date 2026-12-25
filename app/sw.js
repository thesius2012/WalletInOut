// Offline copy of the app. tools/build.mjs writes the version; a new version replaces the whole copy at once.
const CACHE = 'chitieu-__VERSION__';
const FILES = ['./', 'index.html', 'style.css', 'app.js', 'core.js', 'budget.js', 'views.js', 'store.js', 'pay.js', 'banks.js', 'scan.js', 'jsqr.js', 'inbox.js', 'fund-link.js', 'update.js', 'xong.html', 'huong-dan.html', 'manifest.webmanifest',
  'icons/icon.svg', 'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable.png',
  'fonts/bvp-400.woff2', 'fonts/bvp-400-vi.woff2', 'fonts/bvp-500.woff2', 'fonts/bvp-500-vi.woff2', 'fonts/bvp-600.woff2', 'fonts/bvp-600-vi.woff2', 'fonts/bvp-700.woff2', 'fonts/bvp-700-vi.woff2'];

self.addEventListener('install', e => e.waitUntil(
  caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(
  // Other apps on the same address keep their copies.
  caches.keys().then(all => Promise.all(all.filter(k => k.startsWith('chitieu-') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || !e.request.url.startsWith(self.registration.scope)) return;
  e.respondWith(caches.open(CACHE).then(c => c.match(e.request, { ignoreSearch: true })).catch(() => undefined).then(hit => hit ?? fetch(e.request)));
});
