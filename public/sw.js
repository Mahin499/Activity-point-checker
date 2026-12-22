const name = "pointup-public-2";
self.addEventListener("install", (e) =>
  e.waitUntil(
    caches
      .open(name)
      .then((c) => c.addAll(["/offline.html", "/mark.svg", "/hero.webp"])),
  ),
);
self.addEventListener("activate", (e) =>
  e.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys.filter((k) => k !== name).map((k) => caches.delete(k)),
        ),
      ),
  ),
);
self.addEventListener("message", (event) => {
  if (event.data?.type === "CLEAR_AUTH_CACHES") {
    event.waitUntil(
      caches
        .keys()
        .then((keys) =>
          Promise.all(
            keys.filter((k) => k !== name).map((k) => caches.delete(k)),
          ),
        ),
    );
  }
});
self.addEventListener("fetch", (event) => {
  const req = event.request,
    u = new URL(req.url);
  if (req.method !== "GET" || u.origin !== location.origin) return;
  if (u.pathname.startsWith("/api/")) return;
  if (req.mode === "navigate") {
    event.respondWith(
      fetch(req, { cache: "no-store" }).catch(() =>
        caches.match("/offline.html"),
      ),
    );
  } else if (["/mark.svg", "/hero.webp"].includes(u.pathname)) {
    event.respondWith(caches.match(req).then((r) => r || fetch(req)));
  }
});
