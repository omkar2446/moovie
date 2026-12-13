const CACHE_NAME = "shro-shell-v3";
const TMDB_RUNTIME_CACHE = "shro-tmdb-v1";
const TMDB_IMAGE_FALLBACK = [
  "<svg xmlns='http://www.w3.org/2000/svg' width='500' height='750' viewBox='0 0 500 750'>",
  "<rect width='500' height='750' fill='#17171d'/>",
  "<circle cx='250' cy='270' r='82' fill='#292932'/>",
  "<path d='M120 620c18-130 92-198 130-198s112 68 130 198H120z' fill='#292932'/>",
  "<text x='250' y='690' fill='#9496ad' font-family='Arial,sans-serif' font-size='24' text-anchor='middle'>Poster unavailable</text>",
  "</svg>"
].join("");
const APP_SHELL = [
  "/",
  "/index.html",
  "/manifest.json",
  "/icons/shro-192.png",
  "/icons/shro-512.png"
];

self.addEventListener("install", event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    await cache.addAll(APP_SHELL);
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    const cacheNames = await caches.keys();
    await Promise.all(cacheNames
      .filter(name => name.startsWith("shro-shell-") && name !== CACHE_NAME)
      .map(name => caches.delete(name)));
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", event => {
  const { request } = event;
  const requestUrl = new URL(request.url);

  if (request.method !== "GET") return;

  if (requestUrl.hostname === "image.tmdb.org") {
    event.respondWith((async () => {
      const cached = await caches.match(request);
      if (cached) return cached;
      try {
        const response = await fetch(request);
        if (response.ok) {
          const cache = await caches.open(TMDB_RUNTIME_CACHE);
          await cache.put(request, response.clone());
        } else {
          return new Response(TMDB_IMAGE_FALLBACK, {
            status: 200,
            headers: { "Content-Type": "image/svg+xml", "Cache-Control": "public, max-age=86400" }
          });
        }
        return response;
      } catch (error) {
        if (cached) return cached;
        return new Response(TMDB_IMAGE_FALLBACK, {
          status: 200,
          headers: { "Content-Type": "image/svg+xml", "Cache-Control": "public, max-age=86400" }
        });
      }
    })());
    return;
  }

  if (requestUrl.hostname === "api.themoviedb.org") {
    event.respondWith((async () => {
      try {
        const response = await fetch(request);
        if (response.ok) {
          const cache = await caches.open(TMDB_RUNTIME_CACHE);
          await cache.put(request, response.clone());
        }
        return response;
      } catch (error) {
        return await caches.match(request) || Response.error();
      }
    })());
    return;
  }

  if (requestUrl.origin !== self.location.origin) return;

  if (request.mode === "navigate") {
    event.respondWith(fetch(request).catch(async () => (
      await caches.match("/index.html") || Response.error()
    )));
    return;
  }

  if (APP_SHELL.includes(requestUrl.pathname)) {
    event.respondWith((async () => (
      await caches.match(request) || fetch(request)
    ))());
  }
});
