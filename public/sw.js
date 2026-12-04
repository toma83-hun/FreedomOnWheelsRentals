/* FreedomOnWheels service worker.
 * Safety rules:
 *  - Only public, non-sensitive GET responses are ever cached.
 *  - /admin, /account, /api, /book, /pay, /login, /media of private files are NEVER cached.
 *  - Availability (/api/availability) is network-only so stale availability is never shown as current.
 *  - Navigations are network-first; the cache is only used when offline, and an offline page is shown otherwise.
 */
const VERSION = "fow-v1";
const STATIC = `${VERSION}-static`;
const PAGES = `${VERSION}-pages`;
const PRECACHE = ["/offline.html", "/icons/icon-192.png", "/icons/icon-512.png", "/icon.svg"];
const PRIVATE = /^\/(admin|account|api|book|pay|login|register|mfa|reset|logout)(\/|$)/;
const PUBLIC_PAGES = /^\/($|rvs|guides|blog|faq|about|contact|how-it-works|policies|privacy|terms|reviews|install|rv-rentals-san-diego)/;

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(STATIC).then((c) => c.addAll(PRECACHE)));
});
self.addEventListener("message", (e) => { if (e.data === "SKIP_WAITING") self.skipWaiting(); });
self.addEventListener("activate", (e) => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (!k.startsWith(VERSION)) await caches.delete(k);
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (PRIVATE.test(url.pathname)) return; // straight to network, never cached

  // Immutable build assets & public media: cache-first
  if (url.pathname.startsWith("/_next/static/") || url.pathname.startsWith("/icons/") || url.pathname.startsWith("/media/") || url.pathname.startsWith("/brand/")) {
    e.respondWith(caches.open(STATIC).then(async (c) => {
      const hit = await c.match(req);
      if (hit) return hit;
      const res = await fetch(req);
      if (res.ok) c.put(req, res.clone());
      return res;
    }));
    return;
  }

  // Public pages: network-first, fall back to cached copy (with a banner injected client-side) or offline page.
  if (req.mode === "navigate") {
    e.respondWith((async () => {
      try {
        const res = await fetch(req);
        if (res.ok && PUBLIC_PAGES.test(url.pathname) && !res.headers.get("cache-control")?.includes("private")) {
          const c = await caches.open(PAGES);
          c.put(req, res.clone());
        }
        return res;
      } catch {
        const cached = PUBLIC_PAGES.test(url.pathname) ? await caches.match(req) : null;
        return cached || (await caches.match("/offline.html"));
      }
    })());
  }
});

// ---- Push notifications ----
self.addEventListener("push", (e) => {
  let data = { title: "FreedomOnWheels", body: "", url: "/" };
  try { data = { ...data, ...e.data.json() }; } catch {}
  e.waitUntil(self.registration.showNotification(data.title, { body: data.body, icon: "/icons/icon-192.png", badge: "/icons/icon-192.png", data: { url: data.url } }));
});
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const url = e.notification.data?.url || "/";
  e.waitUntil((async () => {
    const all = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    for (const c of all) if ("focus" in c) { c.navigate(url); return c.focus(); }
    return self.clients.openWindow(url);
  })());
});
