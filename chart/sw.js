const APP_CACHE = "hak-btt2-app-v40";
const DATA_CACHE = "hak-btt2-data-v12";
const FLAGS_CACHE = "hak-btt2-flags-v1";
const OFFLINE_FLAG_URL = new URL("./__btt2_offline_mode__", self.location.href).href;
let _offlineModeAllowed = null;

async function isOfflineDataAllowed() {
  if (typeof _offlineModeAllowed === "boolean") return _offlineModeAllowed;
  try {
    const fc = await caches.open(FLAGS_CACHE);
    const res = await fc.match(OFFLINE_FLAG_URL);
    if (res) {
      const txt = (await res.text()).trim();
      _offlineModeAllowed = (txt === "1");
      return _offlineModeAllowed;
    }
  } catch (_) {}
  return false;
}

const APP_SHELL = [
  "./index.html",
  "./manifest.json",
  "./icon-192.png",
  "./icon-512.png",
  "./icon-180.png",
  "./btt2-workspace.css?v=6",
  "./btt-time.js?v=20261210-weekdays",
  "./btt2-drawings.js?v=7",
  "./btt2-phone.js?v=8",
  "./btt2-positions.js?v=10",
  "./btt2-instruments.js?v=3",
  "./btt2-challenge.js?v=10",
  "./btt2-split.js?v=8",
  "./btt2-workspace.js?v=17",
  "./confirmed-ranges.js",
  "./haks-ui.js",
  "./list-order.js",
  "./observations.js?v=20261231-obs1",
  "./position-tools.js?v=20261222",
  "./vendor/lightweight-charts.standalone.production.js"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(APP_CACHE)
      .then((cache) => cache.addAll(APP_SHELL.map((u) => new Request(u, { cache: "no-cache" }))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((k) => k !== APP_CACHE && k !== DATA_CACHE && k !== FLAGS_CACHE)
          .map((k) => caches.delete(k))
      )
    ).then(() => self.clients.claim())
  );
});

self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "CLEAR_DATA_CACHE") {
    event.waitUntil(caches.delete(DATA_CACHE));
  } else if (event.data && event.data.type === "SET_OFFLINE_MODE") {
    const on = !!event.data.enabled;
    _offlineModeAllowed = on;
    event.waitUntil(
      caches.open(FLAGS_CACHE).then((fc) => fc.put(OFFLINE_FLAG_URL, new Response(on ? "1" : "0")))
    );
  }
});

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
  const url = new URL(event.request.url);

  // Market data CSVs: Strictly respect "Activate Local Offline Mode":
  // - When ON: network first (when online), fallback to cached phone data when offline.
  // - When OFF: live internet ONLY; do not serve cached data offline.
  if (url.pathname.includes("/data/")) {
    event.respondWith(
      (async () => {
        const allowOffline = await isOfflineDataAllowed();
        const cache = allowOffline ? await caches.open(DATA_CACHE) : null;
        const cacheKey = url.origin + url.pathname;
        try {
          const fresh = await fetch(event.request);
          if (fresh && fresh.ok) {
            if (allowOffline && cache) cache.put(cacheKey, fresh.clone());
            return fresh;
          }
        } catch (_) {}
        if (!allowOffline) {
          throw new Error("Offline mode disabled and no internet");
        }
        const tailFallback = url.pathname.includes("/data/tail/")
          ? url.origin + url.pathname.replace("/data/tail/", "/data/")
          : null;
        const cached =
          (await cache.match(cacheKey)) ||
          (await cache.match(event.request)) ||
          (tailFallback ? await cache.match(tailFallback) : null);
        if (cached) return cached;
        throw new Error("Offline and not cached");
      })()
    );
    return;
  }

  if (event.request.mode === "navigate") {
    event.respondWith(
      caches.open(APP_CACHE).then(async (cache) => {
        const indexUrl = new URL("./index.html", self.location.href).href;
        const cached = (await cache.match(indexUrl)) || (await cache.match("./index.html")) || (await cache.match(event.request, { ignoreSearch: true }));
        const bgUpdate = fetch(indexUrl, { cache: "no-cache" }).then((fresh) => {
          if (fresh && fresh.ok) cache.put(indexUrl, fresh.clone());
          return fresh;
        }).catch(() => null);
        if (cached) {
          event.waitUntil(bgUpdate);
          return cached;
        }
        const net = await bgUpdate;
        if (net && net.ok) return net;
        throw new Error("Offline and app not cached");
      })
    );
    return;
  }

  if (url.pathname.includes("/chart/")) {
    event.respondWith(
      caches.open(APP_CACHE).then(async (cache) => {
        const cached = (await cache.match(event.request)) || (await cache.match(event.request, { ignoreSearch: true }));
        const bgUpdate = fetch(event.request.url, { cache: "no-cache" }).then((fresh) => {
          if (fresh && fresh.ok) cache.put(event.request, fresh.clone());
          return fresh;
        }).catch(() => null);
        if (cached) {
          event.waitUntil(bgUpdate);
          return cached;
        }
        const net = await bgUpdate;
        if (net && net.ok) return net;
        throw new Error("Offline");
      })
    );
  }
});
