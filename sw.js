const CACHE = 'fridge-app-v32';
const ASSETS = [
  './app.html',
  './manifest.webmanifest',
  './icon-192.png',
  './icon-512.png',
  './ocr.js',
  './ocr/tesseract.min.js',
  './ocr/worker.min.js',
  './ocr/tesseract-core-simd-lstm.wasm.js',
  './ocr/tesseract-core-simd-lstm.wasm',
  './ocr/tesseract-core-lstm.wasm.js',
  './ocr/tesseract-core-lstm.wasm',
  './ocr/lang/eng.traineddata',
  './ocr/lang/kor.traineddata',
  './ocr-paddle.js'
];

const PADDLE_ASSET_CACHE = 'fridge-ocr-assets-v1';

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE)
      .then((cache) => cache.addAll(ASSETS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys
        .filter((key) => key !== CACHE && key !== PADDLE_ASSET_CACHE)
        .map((key) => caches.delete(key))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;

  const url = event.request.url;

  if (url.includes('/ocr-paddle/')) {
    event.respondWith(
      caches.open(PADDLE_ASSET_CACHE)
        .then((cache) => cache.match(url).then((cached) => {
          if (cached) return cached;
          return fetch(event.request).then((response) => {
            if (response && response.ok) {
              const copy = response.clone();
              caches.open(PADDLE_ASSET_CACHE).then((cache) => cache.put(event.request, copy));
            }
            return response;
          });
        }))
    );

    return;
  }

  event.respondWith(
    fetch(event.request)
      .then((response) => {
        const copy = response.clone();
        caches.open(CACHE).then((cache) => cache.put(event.request, copy));
        return response;
      })
      .catch(() => caches.match(event.request).then((response) => response || caches.match('./app.html')))
  );
});
