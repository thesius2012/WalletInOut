// Offline copy of the pages. The money itself goes through /api/ and is never kept here. quy/build.mjs writes the version.
const CACHE = 'quy-__VERSION__';
const FILES = ['./', 'look.css', 'style.css', 'app.js', 'core.js', 'budget.js', 'update.js', 'fund.js', 'manifest.webmanifest', 'icons/icon.svg', 'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable.png',
  'fonts/bvp-400.woff2', 'fonts/bvp-400-vi.woff2', 'fonts/bvp-500.woff2', 'fonts/bvp-500-vi.woff2', 'fonts/bvp-600.woff2', 'fonts/bvp-600-vi.woff2', 'fonts/bvp-700.woff2', 'fonts/bvp-700-vi.woff2'];

self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(all => Promise.all(all.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const { method, url, mode } = e.request;
  if (method !== 'GET' || !url.startsWith(self.registration.scope) || new URL(url).pathname.startsWith('/api/')) return;
  // The address holds the key of the fund, so a page is found without looking at it.
  e.respondWith(caches.open(CACHE).then(c => c.match(mode === 'navigate' ? './' : e.request, { ignoreSearch: true })).catch(() => undefined).then(hit => hit ?? fetch(e.request)));
});
