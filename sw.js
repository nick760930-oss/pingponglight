// PingPongLight service worker: offline support for the static site.
const CACHE = 'ppl-v70';
// instrument samples never change: their own cache, named without a version, so a new release does not throw 5.6 MB of samples away and download them again (v68)
const SAMPLES = 'ppl-samples-1';
const PRECACHE = [
  './',
  'index.html',
  'lang-en.js',
  'lang-ja.js',
  'i18n.js',
  'i18n-dom.js',
  'songs.js',
  'cosmetics.js',
  'ai_bg.js',
  'game.js',
  'shop.js',
  'iap.js',
  'ach-data.js',
  'ach.js',
  'manifest.webmanifest',
  'icon-192.png',
  'icon-512.png',
  'credits.html',
  'privacy.html',
  'credits.en.html', 'privacy.en.html', 'credits.ja.html', 'privacy.ja.html',
  'terms.html', 'terms.en.html', 'terms.ja.html', 'doc-jp.js',
  'tokushoho.html', 'tokushoho.en.html', 'tokushoho.ja.html',
  'ai_stars.webp', 'ai_aurora.webp', 'ai_sea.webp', 'ai_sakura.webp', 'ai_lava.webp',
  'ai_snow.webp', 'ai_candy.webp', 'ai_nebula.webp', 'ai_paper.webp', 'ai_mysky.webp', 'ai_hall.webp', 'ai_starhall.webp',
  'meteor_1.webp', 'meteor_2.webp', 'meteor_3.webp',
  ...['good', 'fire', 'love', 'wow', 'clap', 'cry', 'gg', 'encore', 'strong', 'huff', 'zap', 'oops', 'party', 'tea', 'piano', 'drum', 'score', 'bow', 'sparkle', 'wave', 'wait', 'rocket', 'lol', 'stunned', 'melt', 'smirk', 'cool', 'boba', 'peek', 'please', 'game', 'coffee', 'galaxy'].map((k) => 'emo_' + k + '.webp'),
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(PRECACHE)));
  self.skipWaiting();
});

// Before an old versioned cache is deleted, the samples it holds move to the samples cache (an upgrade from v67 and earlier does not download 5.6 MB again)
function moveSamples(keys) {
  const olds = keys.filter((k) => k.startsWith('ppl-') && k !== CACHE && k !== SAMPLES);
  return caches.open(SAMPLES).then((dst) => Promise.all(olds.map((k) => caches.open(k)
    .then((src) => src.keys().then((reqs) => Promise.all(reqs.filter((r) => new URL(r.url).pathname.includes('/inst/'))
      .map((r) => dst.match(r).then((have) => have || src.match(r).then((res) => res && dst.put(r, res)))))))
    .catch(() => {})))).catch(() => {});
}

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => moveSamples(keys).then(() => keys))
      .then((keys) => Promise.all(
        keys.filter((k) => k.startsWith('ppl-') && k !== CACHE && k !== SAMPLES).map((k) => caches.delete(k))
      ))
      .then(() => self.clients.claim())
  );
});

function isPageRequest(req, url) {
  return req.mode === 'navigate'
    || url.pathname.endsWith('/')
    || url.pathname.endsWith('/index.html');
}

// Network first; fall back to cache when offline.
function networkFirst(req) {
  return fetch(req)
    .then((res) => {
      if (res.status !== 200) return res;
      return caches.open(CACHE)
        .then((cache) => cache.put(req, res.clone()))
        .catch(() => {})
        .then(() => res);
    })
    .catch(() => caches.match(req, { ignoreSearch: true })
      .then((hit) => hit || caches.match('index.html')));
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // Instrument samples never change: cache first (also keeps them available offline)
  if (url.pathname.includes('/inst/')) {
    event.respondWith(caches.open(SAMPLES).then((cache) => cache.match(req).then((hit) => hit || caches.match(req).then((old) => old || fetch(req).then((res) => {
      if (res.status === 200) { const c = res.clone(); cache.put(req, c).catch(() => {}); }
      return res;
    }))).catch(() => fetch(req))));
    return;
  }
  // Network first for everything (always the latest deploy online); the cache is the offline fallback.
  if (isPageRequest(req, url)) {
    event.respondWith(networkFirst(req));
  } else {
    event.respondWith(fetch(req).then((res) => {
      if (res.status === 200) { const c = res.clone(); caches.open(CACHE).then((cache) => cache.put(req, c)).catch(() => {}); }
      return res;
    }).catch(() => caches.match(req)));
  }
});
