const CACHE_NAME = "basic-english-app-shell-v1";

async function cacheShell() {
  const cache = await caches.open(CACHE_NAME);
  const response = await fetch(new Request("./", { cache: "no-store" }));
  const html = await response.clone().text();
  const assetUrls = [...html.matchAll(/(?:src|href)="([^"]+)"/g)].map(
    ([, url]) => new URL(url, self.location.href).href,
  );

  await cache.put("./", response);
  await cache.addAll(assetUrls);
}

self.addEventListener("install", (event) => {
  event.waitUntil(cacheShell().then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET" || new URL(event.request.url).origin !== self.location.origin) {
    return;
  }

  event.respondWith(
    caches.open(CACHE_NAME).then(async (cache) => {
      if (event.request.mode === "navigate") {
        try {
          const response = await fetch(event.request);
          await cache.put(event.request, response.clone());
          return response;
        } catch {
          return (await cache.match(event.request)) ?? cache.match("./");
        }
      }

      return (
        (await cache.match(event.request)) ??
        fetch(event.request).then(async (response) => {
          if (response.ok) await cache.put(event.request, response.clone());
          return response;
        })
      );
    }),
  );
});
