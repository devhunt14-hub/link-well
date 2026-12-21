import type webpushType from 'web-push';
import { execute, queryAll, queryOne } from '../db/client.js';

let cachedWebPush: typeof webpushType | null = null;
async function getWebPush(): Promise<typeof webpushType> {
  if (!cachedWebPush) {
    const mod = (await import('web-push')) as any;
    cachedWebPush = (mod.default ?? mod) as typeof webpushType;
  }
  return cachedWebPush;
}

let cachedVapid: { publicKey: string; privateKey: string } | null = null;
let vapidInitPromise: Promise<{ publicKey: string; privateKey: string }> | null = null;

export async function getVapidKeys(): Promise<{ publicKey: string; privateKey: string }> {
  if (cachedVapid) return cachedVapid;

  const envPub = process.env.VAPID_PUBLIC_KEY?.trim();
  const envPriv = process.env.VAPID_PRIVATE_KEY?.trim();
  if (envPub && envPriv) {
    cachedVapid = { publicKey: envPub, privateKey: envPriv };
    return cachedVapid;
  }

  if (!vapidInitPromise) {
    vapidInitPromise = (async () => {
      await execute(`
        CREATE TABLE IF NOT EXISTS push_vapid_keys (
          id TEXT PRIMARY KEY,
          public_key TEXT NOT NULL,
          private_key TEXT NOT NULL,
          created_at TEXT NOT NULL DEFAULT (datetime('now'))
        )
      `);

      const existing = await queryOne<{ public_key: string; private_key: string }>(
        `SELECT public_key, private_key FROM push_vapid_keys WHERE id = 'default'`
      );
      if (existing?.public_key && existing?.private_key) {
        cachedVapid = { publicKey: existing.public_key, privateKey: existing.private_key };
        return cachedVapid;
      }

      const webpush = await getWebPush();
      const generated = webpush.generateVAPIDKeys();
      await execute(
        `INSERT OR IGNORE INTO push_vapid_keys (id, public_key, private_key) VALUES ('default', ?, ?)`,
        [generated.publicKey, generated.privateKey]
      );
      const row = await queryOne<{ public_key: string; private_key: string }>(
        `SELECT public_key, private_key FROM push_vapid_keys WHERE id = 'default'`
      );
      cachedVapid = {
        publicKey: row?.public_key || generated.publicKey,
        privateKey: row?.private_key || generated.privateKey,
      };
      return cachedVapid;
    })();
  }

  return vapidInitPromise;
}

export async function sendWebPushToUser(
  userId: string,
  payload: {
    title: string;
    body: string;
    url?: string;
    tag?: string;
    data?: Record<string, string>;
  }
): Promise<{ sent: number }> {
  try {
    const profile = await queryOne<{ notification_push: number }>(
      `SELECT notification_push FROM user_profiles WHERE user_id = ?`,
      [userId]
    );
    if (profile && profile.notification_push === 0) {
      return { sent: 0 };
    }

    const subs = await queryAll<{
      id: string;
      endpoint: string;
      p256dh: string;
      auth: string;
    }>(
      `SELECT id, endpoint, p256dh, auth
       FROM push_subscriptions
       WHERE user_id = ? AND p256dh IS NOT NULL AND auth IS NOT NULL AND endpoint LIKE 'https://%'`,
      [userId]
    );
    if (subs.length === 0) {
      return { sent: 0 };
    }

    const webpush = await getWebPush();
    const { publicKey, privateKey } = await getVapidKeys();
    const contactEmail = process.env.VAPID_SUBJECT || 'mailto:support@leadnote.app';
    webpush.setVapidDetails(contactEmail, publicKey, privateKey);

    const bodyJson = JSON.stringify({
      title: payload.title,
      body: payload.body,
      url: payload.url || '/dashboard',
      tag: payload.tag,
      type: payload.data?.type,
      ...payload.data,
    });

    let sent = 0;
    await Promise.all(
      subs.map(async (sub) => {
        try {
          await webpush.sendNotification(
            {
              endpoint: sub.endpoint,
              keys: { p256dh: sub.p256dh, auth: sub.auth },
            },
            bodyJson,
            {
              TTL: payload.data?.type === 'call' || payload.data?.type === 'alarm' ? 60 : 86400,
              urgency: 'high',
            }
          );
          sent++;
        } catch (err: any) {
          const status = err?.statusCode;
          if (status === 404 || status === 410) {
            await execute(`DELETE FROM push_subscriptions WHERE id = ?`, [sub.id]).catch(() => {});
          }
        }
      })
    );

    return { sent };
  } catch (err) {
    console.warn('WebPush send error:', err instanceof Error ? err.message : err);
    return { sent: 0 };
  }
}
