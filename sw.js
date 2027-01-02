// Makes the app open without a connection: keeps a copy of its files on the device and always serves that copy.
// Lessons and answers are not here, see store.js.
//
// Change VERSION whenever any file changes. Devices then fetch the new files in the background and use them as
// soon as the first screen is open. `node --test tests/version.test.js` says which VERSION to use.
const VERSION = '2ead4382d7';
const FILES = ['./', 'style.css', 'app.js', 'rules.js', 'format.js', 'store.js', 'sync.js', 'sound.js', 'voice.js', 'screens/dom.js', 'screens/goal.js', 'screens/home.js', 'screens/practice.js', 'screens/together.js', 'screens/settings.js', 'screens/taps.js', 'sample/course.json', 'sample/l01/lesson.json',
  'manifest.webmanifest', 'icons/favicon-32.png', 'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png', 'fonts/jost-400.woff2', 'fonts/jost-500.woff2', 'fonts/jost-600.woff2'];
const NAME = 'ferlessons-' + VERSION;

self.addEventListener('install', event => {
  event.waitUntil(caches.open(NAME).then(cache => Promise.all(FILES.map(async f => {
    // With the version in the address, no cache on the way can give an older file.
    const reply = await fetch(`${f}?v=${VERSION}`, { cache: 'reload' });
    if (!reply.ok) throw new Error(f);
    await cache.put(f, reply);
  }))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', event => {
  event.waitUntil(caches.keys()
    .then(names => Promise.all(names.filter(n => n.startsWith('ferlessons-') && n !== NAME).map(n => caches.delete(n))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET' || new URL(event.request.url).origin !== location.origin) return;
  event.respondWith(caches.open(NAME).then(cache => cache.match(event.request, { ignoreSearch: true })).then(hit => hit || fetch(event.request)));
});
