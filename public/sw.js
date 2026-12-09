// Lets the home-screen app open without internet.
// - Pages: try the network first (so updates arrive), fall back to the saved copy.
// - App files (their names change with every build): use the saved copy, else download and save.
// - Everything else (the database, shop pictures) is never cached here.
const CACHE = 'our-lists-v1';

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then((res) => {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put('./', copy));
          return res;
        })
        .catch(() => caches.match('./').then((r) => r || Response.error())),
    );
    return;
  }

  event.respondWith(
    caches.match(req).then((hit) => hit || fetch(req).then((res) => {
      if (res.ok) {
        const copy = res.clone();
        caches.open(CACHE).then(async (c) => {
          // Keep only the newest app bundle.
          if (url.pathname.includes('/_expo/static/js/')) {
            for (const key of await c.keys()) {
              if (key.url.includes('/_expo/static/js/') && key.url !== req.url) c.delete(key);
            }
          }
          c.put(req, copy);
        });
      }
      return res;
    })),
  );
});
