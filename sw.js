// Service worker: uloží soubory aplikace do telefonu, aby fungovala bez signálu.
// DŮLEŽITÉ: při každé změně aplikace zvyš číslo verze, jinak telefon zůstane u staré.

const PREFIX = 'treninkovy-denik-';
const CACHE = PREFIX + 'v4';
const FILES = [
  './', 'styles.css', 'manifest.webmanifest',
  'js/app.js', 'js/data.js', 'js/stats.js', 'js/splits.js', 'js/charts.js', 'js/timer.js', 'js/backup.js',
  'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png',
];

self.addEventListener('install', (event) => {
  const fresh = FILES.map((file) => new Request(file, { cache: 'reload' }));
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(fresh)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  // Na stejné adrese mohou běžet i jiné projekty, mažeme proto jen svoje staré verze.
  event.waitUntil(caches.keys().then((names) => Promise.all(
    names.filter((name) => name.startsWith(PREFIX) && name !== CACHE).map((name) => caches.delete(name)),
  )));
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  event.respondWith(
    caches.open(CACHE)
      .then((cache) => cache.match(event.request, { ignoreSearch: true }))
      .then((saved) => saved ?? fetch(event.request)),
  );
});
