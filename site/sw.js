// Service worker: sayfa ile internet arasında duran yardımcı. İnternet varken her dosya internetten gelir, yani site
// hep günceldir; internet yokken en son saklanan kopya açılır.
const CACHE = 'mehburai';

// Sayfanın açılması için gerekenler. Yeni dosya eklenince buraya da yazılır; unutulursa test söyler.
// Büyük dosyalar (ses bankası, vendor) burada yoktur, ilk kullanıldıklarında saklanır.
const SHELL = [
  '/',
  '/css/style.css',
  '/manifest.webmanifest',
  '/favicon.ico',
  '/fonts/josefin-sans-latin-wght-normal.woff2',
  '/fonts/josefin-sans-latin-ext-wght-normal.woff2',
  '/img/chip.webp',
  '/img/logo.webp',
  '/js/api.js',
  '/js/app.js',
  '/js/bytes.js',
  '/js/config.js',
  '/js/dom.js',
  '/js/exe.js',
  '/js/files.js',
  '/js/film.js',
  '/js/gallery.js',
  '/js/gif.js',
  '/js/gl.js',
  '/js/i18n.js',
  '/js/image-files.js',
  '/js/images.js',
  '/js/markdown.js',
  '/js/music.js',
  '/js/ready.js',
  '/js/save.js',
  '/js/scenes.js',
  '/js/sky.js',
  '/js/song.js',
  '/js/sound-files.js',
  '/js/space.js',
  '/js/storage.js',
  '/js/styles.js',
  '/js/video-files.js',
  '/js/video.js',
  '/js/voice.js',
  '/js/walk.js',
  '/js/zip.js',
];

// Hepsi birden değişir: biri bile inmezse eski kopya olduğu gibi kalır, eski ve yeni dosyalar karışmaz.
const refresh = async () => (await caches.open(CACHE)).addAll(SHELL.map((path) => new Request(path, { cache: 'no-cache' })));

self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(refresh());
});

self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const { origin, pathname } = new URL(request.url);
  // Sohbet API'sine hiç dokunulmaz.
  if (request.method !== 'GET' || origin !== self.location.origin) return;
  const opening = request.mode === 'navigate';
  if (opening) event.waitUntil(refresh().catch(() => {}));
  event.respondWith(
    fetch(request).then(
      (response) => {
        if (!opening && response.status === 200 && !SHELL.includes(pathname)) {
          const copy = response.clone();
          event.waitUntil(caches.open(CACHE).then((cache) => cache.put(request, copy)).catch(() => {}));
        }
        return response;
      },
      async (error) => {
        const saved = await caches.match(request, { ignoreSearch: true, ignoreVary: true });
        if (saved) return saved;
        throw error;
      },
    ),
  );
});
