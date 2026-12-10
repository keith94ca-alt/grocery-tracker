// Grocery Tracker v2 service worker.
// For now it only removes v1's caches (v1 cached pages forever) and stays out of
// the way: no fetch handler, so every request goes straight to the network.
// Offline support comes in a later phase.
self.addEventListener("install", () => self.skipWaiting());

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(keys.map((key) => caches.delete(key)));
      await self.clients.claim();
    })(),
  );
});
