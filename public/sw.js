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
  // The Android app's download (and its version note): straight from the network, never saved here.
  if (/\/(our-lists\.apk|apk\.json)$/.test(url.pathname)) return;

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

// ---------- Notifications (Web Push) ----------
// The server sends { title, body, data }. Always show something: iPhone stops delivering
// to apps that receive pushes without showing them.
self.addEventListener('push', (event) => {
  let msg = {};
  try {
    msg = event.data ? event.data.json() : {};
  } catch {
    msg = { body: event.data ? event.data.text() : '' };
  }
  event.waitUntil(
    self.registration.showNotification(msg.title || 'Our Lists', {
      body: msg.body || '',
      image: msg.image,
      icon: './icon-192.png',
      badge: './icon-192.png',
      data: msg.data || {},
    }),
  );
});

// Tapping it opens the app on the grocery list, or on the reminders for a reminder
// (or brings the open app to the front).
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const target = (event.notification.data || {}).open === 'reminders' ? 'reminders' : '';
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((open) => {
      for (const client of open) {
        if ('focus' in client) {
          client.postMessage({ type: 'open-groceries', open: target || undefined });
          return client.focus();
        }
      }
      return self.clients.openWindow(self.registration.scope + (target ? '?open=reminders' : ''));
    }),
  );
});
