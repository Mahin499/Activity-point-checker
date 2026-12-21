const name = "pointup-public-1";
self.addEventListener("install", (e) =>
  e.waitUntil(
    caches
      .open(name)
      .then((c) => c.addAll(["/offline.html", "/mark.svg", "/hero.webp"])),
  ),
);
self.addEventListener("fetch", (event) => {
  const req = event.request,
    u = new URL(req.url);
  if (req.method !== "GET" || u.origin !== location.origin) return;
  if (req.mode === "navigate")
    event.respondWith(fetch(req).catch(() => caches.match("/offline.html")));
  else if (["/mark.svg", "/hero.webp"].includes(u.pathname))
    event.respondWith(caches.match(req).then((r) => r || fetch(req)));
});
