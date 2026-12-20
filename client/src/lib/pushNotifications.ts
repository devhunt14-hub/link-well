import { api } from './api';
import { getFcmToken } from './firebaseMessaging';
import { showHeadsUpNotification } from '../components/HeadsUpNotification';

export function isCapacitorNative(): boolean {
  if (typeof window === 'undefined') return false;
  const cap = (window as any).Capacitor;
  return Boolean(cap && typeof cap.isNativePlatform === 'function' && cap.isNativePlatform());
}

function getCapacitorPlugin<T = any>(name: string): T | null {
  if (typeof window === 'undefined') return null;
  return ((window as any).Capacitor?.Plugins?.[name] as T) || null;
}

export interface NativeAndroidSettingsStatus {
  available: boolean;
  canUseFullScreenIntent: boolean;
  isIgnoringBatteryOptimizations: boolean;
  sdkInt: number;
}

export async function getNativeAndroidSettingsStatus(): Promise<NativeAndroidSettingsStatus> {
  const plugin = getCapacitorPlugin('LinkWellNative');
  if (!plugin || typeof plugin.getDeviceSettingsStatus !== 'function') {
    return {
      available: false,
      canUseFullScreenIntent: true,
      isIgnoringBatteryOptimizations: true,
      sdkInt: 0,
    };
  }
  try {
    const res = await plugin.getDeviceSettingsStatus();
    return {
      available: true,
      canUseFullScreenIntent: Boolean(res?.canUseFullScreenIntent ?? true),
      isIgnoringBatteryOptimizations: Boolean(res?.isIgnoringBatteryOptimizations ?? false),
      sdkInt: Number(res?.sdkInt || 0),
    };
  } catch {
    return {
      available: false,
      canUseFullScreenIntent: true,
      isIgnoringBatteryOptimizations: true,
      sdkInt: 0,
    };
  }
}

export async function openNativeFullScreenIntentSettings(): Promise<void> {
  const plugin = getCapacitorPlugin('LinkWellNative');
  if (plugin && typeof plugin.openFullScreenIntentSettings === 'function') {
    await plugin.openFullScreenIntentSettings().catch(() => {});
  }
}

export async function requestNativeBatteryOptimizationExemption(): Promise<void> {
  const plugin = getCapacitorPlugin('LinkWellNative');
  if (plugin && typeof plugin.requestIgnoreBatteryOptimizations === 'function') {
    await plugin.requestIgnoreBatteryOptimizations().catch(() => {});
  }
}

const DEVICE_FCM_KEY = 'linkwell_device_fcm_token';
const DEVICE_ENDPOINT_KEY = 'linkwell_device_push_endpoint';

function rememberDevicePushTokens(fcmToken?: string | null, endpoint?: string | null) {
  try {
    if (fcmToken) localStorage.setItem(DEVICE_FCM_KEY, fcmToken);
    if (endpoint) localStorage.setItem(DEVICE_ENDPOINT_KEY, endpoint);
  } catch {
    // ignore
  }
}

export async function unregisterDevicePushOnLogout(): Promise<void> {
  let fcmToken: string | null = null;
  let endpoint: string | null = null;
  try {
    fcmToken = localStorage.getItem(DEVICE_FCM_KEY);
    endpoint = localStorage.getItem(DEVICE_ENDPOINT_KEY);
  } catch {
    // ignore
  }

  try {
    await api('/settings/push-unsubscribe', {
      method: 'POST',
      body: JSON.stringify({ fcmToken: fcmToken || undefined, endpoint: endpoint || undefined }),
    }).catch(() => {});
  } catch {
    // ignore
  }

  try {
    await api('/auth/logout', {
      method: 'POST',
      body: JSON.stringify({ fcmToken: fcmToken || undefined, endpoint: endpoint || undefined }),
    }).catch(() => {});
  } catch {
    // ignore
  }

  try {
    if (isCapacitorNative()) {
      const pushPlugin = getCapacitorPlugin('PushNotifications');
      if (pushPlugin && typeof pushPlugin.unregister === 'function') {
        await pushPlugin.unregister().catch(() => {});
      }
    }
  } catch {
    // ignore
  }

  try {
    localStorage.removeItem(DEVICE_FCM_KEY);
    localStorage.removeItem(DEVICE_ENDPOINT_KEY);
  } catch {
    // ignore
  }
}

let nativePushListenersRegistered = false;

async function registerCapacitorNativePush(requestIfPrompt: boolean): Promise<{ ok: boolean; message: string; token?: string }> {
  const pushPlugin = getCapacitorPlugin('PushNotifications');
  if (!pushPlugin) {
    return { ok: false, message: 'Native PushNotifications plugin is not available.' };
  }

  let permResult = await pushPlugin.checkPermissions().catch(() => ({ receive: 'prompt' }));
  if (permResult?.receive !== 'granted') {
    if (!requestIfPrompt) {
      return { ok: false, message: 'Native notification permission not yet granted.' };
    }
    permResult = await pushPlugin.requestPermissions().catch(() => ({ receive: 'denied' }));
  }

  if (permResult?.receive !== 'granted') {
    return {
      ok: false,
      message: 'Notification permission was denied. Please enable Notifications for LinkWell in Android Settings.',
    };
  }

  return new Promise((resolve) => {
    let settled = false;
    const finish = (res: { ok: boolean; message: string; token?: string }) => {
      if (settled) return;
      settled = true;
      resolve(res);
    };

    const timer = window.setTimeout(() => {
      finish({ ok: true, message: 'Native Android push notifications enabled!' });
    }, 4500);

    if (!nativePushListenersRegistered) {
      nativePushListenersRegistered = true;

      pushPlugin.addListener('registration', async (token: { value?: string }) => {
        const fcmToken = token?.value;
        if (!fcmToken) return;
        rememberDevicePushTokens(fcmToken, null);
        try {
          await api('/settings/push-subscribe', {
            method: 'POST',
            body: JSON.stringify({
              fcmToken,
              platform: 'Android APK',
              userAgent: navigator.userAgent,
            }),
          });
        } catch {
          // ignore transient network failure; next sync will retry
        }
        window.clearTimeout(timer);
        finish({
          ok: true,
          token: fcmToken,
          message: 'Native Android FCM push notifications enabled!',
        });
      });

      pushPlugin.addListener('registrationError', (err: any) => {
        window.clearTimeout(timer);
        finish({
          ok: false,
          message: err?.error || 'Could not register native FCM token.',
        });
      });

      pushPlugin.addListener('pushNotificationActionPerformed', (action: any) => {
        const url = action?.notification?.data?.url;
        if (url && typeof window !== 'undefined') {
          window.location.href = url;
        }
      });
    }

    Promise.resolve(pushPlugin.register()).catch((err: any) => {
      window.clearTimeout(timer);
      finish({
        ok: false,
        message: err?.message || 'Native push registration failed.',
      });
    });
  });
}

export function getDevicePushInfo() {
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  const isNative = isCapacitorNative();
  const isIOS = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const isAndroid = /Android/i.test(ua);
  const isMac = /Macintosh|Mac OS X/i.test(ua) && !isIOS;
  const isWindows = /Windows/i.test(ua);
  const isStandalone =
    isNative ||
    (typeof window !== 'undefined' &&
      (window.matchMedia('(display-mode: standalone)').matches || (window.navigator as any).standalone === true));

  const platform = isNative
    ? 'Android APK'
    : isIOS
      ? 'iPhone / iPad'
      : isAndroid
        ? 'Android'
        : isMac
          ? 'Mac'
          : isWindows
            ? 'Windows'
            : 'Web';
  const supported = isNative || (typeof window !== 'undefined' && 'Notification' in window);
  const permission = isNative
    ? 'granted'
    : supported
      ? Notification.permission
      : 'unsupported';

  return {
    platform,
    isNative,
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

  if (info.isNative) {
    return registerCapacitorNativePush(true);
  }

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

  rememberDevicePushTokens(fcmToken, subscriptionJson.endpoint);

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
  if (info.isNative) {
    await registerCapacitorNativePush(false).catch(() => {});
    return;
  }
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

  rememberDevicePushTokens(fcmToken, subscriptionJson.endpoint);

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
