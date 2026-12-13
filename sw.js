// PingPongLight service worker, v74: the web version is closed (the site now only points to the App Store).
// Browsers that installed an earlier version pick this one up on their next online visit: it deletes the offline
// copy of the game (all ppl- caches, the instrument samples included), unregisters itself and reloads open pages,
// which then reach the download page. No new page registers a service worker any more.
self.addEventListener('install', () => self.skipWaiting());

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('ppl-')).map((k) => caches.delete(k))))
      .then(() => self.registration.unregister())
      .then(() => self.clients.matchAll({ type: 'window' }))
      .then((list) => Promise.all(list.filter((c) => !new URL(c.url).pathname.startsWith('/get')).map((c) => c.navigate(c.url).catch(() => {}))))
      .catch(() => {})
  );
});
// keep this file on the site for good: a player who comes back after a long time still needs it to clear the old copy
// no fetch handler: every request goes straight to the network
