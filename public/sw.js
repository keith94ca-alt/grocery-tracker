// Grocery Tracker v2 service worker: keeps the list and last-known prices
// readable in the store with no signal.
//  - pages and page data: network first (4 s), then the last copy
//  - /api/list: straight to the network. The page keeps the newest list itself; a copy
//    from here looked like a fresh answer and un-ticked things on weak signal
//  - built assets (/_next/static, icons, the barcode reader in /zxing): cache first, they never change
//  - everything else (saving, exports, restore): straight to the network
// Old caches (including v1's) are removed on activate.
const VERSION = "v2-2";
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
  return url.pathname.startsWith("/_next/static/") || url.pathname.startsWith("/zxing/") || /^\/(icon[-\w]*\.png|apple-icon.*|favicon\.ico)$/.test(url.pathname);
}

function isPageData(request, url) {
  if (request.mode === "navigate") return true;
  return request.headers.get("RSC") === "1" || url.searchParams.has("_rsc");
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
      "<!doctype html><meta name=viewport content='width=device-width'><body style='font:16px system-ui;padding:24px;background:#f7f4ee'><h1>Offline</h1><p>This page hasn't been opened on this phone yet. Try again when you have signal.</p><p><a href='/' style='display:inline-block;padding:12px 18px;border-radius:12px;background:#1a1916;color:#fff;font-weight:600;text-decoration:none'>Back to the list</a></p><script>const again=()=>fetch('/api/health',{cache:'no-store'}).then(r=>{if(r.ok)location.reload()}).catch(()=>{});addEventListener('online',again);setInterval(again,8000)</script>",
      { status: 503, headers: { "Content-Type": "text/html; charset=utf-8" } },
    );
  }
}

// "Thursday deals" (Settings): one notification a week; tapping it opens Specials.
self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { body: event.data ? event.data.text() : "" };
  }
  event.waitUntil(
    self.registration.showNotification(data.title || "Thursday deals", {
      body: data.body || "New flyers are in.",
      tag: data.tag || "thursday-deals",
      icon: "/icon-192.png",
      data: { url: data.url || "/specials" },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const target = new URL(event.notification.data?.url || "/specials", self.location.origin).href;
  event.waitUntil(
    (async () => {
      const open = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      for (const c of open) {
        if (new URL(c.url).origin !== self.location.origin) continue;
        await c.focus();
        return c.navigate(target);
      }
      return self.clients.openWindow(target);
    })(),
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (isAsset(url)) event.respondWith(cacheFirst(request));
  else if (isPageData(request, url)) event.respondWith(networkFirst(request));
});
