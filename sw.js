/* Numbat household service worker: lets the app install and open fast. Pages and code come from the network first,
   so updates show at once; the cache is only a fallback when offline. Data never goes through here or into the cache. */
const CACHE = "numbat-household-v106";
const SHELL = ["./", "index.html", "tokens.css", "app.js", "calc.js", "longterm.js", "super.js", "host.js", "vendor/supabase.js", "manifest.webmanifest", "icons/icon.svg", "icons/icon-192.png", "icons/icon-512.png"];
self.addEventListener("install", e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener("activate", e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith("numbat-household-") && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener("fetch", e => {
  const u = new URL(e.request.url);
  if (e.request.method !== "GET" || u.origin !== location.origin || !u.pathname.startsWith(new URL("./", self.registration.scope).pathname)) return;
  // no-cache: always check for a newer copy, so a release shows on the next reload (from the business tool, 22-Dec-2026)
  e.respondWith(fetch(e.request, {cache: "no-cache"}).then(r => { if (r.ok){ const c = r.clone(); caches.open(CACHE).then(x => x.put(e.request, c)); } return r; })
    .catch(() => caches.match(e.request, {ignoreSearch: true}).then(r => r || caches.match("index.html"))));
});
