self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

// Minimal fetch handler scoped to /admin for standalone Admin PWA installability
self.addEventListener('fetch', () => {});
