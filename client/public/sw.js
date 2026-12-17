const CACHE_NAME = 'linkwell-v1';
const STATIC_ASSETS = ['/', '/manifest.webmanifest', '/icon.svg'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(STATIC_ASSETS)).catch(() => {})
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET' || event.request.url.includes('/api/')) return;
  event.respondWith(
    fetch(event.request).catch(() => caches.match(event.request))
  );
});

self.addEventListener('push', (event) => {
  const data = event.data ? event.data.json() : { title: 'LinkWell Reminder', body: 'You have an upcoming meeting.' };
  event.waitUntil(
    self.registration.showNotification(data.title || 'LinkWell', {
      body: data.body || '',
      icon: '/icon.svg',
      badge: '/icon.svg',
      requireInteraction: true,
    })
  );
});
