// Erst Netz, dann Cache. Räumt nur eigene Caches auf, damit die Routine-App im selben Origin unberührt bleibt.
const CACHE = "depotbuch-v3";
const ASSETS = ["./", "index.html", "styles.css", "engine.js", "broker.js", "papiere.js", "wertpapiere.js", "vendor/pdf.min.js", "vendor/pdf.worker.min.js", "demo.js", "charts.js", "app.js", "manifest.webmanifest", "icon.svg"];
self.addEventListener("install", e => { self.skipWaiting(); e.waitUntil(caches.open(CACHE).then(c => c.addAll(ASSETS))); });
self.addEventListener("activate", e => e.waitUntil(Promise.all([caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith("depotbuch-") && k !== CACHE).map(k => caches.delete(k)))), self.clients.claim()])));
self.addEventListener("fetch", e => {
  // Fremde Hosts (Kursdaten, API-Schlüssel in der URL) nie zwischenspeichern
  if (e.request.method !== "GET" || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(fetch(e.request).then(r => { if (r.ok) { const c = r.clone(); caches.open(CACHE).then(x => x.put(e.request, c)); } return r; }).catch(() => caches.match(e.request)));
});
