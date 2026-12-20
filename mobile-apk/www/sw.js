self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  event.respondWith(fetch(event.request));
});

self.addEventListener('push', (event) => {
  let data = { title: 'LinkWell', body: 'You have a new notification.', url: '/dashboard' };
  try {
    if (event.data) {
      data = { ...data, ...event.data.json() };
    }
  } catch {
    if (event.data) {
      data.body = event.data.text();
    }
  }
  const isAlarm = data.type === 'alarm';
  const isCall = data.type === 'call';
  event.waitUntil(
    self.registration.showNotification(data.title || 'LinkWell', {
      body: data.body || '',
      icon: '/icon.svg',
      badge: '/icon.svg',
      data: { url: data.url || '/dashboard', callId: data.callId },
      tag: data.tag || (isCall ? `linkwell-call-${data.callId || ''}` : isAlarm ? 'linkwell-alarm' : undefined),
      silent: false,
      requireInteraction: true,
      renotify: true,
      vibrate: isCall
        ? [600, 300, 600, 300, 600, 300, 600]
        : isAlarm
        ? [600, 250, 600, 250, 600, 250, 800]
        : [250, 120, 250],
      ...(isCall
        ? {
            actions: [
              { action: 'answer', title: 'Answer' },
              { action: 'decline', title: 'Decline' },
            ],
          }
        : isAlarm
        ? { actions: [{ action: 'open', title: 'Open Alarm' }] }
        : {}),
    })
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  if (event.action === 'decline' && event.notification.data?.callId) {
    event.waitUntil(
      fetch(`/api/network/calls/${event.notification.data.callId}/end`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason: 'rejected', durationSeconds: 0 }),
        credentials: 'include',
      }).catch(() => {})
    );
    return;
  }
  const targetUrl = (event.notification.data && event.notification.data.url) || '/dashboard';
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if ('focus' in client) {
          client.focus();
          if ('navigate' in client) return client.navigate(targetUrl);
          return client;
        }
      }
      if (self.clients.openWindow) return self.clients.openWindow(targetUrl);
      return null;
    })
  );
});
