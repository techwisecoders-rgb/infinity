/* Service worker with offline Company Page fallback.
   Clears old dynamic caches on activation while preserving the static offline company page. */
const OFFLINE_CACHE = "infinity-offline-company-v1";
const OFFLINE_ASSETS = [
  "/company.html",
  "/company",
  "/default-avatar.png",
  "/infinity-mark.svg",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(OFFLINE_CACHE);
      await Promise.allSettled(OFFLINE_ASSETS.map((url) => cache.add(url)));
      self.skipWaiting();
    })()
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      if ("caches" in self) {
        const cacheNames = await caches.keys();
        await Promise.all(
          cacheNames
            .filter((name) => name !== OFFLINE_CACHE)
            .map((name) => caches.delete(name))
        );
      }
      await self.clients.claim();
    })()
  );
});

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;

  if (event.request.mode === "navigate") {
    event.respondWith(
      (async () => {
        try {
          return await fetch(event.request);
        } catch {
          const cache = await caches.open(OFFLINE_CACHE);
          return (
            (await cache.match("/company.html")) ||
            (await cache.match("/company")) ||
            Response.error()
          );
        }
      })()
    );
    return;
  }

  const reqUrl = new URL(event.request.url);
  if (
    reqUrl.origin === self.location.origin &&
    (reqUrl.pathname === "/company.html" ||
      reqUrl.pathname === "/default-avatar.png" ||
      reqUrl.pathname === "/infinity-mark.svg")
  ) {
    event.respondWith(
      (async () => {
        try {
          const networkRes = await fetch(event.request);
          if (networkRes && networkRes.ok) {
            const cache = await caches.open(OFFLINE_CACHE);
            cache.put(event.request, networkRes.clone()).catch(() => {});
          }
          return networkRes;
        } catch {
          const cache = await caches.open(OFFLINE_CACHE);
          return (await cache.match(event.request)) || Response.error();
        }
      })()
    );
  }
});
