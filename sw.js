// Makes the app open without a connection: keeps a copy of its files on the device and always serves that copy.
// Lessons and answers are not here, see store.js.
//
// Change VERSION whenever any file changes. Devices then fetch the new files in the background and use them as
// soon as the first screen is open. `node --test tests/version.test.js` says which VERSION to use.
const VERSION = '9969266bc5';
const FILES = ['./', 'style.css', 'app.js', 'rules.js', 'session.js', 'format.js', 'mistakes.js', 'store.js', 'sync.js', 'packs.js', 'sound.js', 'screens/dom.js', 'screens/feedback.js', 'screens/goal.js', 'screens/home.js', 'screens/kinds.js', 'screens/player.js', 'screens/practice.js', 'screens/recordings.js', 'screens/room.js', 'screens/together.js', 'screens/settings.js', 'screens/taps.js', 'screens/text.js', 'sample/course.json', 'sample/l01/lesson.json',
  'manifest.webmanifest', 'icons/favicon-32.png', 'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png', 'fonts/jost-400.woff2', 'fonts/jost-500.woff2', 'fonts/jost-600.woff2'];
const NAME = 'ferlessons-' + VERSION;

self.addEventListener('install', event => event.waitUntil(install()));

// For some minutes after a change, GitHub's servers may still give the old copy of one file and the new one of another,
// and two versions may not work together. VERSION is worked out from all files, so it tells whether these are the right
// ones. If not, the app stays as it is, and the browser tries again when it looks for a new version the next time.
async function install() {
  const replies = await Promise.all(FILES.map(f => fetch(f, { cache: 'reload' })));  // not from the browser's own cache
  const all = new Blob(await Promise.all(replies.map(reply => reply.clone().blob())));
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', await all.arrayBuffer()));
  const version = [...hash.slice(0, 5)].map(n => n.toString(16).padStart(2, '0')).join('');
  if (version !== VERSION) throw new Error(`These files are version ${version}, and not ${VERSION}.`);
  const cache = await caches.open(NAME);
  await Promise.all(FILES.map((f, i) => cache.put(f, replies[i])));
  await self.skipWaiting();
}

self.addEventListener('activate', event => {
  event.waitUntil(caches.keys()
    .then(names => Promise.all(names.filter(n => n.startsWith('ferlessons-') && n !== NAME).map(n => caches.delete(n))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET' || new URL(event.request.url).origin !== location.origin) return;
  event.respondWith(caches.open(NAME).then(cache => cache.match(event.request, { ignoreSearch: true })).then(hit => hit || fetch(event.request)));
});
