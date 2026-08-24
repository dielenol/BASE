const CACHE = "life-os-private-v3";
const OFFLINE_URL = "/offline";

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll([OFFLINE_URL])));
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET" || new URL(request.url).origin !== self.location.origin) return;
  const url = new URL(request.url);
  const authNavigation = request.mode === "navigate" && (
    url.pathname === "/sign-in" ||
    url.pathname === "/api/auth" ||
    url.pathname.startsWith("/api/auth/")
  );
  if (authNavigation) return;
  const cacheableApi =
    url.pathname === "/api/v1/calendar/events" ||
    (url.pathname === "/api/v1/tasks" && url.searchParams.get("view") === "today");
  const cacheableNavigation =
    request.mode === "navigate" &&
    (url.pathname === "/today" || url.pathname === "/calendar") &&
    !url.searchParams.has("notificationJobId");
  if (request.mode === "navigate" || cacheableApi) {
    event.respondWith(
      fetch(request)
        .then(async (response) => {
          if (
            response.ok &&
            !response.redirected &&
            response.url === request.url &&
            (cacheableNavigation || cacheableApi)
          ) {
            const cache = await caches.open(CACHE);
            await cache.put(request, response.clone());
          }
          return response;
        })
        .catch(async () => {
          const cache = await caches.open(CACHE);
          const cached = await cache.match(request);
          if (cached) return cached;
          if (request.mode === "navigate") return cache.match(OFFLINE_URL);
          return new Response(JSON.stringify({ error: "OFFLINE" }), {
            status: 503,
            headers: { "content-type": "application/json" },
          });
        }),
    );
  }
});

self.addEventListener("push", (event) => {
  const data = event.data?.json() || {};
  event.waitUntil(
    self.registration.showNotification(data.title || "Life OS", {
      body: data.body || "확인할 항목이 있습니다.",
      icon: "/icon.png",
      badge: "/icon.png",
      tag: data.tag || "life-os",
      data: { url: data.url || "/today" },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = event.notification.data?.url || "/today";
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clients) => {
      const client = clients.find((item) => "focus" in item);
      return client ? client.navigate(url).then(() => client.focus()) : self.clients.openWindow(url);
    }),
  );
});

self.addEventListener("message", (event) => {
  if (event.data === "CLEAR_PRIVATE_CACHE") event.waitUntil(caches.delete(CACHE));
});
