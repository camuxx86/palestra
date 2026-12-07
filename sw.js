// Service worker: app disponibile offline. Cambiare VERSION a ogni rilascio.
const VERSION = 'palestra-v7';
const SHELL = ['./', './index.html', './css/style.css', './js/logic.js', './js/exercises.js', './js/bodymap.js', './js/drawings.js', './js/app.js', './manifest.webmanifest', './icons/icon-180.png', './icons/icon-192.png', './icons/icon-512.png'];
const IMG_CACHE = 'palestra-foto';

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(SHELL.map(u => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== VERSION && k !== IMG_CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  // Foto degli esercizi: dalla cache, altrimenti da GitHub e poi in cache.
  if (url.hostname === 'raw.githubusercontent.com') {
    e.respondWith(caches.open(IMG_CACHE).then(c => c.match(e.request).then(hit => hit || fetch(e.request).then(r => { if (r.ok) c.put(e.request, r.clone()); return r; }))));
    return;
  }
  // File dell'app: prima la rete (così gli aggiornamenti arrivano subito), offline la cache.
  if (url.origin === location.origin) {
    // cache:'no-cache' = sempre verifica col server (GitHub Pages farebbe tenere i file 10 minuti).
    e.respondWith(fetch(e.request, { cache: 'no-cache' }).then(r => {
      if (r.ok) { const copy = r.clone(); caches.open(VERSION).then(c => c.put(e.request, copy)); }
      return r;
    }).catch(() => caches.match(e.request, { ignoreSearch: true })));
  }
});
