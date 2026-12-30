// Erst Netz, dann Cache. Räumt nur eigene Caches auf, weil andere Apps unter derselben Adresse liegen können.
const CACHE = "routine-pwa-v5.0";
const ASSETS = ["./", "index.html", "styles.css?v=5.0", "app.js?v=5.0", "manifest.webmanifest", "icon.svg", "icon-180.png", "icon-192.png", "icon-512.png"];
self.addEventListener("install", event => { self.skipWaiting(); event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(ASSETS))); });
self.addEventListener("activate", event => { event.waitUntil(Promise.all([caches.keys().then(keys => Promise.all(keys.filter(key => key.startsWith("routine-pwa-") && key !== CACHE).map(key => caches.delete(key)))), self.clients.claim()])); });
self.addEventListener("fetch", event => {
  if(event.request.method !== "GET" || new URL(event.request.url).origin !== location.origin) return;
  event.respondWith(fetch(event.request).then(response => { if(response.ok){ const copy=response.clone(); caches.open(CACHE).then(cache=>cache.put(event.request,copy)); } return response; }).catch(()=>caches.match(event.request)));
});
