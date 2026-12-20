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
      const raw = event.data.json();
      const nestedNotif = raw && typeof raw.notification === 'object' ? raw.notification : {};
      const nestedData = raw && typeof raw.data === 'object' ? raw.data : {};
      data = { ...data, ...nestedNotif, ...nestedData, ...raw };
    }
  } catch {
    if (event.data) {
      data.body = event.data.text();
    }
  }
  const isAlarm = data.type === 'alarm';
  const isCall = data.type === 'call';
  const baseOptions = {
    body: data.body || '',
    icon: '/techkey-monk-logo.png',
    badge: '/techkey-monk-logo.png',
    data: { url: data.url || '/dashboard', callId: data.callId },
    tag: data.tag || (isCall ? `linkwell-call-${data.callId || ''}` : isAlarm ? 'linkwell-alarm' : `linkwell-notif-${Date.now()}`),
    silent: false,
    requireInteraction: true,
    renotify: true,
    vibrate: isCall
      ? [1000, 300, 1000, 300, 1000, 300, 1000, 300, 1000, 300, 1000]
      : isAlarm
      ? [1000, 300, 1000, 300, 1000, 300, 1000, 300, 1000, 300, 1000]
      : [250, 120, 250],
  };
  const actions = isCall
    ? [
        { action: 'answer', title: 'Answer' },
        { action: 'decline', title: 'Decline' },
      ]
    : isAlarm
    ? [{ action: 'open', title: 'Open Alarm' }]
    : [{ action: 'open', title: 'Open' }];

  event.waitUntil(
    Promise.all([
      self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
        for (const client of clients) {
          client.postMessage({
            type: 'linkwell:push',
            payload: {
              title: data.title || 'LinkWell',
              body: data.body || '',
              url: data.url || '/dashboard',
              tag: baseOptions.tag,
              type: data.type,
              callId: data.callId,
            },
          });
        }
      }),
      self.registration
        .showNotification(data.title || 'LinkWell', { ...baseOptions, actions })
        .catch(() => self.registration.showNotification(data.title || 'LinkWell', baseOptions)),
    ])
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
