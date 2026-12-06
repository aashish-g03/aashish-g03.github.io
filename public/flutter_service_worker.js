// The old Flutter site (before v3) registered a service worker at this URL. Browsers re-check it on a visit; this
// version takes over, deletes the old site's caches, unregisters itself and reloads its open tabs onto the network.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys()) await caches.delete(key);
      await self.registration.unregister();
      for (const client of await self.clients.matchAll({ type: 'window' })) client.navigate(client.url);
    })(),
  );
});
