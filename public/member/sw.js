self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

// Minimal fetch handler scoped to /member for standalone Member Portal PWA installability
self.addEventListener('fetch', () => {});
