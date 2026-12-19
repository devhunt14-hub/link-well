import { api } from './api';
import { getFcmToken } from './firebaseMessaging';
import { showHeadsUpNotification } from '../components/HeadsUpNotification';

export function getDevicePushInfo() {
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  const isIOS = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const isAndroid = /Android/i.test(ua);
  const isMac = /Macintosh|Mac OS X/i.test(ua) && !isIOS;
  const isWindows = /Windows/i.test(ua);
  const isStandalone =
    typeof window !== 'undefined' &&
    (window.matchMedia('(display-mode: standalone)').matches || (window.navigator as any).standalone === true);

  const platform = isIOS ? 'iPhone / iPad' : isAndroid ? 'Android' : isMac ? 'Mac' : isWindows ? 'Windows' : 'Web';
  const supported = typeof window !== 'undefined' && 'Notification' in window;
  const permission = supported ? Notification.permission : 'unsupported';

  return {
    platform,
    isIOS,
    isAndroid,
    isMac,
    isWindows,
    isStandalone,
    supported,
    permission,
  };
}

function urlBase64ToUint8Array(base64String: string) {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export async function showOsNotification(
  title: string,
  body: string,
  url = '/dashboard',
  extra?: { requireInteraction?: boolean; vibrate?: number[]; tag?: string; renotify?: boolean; skipInApp?: boolean; type?: string }
) {
  if (!extra?.skipInApp && typeof window !== 'undefined') {
    showHeadsUpNotification({
      title,
      body,
      url,
      tag: extra?.tag,
      type: extra?.type,
    });
  }

  if (typeof window === 'undefined' || !('Notification' in window)) return;
  if (Notification.permission !== 'granted') return;

  try {
    if ('serviceWorker' in navigator) {
      const reg = await Promise.race([
        navigator.serviceWorker.ready,
        new Promise<null>((resolve) => window.setTimeout(() => resolve(null), 1000)),
      ]);
      if (reg && typeof reg.showNotification === 'function') {
        await reg.showNotification(title, {
          body,
          icon: '/techkey-monk-logo.png',
          badge: '/techkey-monk-logo.png',
          data: { url },
          requireInteraction: extra?.requireInteraction ?? true,
          renotify: extra?.renotify ?? true,
          silent: false,
          tag: extra?.tag,
          ...(extra?.vibrate ? { vibrate: extra.vibrate } : {}),
        } as NotificationOptions);
        return;
      }
    }
  } catch {
    // Fallback to window.Notification
  }

  try {
    const n = new Notification(title, {
      body,
      icon: '/techkey-monk-logo.png',
      tag: extra?.tag,
    });
    n.onclick = () => {
      window.focus();
      if (url) window.location.href = url;
      n.close();
    };
  } catch {
    // Ignore on browsers that require ServiceWorkerRegistration.showNotification
  }
}

export async function enableDevicePushNotifications(): Promise<{ ok: boolean; message: string }> {
  const info = getDevicePushInfo();

  if (info.isIOS && !info.isStandalone) {
    return {
      ok: false,
      message: 'On iPhone/iPad: tap Share → "Add to Home Screen", then open LinkWell from your Home Screen to enable push notifications.',
    };
  }

  if (!info.supported) {
    return {
      ok: false,
      message: 'Notifications are not supported in this browser.',
    };
  }

  const permission = await Notification.requestPermission();
  if (permission !== 'granted') {
    return {
      ok: false,
      message: 'Notification permission was denied. Please allow notifications in your browser/device settings.',
    };
  }

  let subscriptionJson: { endpoint?: string; keys?: { p256dh?: string; auth?: string } } = {};
  let fcmToken: string | null = null;

  try {
    fcmToken = await getFcmToken();
  } catch {
    fcmToken = null;
  }

  try {
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.register('/sw.js');
      await reg.update().catch(() => {});
      await navigator.serviceWorker.ready;

      const vapid = await api<{ publicKey: string | null }>('/settings/push-vapid').catch(() => ({ publicKey: null }));
      if (vapid.publicKey && 'pushManager' in reg) {
        const expectedKey = urlBase64ToUint8Array(vapid.publicKey);
        let sub = await reg.pushManager.getSubscription();
        if (sub && sub.options?.applicationServerKey) {
          const currentBytes = new Uint8Array(sub.options.applicationServerKey);
          const matches =
            currentBytes.length === expectedKey.length &&
            currentBytes.every((b, idx) => b === expectedKey[idx]);
          if (!matches) {
            await sub.unsubscribe().catch(() => {});
            sub = null;
          }
        }
        if (!sub) {
          sub = await reg.pushManager.subscribe({
            userVisibleOnly: true,
            applicationServerKey: expectedKey,
          });
        }
        subscriptionJson = sub.toJSON() as any;
      }
    }
  } catch {
    // Continue with browser/SW notification registration
  }

  await api('/settings/push-subscribe', {
    method: 'POST',
    body: JSON.stringify({
      fcmToken: fcmToken || undefined,
      endpoint: subscriptionJson.endpoint,
      keys: subscriptionJson.keys,
      platform: info.platform,
      userAgent: navigator.userAgent,
    }),
  });

  await showOsNotification('LinkWell Push Enabled', `Notifications are now active on your ${info.platform} device.`, '/settings');

  return {
    ok: true,
    message: `Push notifications enabled on ${info.platform}!`,
  };
}

export async function syncFcmTokenIfGranted(): Promise<void> {
  const info = getDevicePushInfo();
  if (!info.supported || info.permission !== 'granted') return;
  if (info.isIOS && !info.isStandalone) return;

  let subscriptionJson: { endpoint?: string; keys?: { p256dh?: string; auth?: string } } = {};
  try {
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.register('/sw.js');
      await reg.update().catch(() => {});
      await navigator.serviceWorker.ready;
      const vapid = await api<{ publicKey: string | null }>('/settings/push-vapid').catch(() => ({ publicKey: null }));
      if (vapid.publicKey && 'pushManager' in reg) {
        const expectedKey = urlBase64ToUint8Array(vapid.publicKey);
        let sub = await reg.pushManager.getSubscription();
        if (sub && sub.options?.applicationServerKey) {
          const currentBytes = new Uint8Array(sub.options.applicationServerKey);
          const matches =
            currentBytes.length === expectedKey.length &&
            currentBytes.every((b, idx) => b === expectedKey[idx]);
          if (!matches) {
            await sub.unsubscribe().catch(() => {});
            sub = null;
          }
        }
        if (!sub) {
          sub = await reg.pushManager.subscribe({
            userVisibleOnly: true,
            applicationServerKey: expectedKey,
          });
        }
        subscriptionJson = sub.toJSON() as any;
      }
    }
  } catch {
    // ignore pushManager errors
  }

  const fcmToken = await getFcmToken().catch(() => null);
  if (!fcmToken && !subscriptionJson.endpoint) return;

  await api('/settings/push-subscribe', {
    method: 'POST',
    body: JSON.stringify({
      fcmToken: fcmToken || undefined,
      endpoint: subscriptionJson.endpoint,
      keys: subscriptionJson.keys,
      platform: info.platform,
      userAgent: navigator.userAgent,
    }),
  }).catch(() => {});
}

export async function fileToCompressedDataUrl(file: File, maxSize = 420): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        let { width, height } = img;
        if (width > maxSize || height > maxSize) {
          if (width > height) {
            height = Math.round((height * maxSize) / width);
            width = maxSize;
          } else {
            width = Math.round((width * maxSize) / height);
            height = maxSize;
          }
        }
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(String(reader.result));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', 0.82));
      };
      img.onerror = () => resolve(String(reader.result));
      img.src = String(reader.result);
    };
    reader.onerror = () => reject(new Error('Could not read image file'));
    reader.readAsDataURL(file);
  });
}
