/* Minimal, valid service worker. It intentionally does not cache dynamic feed data
   and clears any leftover Cache Storage entries when activated. */
self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      if ("caches" in self) {
        const cacheNames = await caches.keys();
        await Promise.all(cacheNames.map((name) => caches.delete(name)));
      }
      await self.clients.claim();
    })(),
  );
});
