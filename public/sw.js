const CACHE = "life-os-private-v3";
const OFFLINE_URL = "/offline";
let privateCacheGeneration = 0;
const pendingCacheWrites = new Set();
let privateCacheClear = Promise.resolve();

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
    const generation = privateCacheGeneration;
    const networkResponse = fetch(request);
    // Clone before handing the response to the browser, but let HTML stream while
    // the cache consumes its own body. A storage failure must not hide a good response.
    const cacheWrite = networkResponse.then((response) => {
      if (
        generation !== privateCacheGeneration ||
        !response.ok || response.redirected || response.url !== request.url ||
        !(cacheableNavigation || cacheableApi)
      ) return;

      const copy = response.clone();
      const pending = privateCacheClear.then(async () => {
        if (generation !== privateCacheGeneration) return;
        const cache = await caches.open(CACHE);
        if (generation === privateCacheGeneration) await cache.put(request, copy);
      }).catch(() => undefined);
      pendingCacheWrites.add(pending);
      void pending.then(() => pendingCacheWrites.delete(pending));
      return pending;
    }).catch(() => undefined);
    event.waitUntil(cacheWrite);
    event.respondWith(
      networkResponse.catch(async () => {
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

// Browsers rotate push subscriptions on their own. Without this handler the server keeps
// the stale endpoint, the next send returns 410, the subscription row is deleted and every
// scheduled job is canceled — notifications stop for good with no user-visible signal.
self.addEventListener("pushsubscriptionchange", (event) => {
  event.waitUntil(resubscribePush(event));
});

async function resubscribePush(event) {
  const oldEndpoint = event.oldSubscription?.endpoint;
  try {
    const applicationServerKey =
      event.oldSubscription?.options?.applicationServerKey || (await fetchApplicationServerKey());
    if (!applicationServerKey) return;

    const subscription =
      event.newSubscription ||
      (await self.registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey,
      }));

    const saved = await fetch("/api/v1/push/subscriptions", {
      method: "PUT",
      credentials: "same-origin",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(subscription),
    });
    if (!saved.ok) {
      console.warn("push_resubscribe_rejected", saved.status);
      return;
    }

    if (oldEndpoint && oldEndpoint !== subscription.endpoint) {
      await fetch("/api/v1/push/subscriptions", {
        method: "DELETE",
        credentials: "same-origin",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ endpoint: oldEndpoint }),
      }).catch(() => undefined);
    }
  } catch (error) {
    // The next app visit re-registers the current subscription from PwaProvider, so a
    // failure here only delays recovery instead of losing it.
    console.warn("push_resubscribe_failed", error);
  }
}

async function fetchApplicationServerKey() {
  const response = await fetch("/api/v1/push/vapid-public-key", { credentials: "same-origin" });
  if (!response.ok) return null;
  const { key } = await response.json();
  return typeof key === "string" && key.length > 0 ? key : null;
}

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
  if (event.data === "CLEAR_PRIVATE_CACHE") {
    privateCacheGeneration += 1;
    // Clear immediately, and again after already-started writes. Responses from
    // requests started before logout cannot populate the next private cache.
    const cleared = Promise.all([
      privateCacheClear,
      caches.delete(CACHE),
      Promise.allSettled([...pendingCacheWrites]),
    ]).then(() => caches.delete(CACHE));
    // Cache writes from a subsequent sign-in start after the final clear, so an
    // old request finishing late cannot erase the new session's offline copy.
    privateCacheClear = cleared.catch(() => undefined);
    event.waitUntil(cleared);
  }
});
