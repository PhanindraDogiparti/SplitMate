/* SplitMate Service Worker — Offline Caching & Push Notifications */

const STATIC_CACHE = "splitmate-static-v3";
const ASSET_CACHE = "splitmate-assets-v1";
const API_CACHE = "splitmate-api-v1";

const PRECACHE_URLS = [
  "/",
  "/index.html",
  "/manifest.webmanifest",
  "/favicon.svg",
  "/icons/icon-192.png",
  "/icons/icon-512.png",
  "/icons/icon-maskable-512.png",
  "/icons/apple-touch-icon.png",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(STATIC_CACHE)
      .then((cache) =>
        Promise.allSettled(PRECACHE_URLS.map((url) => cache.add(url))),
      )
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  const allowedCaches = new Set([STATIC_CACHE, ASSET_CACHE, API_CACHE]);
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys.map((key) =>
            allowedCaches.has(key) ? Promise.resolve() : caches.delete(key),
          ),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("message", (event) => {
  const data = event.data;
  if (!data || typeof data !== "object") return;

  if (data.type === "SKIP_WAITING") {
    self.skipWaiting();
  }

  if (data.type === "CLEAR_API_CACHE") {
    event.waitUntil(caches.delete(API_CACHE));
  }
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);

  if (request.method !== "GET") return;
  if (url.protocol !== "http:" && url.protocol !== "https:") return;

  // 1. Navigation requests -> Network-first with 2s timeout + offline index.html fallback
  if (request.mode === "navigate") {
    event.respondWith(
      (async () => {
        const networkFetch = fetch(request).then((response) => {
          if (response && response.ok) {
            const copy = response.clone();
            caches.open(STATIC_CACHE).then((cache) => cache.put("/index.html", copy));
          }
          return response;
        });

        try {
          const timeoutPromise = new Promise((_, reject) =>
            setTimeout(() => reject(new Error("nav-timeout")), 2000),
          );
          return await Promise.race([networkFetch, timeoutPromise]);
        } catch {
          const cached = await caches.match("/index.html");
          if (cached) return cached;
          try {
            return await networkFetch;
          } catch {
            return new Response("Offline — SplitMate could not load.", {
              status: 503,
              headers: { "Content-Type": "text/plain" },
            });
          }
        }
      })(),
    );
    return;
  }

  // 2. API GET requests (excluding auth) -> Network-first with cached JSON fallback
  if (url.pathname.startsWith("/api/")) {
    if (url.pathname.startsWith("/api/v1/auth/")) return;

    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response && response.ok) {
            const copy = response.clone();
            caches.open(API_CACHE).then((cache) => cache.put(request, copy));
          }
          return response;
        })
        .catch(async () => {
          const cached = await caches.match(request);
          if (cached) {
            const headers = new Headers(cached.headers);
            headers.set("X-SplitMate-Cache", "HIT");
            return new Response(cached.body, {
              status: cached.status,
              statusText: cached.statusText,
              headers,
            });
          }
          return new Response(
            JSON.stringify({
              offline: true,
              message: "You are offline and this data is not cached yet.",
            }),
            {
              status: 503,
              headers: { "Content-Type": "application/json" },
            },
          );
        }),
    );
    return;
  }

  // 3. Static assets & Google Fonts -> Stale-while-revalidate
  const isSameOrigin = url.origin === self.location.origin;
  const isFontOrigin =
    url.origin === "https://fonts.googleapis.com" ||
    url.origin === "https://fonts.gstatic.com";

  if (isSameOrigin || isFontOrigin) {
    event.respondWith(
      caches.open(ASSET_CACHE).then(async (cache) => {
        const cached = await cache.match(request);
        const networkPromise = fetch(request)
          .then((response) => {
            if (response && (response.ok || response.type === "opaque")) {
              cache.put(request, response.clone());
            }
            return response;
          })
          .catch(() => cached);

        return cached || networkPromise;
      }),
    );
  }
});

// =============================================================================
// PUSH NOTIFICATIONS
// =============================================================================
self.addEventListener("push", (event) => {
  let payload = {
    title: "SplitMate",
    body: "You have a new expense or settlement update.",
    url: "/group",
    tag: "splitmate-update",
  };

  if (event.data) {
    try {
      const parsed = event.data.json();
      payload = {
        title: parsed.title || payload.title,
        body: parsed.body || parsed.message || payload.body,
        url: parsed.url || (parsed.groupId ? `/groups/${parsed.groupId}` : payload.url),
        tag: parsed.tag || parsed.id || payload.tag,
      };
    } catch {
      const text = event.data.text();
      if (text) payload.body = text;
    }
  }

  event.waitUntil(
    self.registration.showNotification(payload.title, {
      body: payload.body,
      icon: "/icons/icon-192.png",
      badge: "/icons/icon-192.png",
      tag: payload.tag,
      renotify: true,
      data: { url: payload.url },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const targetUrl =
    (event.notification.data && event.notification.data.url) || "/group";

  event.waitUntil(
    self.clients
      .matchAll({ type: "window", includeUncontrolled: true })
      .then((clientList) => {
        for (const client of clientList) {
          if ("focus" in client) {
            client.focus();
            if ("navigate" in client) {
              return client.navigate(targetUrl);
            }
            return client;
          }
        }
        if (self.clients.openWindow) {
          return self.clients.openWindow(targetUrl);
        }
        return undefined;
      }),
  );
});
