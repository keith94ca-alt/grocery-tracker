// Grocery Tracker v2 service worker: keeps the list and last-known prices
// readable in the store with no signal.
//  - pages, page data and GET /api/list: network first (4 s), then the last copy
//  - built assets (/_next/static, icons): cache first, they never change
//  - everything else (saving, exports, restore): straight to the network
// Old caches (including v1's) are removed on activate.
const VERSION = "v2-1";
const PAGES = `gt-pages-${VERSION}`;
const ASSETS = `gt-assets-${VERSION}`;
const NETWORK_TIMEOUT_MS = 4000;

self.addEventListener("install", () => self.skipWaiting());

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keep = new Set([PAGES, ASSETS]);
      for (const key of await caches.keys()) if (!keep.has(key)) await caches.delete(key);
      await self.clients.claim();
    })(),
  );
});

function isAsset(url) {
  return url.pathname.startsWith("/_next/static/") || /^\/(icon[-\w]*\.png|apple-icon.*|favicon\.ico)$/.test(url.pathname);
}

function isPageData(request, url) {
  if (request.mode === "navigate") return true;
  if (request.headers.get("RSC") === "1" || url.searchParams.has("_rsc")) return true;
  return url.pathname === "/api/list";
}

async function cacheFirst(request) {
  const cache = await caches.open(ASSETS);
  const hit = await cache.match(request);
  if (hit) return hit;
  const res = await fetch(request);
  if (res.ok && res.type === "basic") cache.put(request, res.clone());
  return res;
}

async function networkFirst(request) {
  const cache = await caches.open(PAGES);
  const network = fetch(request).then((res) => {
    if (res.ok && res.type === "basic") cache.put(request, res.clone());
    return res;
  });
  const timeout = new Promise((resolve) => setTimeout(resolve, NETWORK_TIMEOUT_MS, null));
  try {
    const first = await Promise.race([network, timeout]);
    if (first) return first;
  } catch {
    // offline: fall through to the cache
  }
  const cached = await cache.match(request, { ignoreVary: true });
  if (cached) return cached;
  try {
    return await network;
  } catch {
    return new Response(
      "<!doctype html><meta name=viewport content='width=device-width'><body style='font:16px system-ui;padding:24px;background:#f7f4ee'><h1>Offline</h1><p>This page hasn't been opened on this phone yet. Open the list once with signal and it will work offline after that.</p>",
      { status: 503, headers: { "Content-Type": "text/html; charset=utf-8" } },
    );
  }
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (isAsset(url)) event.respondWith(cacheFirst(request));
  else if (isPageData(request, url)) event.respondWith(networkFirst(request));
});
