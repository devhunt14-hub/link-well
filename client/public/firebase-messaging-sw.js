/* eslint-disable no-undef */
importScripts('https://www.gstatic.com/firebasejs/13.5.1/firebase-app-compat.js');
importScripts('https://www.gstatic.com/firebasejs/13.5.1/firebase-messaging-compat.js');

firebase.initializeApp({
  apiKey: 'AIzaSyC0qY0rHwMZBzfOER8GYKRSPeFf4QM7B4k',
  authDomain: 'link-well-f6006.firebaseapp.com',
  projectId: 'link-well-f6006',
  storageBucket: 'link-well-f6006.firebasestorage.app',
  messagingSenderId: '122029236572',
  appId: '1:122029236572:web:1937b5ece1d0b97b76a199',
  measurementId: 'G-KDJ9RF9SW4',
});

const messaging = firebase.messaging();

messaging.onBackgroundMessage((payload) => {
  const notification = payload.notification || {};
  const data = payload.data || {};
  const title = notification.title || data.title || 'LinkWell';
  const body = notification.body || data.body || 'You have a new notification.';
  const url = data.url || '/dashboard';
  const isAlarm = data.type === 'alarm';
  const isCall = data.type === 'call';
  const tag = data.tag || data.notificationId || (isCall ? `linkwell-call-${data.callId || ''}` : isAlarm ? 'linkwell-alarm' : undefined);

  const baseOptions = {
    body,
    icon: '/techkey-monk-logo.png',
    badge: '/techkey-monk-logo.png',
    data: { url, callId: data.callId },
    tag: tag || `linkwell-notif-${Date.now()}`,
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

  return Promise.all([
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
      for (const client of clients) {
        client.postMessage({
          type: 'linkwell:push',
          payload: {
            title,
            body,
            url,
            tag: baseOptions.tag,
            type: data.type,
            callId: data.callId,
          },
        });
      }
    }),
    self.registration
      .showNotification(title, { ...baseOptions, actions })
      .catch(() => self.registration.showNotification(title, baseOptions)),
  ]);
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
