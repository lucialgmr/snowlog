/*
 * Minimal service worker so the site can be installed as an app (PWA).
 * Network first; falls back to the cached copy when offline.
 *
 * Every request to our own files asks the server whether the file changed
 * (cache: "no-cache"), so a new version shows up on the next load instead of
 * the browser reusing an old app.js from its HTTP cache.
 * When a new version takes over, open tabs reload once (see "activate").
 * Bump VERSION when you change files.
 */
const VERSION = "snowlog-v7";
const SHELL = ["./", "index.html", "css/styles.css", "js/app.js", "assets/icon.svg"];

self.addEventListener("install", e => {
  e.waitUntil(caches.open(VERSION)
    .then(c => c.addAll(SHELL.map(u => new Request(u, { cache: "reload" }))))
    .then(() => self.skipWaiting()));
});

self.addEventListener("activate", e => {
  const done = (async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(k => k !== VERSION).map(k => caches.delete(k)));
    await self.clients.claim();
    return keys.some(k => k !== VERSION);   // true when this replaced an older version
  })();
  e.waitUntil(done.then(() => {}));
  // Pages opened with the old version still run old code: reload them once.
  // Never inside waitUntil: the reload would wait for this activation to
  // finish, and the activation for the reload.
  done.then(isUpdate => {
    if (!isUpdate) return;
    setTimeout(async () => {
      const tabs = await self.clients.matchAll({ type: "window" });
      for (const t of tabs) t.navigate(t.url).catch(() => {});
    }, 0);
  });
});

self.addEventListener("fetch", e => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== "GET" || url.origin !== location.origin) return; // never cache Supabase or map tiles
  // Navigations can't be re-created with options, so fetch them by URL
  const fresh = req.mode === "navigate" ? fetch(req.url, { cache: "no-cache", credentials: "same-origin" }) : fetch(req, { cache: "no-cache" });
  e.respondWith(
    fresh.then(res => {
      if (res.ok) { const copy = res.clone(); caches.open(VERSION).then(c => c.put(req, copy)); }
      return res;
    }).catch(() => caches.match(req).then(r => r || caches.match("index.html")))
  );
});
