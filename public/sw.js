const CACHE = "iabacu-offline-v1";

self.addEventListener("install", (event) => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names
      .filter((name) => name.startsWith("iabacu-offline-") && name !== CACHE)
      .map((name) => caches.delete(name)));
    await self.clients.claim();
  })());
});

// Keep this allowlist in sync with offline-packs.ts. Never handle API, account,
// session, Blob or React Server Component requests, even on a cache hit.
function publicDocument(request) {
  if (request.method !== "GET" || request.headers.has("authorization") || request.headers.has("rsc")) return false;
  const url = new URL(request.url);
  if (url.search || url.hash || url.username || url.password) return false;
  const local = url.origin === self.location.origin;
  if (!local && url.protocol !== "https:") return false;
  if (/(^|\.)(clerk\.|clerk[^.]*\.com$|blob\.)/i.test(url.hostname)) return false;
  if (local && /^\/(?:offline\.mjs|pdfjs\/(?:standard_fonts\/)?[\w.-]+\.(?:mjs|ttf|pfb))$/.test(url.pathname)) return true;
  return (local && /^\/exam\/[\w-]+(?:\/barem)?$/.test(url.pathname)) ||
    /^\/(?:exams|archive|bac\/pdf|olympiad\/pdf|olimpiade|olimpiada-matematica)\/[\w./-]+\.pdf$/.test(url.pathname);
}

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (!publicDocument(request)) return;
  event.respondWith((async () => {
    if (request.mode === "navigate" && new URL(request.url).pathname.startsWith("/exam/")) {
      // Prefer the live workspace. Never serve a saved Next.js shell with
      // missing chunks or a previous deploy's session state.
      try {
        return await fetch(request);
      } catch (error) {
        const cache = await caches.open(CACHE);
        const manifest = await cache.match("/__iabacu_offline_manifest__");
        const id = new URL(request.url).pathname.split("/")[2];
        if (manifest && new Map(await manifest.json()).has(id)) {
          const reader = await cache.match("/offline.html");
          if (reader) return reader;
        }
        throw error;
      }
    }
    const cached = await caches.match(request, { cacheName: CACHE }).catch(() => undefined);
    return cached ?? fetch(request);
  })());
});
