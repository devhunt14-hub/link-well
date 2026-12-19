import { getApp, getApps, initializeApp } from 'firebase/app';
import { getMessaging, getToken, isSupported, MessagePayload, Messaging, onMessage } from 'firebase/messaging';

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || 'AIzaSyC0qY0rHwMZBzfOER8GYKRSPeFf4QM7B4k',
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || 'link-well-f6006.firebaseapp.com',
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || 'link-well-f6006',
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || 'link-well-f6006.firebasestorage.app',
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || '122029236572',
  appId: import.meta.env.VITE_FIREBASE_APP_ID || '1:122029236572:web:1937b5ece1d0b97b76a199',
  measurementId: import.meta.env.VITE_FIREBASE_MEASUREMENT_ID || 'G-KDJ9RF9SW4',
};

const VAPID_KEY =
  import.meta.env.VITE_FIREBASE_VAPID_KEY ||
  'BD0kUIxdlZmDnNeSrfwx5SFX4443612UJgjhLBDScGrj5H7-rGkXd0kBwf5j_YJq0IU10MjV3CGcHrqX6MzUW2c';

let messagingPromise: Promise<Messaging | null> | null = null;

async function getFirebaseMessaging(): Promise<Messaging | null> {
  if (typeof window === 'undefined') return null;
  if (!messagingPromise) {
    messagingPromise = (async () => {
      try {
        const supported = await isSupported();
        if (!supported) return null;
        const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
        return getMessaging(app);
      } catch {
        return null;
      }
    })();
  }
  return messagingPromise;
}

export async function getFcmToken(): Promise<string | null> {
  if (typeof window === 'undefined' || !('Notification' in window)) return null;
  if (Notification.permission !== 'granted') return null;

  const messaging = await getFirebaseMessaging();
  if (!messaging) return null;

  try {
    let serviceWorkerRegistration: ServiceWorkerRegistration | undefined;
    if ('serviceWorker' in navigator) {
      serviceWorkerRegistration = await navigator.serviceWorker.register('/firebase-messaging-sw.js', {
        scope: '/firebase-cloud-messaging-push-scope',
      });
    }
    const token = await getToken(messaging, {
      vapidKey: VAPID_KEY,
      serviceWorkerRegistration,
    });
    return token || null;
  } catch {
    return null;
  }
}

export async function subscribeForegroundMessages(
  handler: (payload: MessagePayload) => void
): Promise<() => void> {
  const messaging = await getFirebaseMessaging();
  if (!messaging) return () => {};
  return onMessage(messaging, handler);
}
