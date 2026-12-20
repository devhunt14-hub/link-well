import { App, cert, getApps, initializeApp, ServiceAccount } from 'firebase-admin/app';
import { getMessaging, Messaging } from 'firebase-admin/messaging';
import { execute, queryAll, queryOne } from '../db/client.js';
import { sendWebPushToUser } from './webPush.js';

let fcmApp: App | null = null;
let fcmMessaging: Messaging | null = null;
let initAttempted = false;
let tableReady = false;

function getFirebaseMessaging(): Messaging | null {
  if (fcmMessaging) return fcmMessaging;
  if (initAttempted) return null;
  initAttempted = true;

  try {
    if (getApps().length > 0) {
      fcmApp = getApps()[0];
      fcmMessaging = getMessaging(fcmApp);
      return fcmMessaging;
    }

    const rawJson = process.env.FIREBASE_SERVICE_ACCOUNT_JSON?.trim();
    if (rawJson) {
      const jsonStr = rawJson.startsWith('{')
        ? rawJson
        : Buffer.from(rawJson, 'base64').toString('utf8');
      const serviceAccount = JSON.parse(jsonStr) as ServiceAccount;
      fcmApp = initializeApp({
        credential: cert(serviceAccount),
        projectId: process.env.FIREBASE_PROJECT_ID || serviceAccount.projectId || 'link-well-f6006',
      });
      fcmMessaging = getMessaging(fcmApp);
      return fcmMessaging;
    }

    if (process.env.GOOGLE_APPLICATION_CREDENTIALS) {
      fcmApp = initializeApp({
        projectId: process.env.FIREBASE_PROJECT_ID || 'link-well-f6006',
      });
      fcmMessaging = getMessaging(fcmApp);
      return fcmMessaging;
    }
  } catch (err) {
    console.warn('FCM admin initialization skipped:', err instanceof Error ? err.message : err);
  }

  return null;
}

export async function ensurePushSubscriptionsTable(): Promise<void> {
  if (tableReady) return;
  await execute(`
    CREATE TABLE IF NOT EXISTS push_subscriptions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      endpoint TEXT NOT NULL,
      fcm_token TEXT,
      p256dh TEXT,
      auth TEXT,
      platform TEXT,
      user_agent TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    )
  `);
  try {
    await execute(`ALTER TABLE push_subscriptions ADD COLUMN fcm_token TEXT`);
  } catch {
    // Column already exists
  }
  tableReady = true;
}

export type FcmMessageType = 'call' | 'alarm' | 'chat' | 'other';

export function normalizeFcmType(rawType?: string): FcmMessageType {
  if (rawType === 'call' || rawType === 'alarm' || rawType === 'chat' || rawType === 'other') {
    return rawType;
  }
  return 'other';
}

export function getFcmTtlSeconds(type: FcmMessageType): number {
  return type === 'call' || type === 'alarm' ? 60 : 86400;
}

export function buildFcmMulticastMessage(
  tokens: string[],
  payload: {
    title: string;
    body: string;
    url?: string;
    tag?: string;
    data?: Record<string, string>;
  }
) {
  const rawType = payload.data?.type;
  const fcmType = normalizeFcmType(rawType);
  const ttlSeconds = getFcmTtlSeconds(fcmType);
  const url = payload.url || '/dashboard';

  const dataPayload: Record<string, string> = {
    ...(payload.data || {}),
    ...(rawType && rawType !== fcmType ? { subtype: rawType } : {}),
    type: fcmType,
    title: payload.title,
    body: payload.body,
    url,
    tag: payload.tag || `${fcmType}-${Date.now()}`,
  };

  return {
    tokens,
    data: dataPayload,
    android: {
      priority: 'high' as const,
      ttl: ttlSeconds * 1000,
    },
    webpush: {
      headers: {
        Urgency: 'high',
        TTL: String(ttlSeconds),
      },
      fcmOptions: {
        link: url,
      },
    },
  };
}

export async function sendFcmToUser(
  userId: string,
  payload: {
    title: string;
    body: string;
    url?: string;
    tag?: string;
    data?: Record<string, string>;
  }
): Promise<{ sent: number; skipped?: string }> {
  try {
    await ensurePushSubscriptionsTable();

    // Always attempt standard W3C Web Push (works out of the box even when app is closed)
    const webPushPromise = sendWebPushToUser(userId, payload).catch(() => ({ sent: 0 }));

    const profile = await queryOne<{ notification_push: number }>(
      `SELECT notification_push FROM user_profiles WHERE user_id = ?`,
      [userId]
    );
    if (profile && profile.notification_push === 0) {
      await webPushPromise;
      return { sent: 0, skipped: 'push_disabled_by_user' };
    }

    const rows = await queryAll<{ id: string; fcm_token: string }>(
      `SELECT id, fcm_token FROM push_subscriptions WHERE user_id = ? AND fcm_token IS NOT NULL AND fcm_token != ''`,
      [userId]
    );
    if (rows.length === 0) {
      const wp = await webPushPromise;
      return { sent: wp.sent, skipped: wp.sent > 0 ? undefined : 'no_fcm_tokens' };
    }

    const messaging = getFirebaseMessaging();
    if (!messaging) {
      const wp = await webPushPromise;
      return { sent: wp.sent, skipped: wp.sent > 0 ? undefined : 'fcm_service_account_not_configured' };
    }

    const tokens = Array.from(new Set(rows.map((r) => r.fcm_token)));
    const message = buildFcmMulticastMessage(tokens, payload);
    const response = await messaging.sendEachForMulticast(message);

    // Clean up invalid or expired FCM tokens
    const invalidTokens: string[] = [];
    response.responses.forEach((res, idx) => {
      if (!res.success && res.error) {
        const code = res.error.code;
        if (
          code === 'messaging/registration-token-not-registered' ||
          code === 'messaging/invalid-registration-token'
        ) {
          invalidTokens.push(tokens[idx]);
        }
      }
    });

    for (const badToken of invalidTokens) {
      await execute(`DELETE FROM push_subscriptions WHERE user_id = ? AND fcm_token = ?`, [userId, badToken]);
    }

    const wp = await webPushPromise;
    return { sent: response.successCount + wp.sent };
  } catch (err) {
    console.warn('FCM send error:', err instanceof Error ? err.message : err);
    return { sent: 0, skipped: 'send_error' };
  }
}
