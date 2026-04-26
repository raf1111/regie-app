/**
 * Service Worker — Regie-App
 * Cache-First für alle statischen Assets.
 * Bei neuem SW-Deployment: CACHE_VERSION erhöhen → alten Cache löschen.
 */

const CACHE_VERSION = 'regie-v8';
const STATIC_ASSETS = [
  './',
  './index.html',
  './styles.css',
  './app.js',
  './manifest.json',
  './icon.svg',
];

/* --- Install: alle Assets voraufladen --- */
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_VERSION).then((cache) => {
      return cache.addAll(STATIC_ASSETS);
    })
  );
  // Sofort aktivieren, nicht auf alten SW warten
  self.skipWaiting();
});

/* --- Activate: alte Caches aufräumen --- */
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => key !== CACHE_VERSION)
          .map((key) => caches.delete(key))
      )
    )
  );
  self.clients.claim();
});

/* --- Fetch: Cache-First Strategie --- */
self.addEventListener('fetch', (event) => {
  // Nur GET-Requests cachen
  if (event.request.method !== 'GET') return;

  // chrome-extension:// und andere Nicht-HTTP-Requests ignorieren
  if (!event.request.url.startsWith('http')) return;

  event.respondWith(
    caches.match(event.request).then((cached) => {
      if (cached) {
        // Im Hintergrund neu laden (Stale-While-Revalidate Light)
        // damit beim nächsten Besuch aktueller Code da ist
        fetch(event.request)
          .then((response) => {
            if (response && response.status === 200) {
              caches.open(CACHE_VERSION).then((cache) => {
                cache.put(event.request, response);
              });
            }
          })
          .catch(() => {}); // Offline → kein Problem, cached Version nutzen

        return cached;
      }

      // Nicht gecached → Netz versuchen und gleich cachen
      return fetch(event.request).then((response) => {
        if (!response || response.status !== 200) return response;

        const responseKlon = response.clone();
        caches.open(CACHE_VERSION).then((cache) => {
          cache.put(event.request, responseKlon);
        });
        return response;
      });
    })
  );
});
