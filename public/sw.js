const CACHE_NAME = "scrap-app-v1";
const APP_SHELL = [
  "/",
  "/editor",
  "/manifest.webmanifest",
  "/icons/scrap-192.png",
  "/icons/scrap-512.png",
];

async function cacheResponse(request, response, errorMessage) {
  try {
    const cache = await caches.open(CACHE_NAME);
    await cache.put(request, response.clone());
  } catch (error) {
    console.error(errorMessage, error);
  }
  return response;
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(APP_SHELL))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith("scrap-app-") && key !== CACHE_NAME)
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);

  if (request.method !== "GET" || url.origin !== self.location.origin) return;

  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request)
        .then((response) =>
          response.ok
            ? cacheResponse(
                request,
                response,
                "Could not cache the visited page",
              )
            : response,
        )
        .catch(async () => {
          const cachedPage = await caches.match(request);
          if (cachedPage) return cachedPage;

          const appShell = await caches.match("/");
          if (appShell) return appShell;

          return Response.error();
        }),
    );
    return;
  }

  if (
    request.destination === "script" ||
    request.destination === "style" ||
    request.destination === "image" ||
    request.destination === "font"
  ) {
    event.respondWith(
      caches.match(request).then((cached) => {
        if (cached) return cached;

        return fetch(request).then((response) =>
          response.ok
            ? cacheResponse(
                request,
                response,
                "Could not cache a static resource",
              )
            : response,
        );
      }),
    );
  }
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const targetUrl = new URL(
    event.notification.data?.url || "/",
    self.location.origin,
  );
  if (targetUrl.origin !== self.location.origin) {
    targetUrl.pathname = "/";
  }

  event.waitUntil(
    self.clients
      .matchAll({ type: "window", includeUncontrolled: true })
      .then((clients) => {
        for (const client of clients) {
          if ("focus" in client) {
            return client.navigate(targetUrl.href).then(() => client.focus());
          }
        }
        return self.clients.openWindow(targetUrl.href);
      }),
  );
});
