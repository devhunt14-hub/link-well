import { Router, Request, Response } from 'express';
import { v4 as uuidv4 } from 'uuid';
import multer from 'multer';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { execute, queryAll, queryOne } from '../db/client.js';
import { invalidateAuthUserCache, requireAuth } from '../middleware/auth.js';
import { hashPassword } from '../utils/crypto.js';
import { emitToUser } from '../services/realtime.js';
import { ensurePushSubscriptionsTable, sendFcmToUser } from '../services/fcm.js';
import { getVapidKeys } from '../services/webPush.js';

const router = Router();

const avatarDir = process.env.VERCEL
  ? '/tmp/uploads/avatars'
  : path.resolve(import.meta.url ? path.dirname(fileURLToPath(import.meta.url)) : process.cwd(), '../../uploads/avatars');

const avatarUpload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => {
      try {
        if (!fs.existsSync(avatarDir)) fs.mkdirSync(avatarDir, { recursive: true });
      } catch {}
      cb(null, avatarDir);
    },
    filename: (_req, file, cb) => {
      const ext = path.extname(file.originalname || '') || '.jpg';
      cb(null, `${uuidv4()}${ext}`);
    },
  }),
  limits: { fileSize: 5 * 1024 * 1024 },
});

router.get('/', requireAuth, async (req: Request, res: Response) => {
  const userId = req.user!.id;
  const [user, userProfile, businessProfile, publicProfile, subscription] = await Promise.all([
    queryOne(`SELECT id, full_name, email, username, user_code, mobile, role, is_verified, onboarding_completed, created_at FROM users WHERE id = ?`, [userId]),
    queryOne(`SELECT * FROM user_profiles WHERE user_id = ?`, [userId]),
    queryOne(`SELECT * FROM business_profiles WHERE user_id = ?`, [userId]),
    queryOne(`SELECT * FROM public_profiles WHERE user_id = ?`, [userId]),
    queryOne(
      `SELECT s.*, sp.name as plan_name, sp.max_contacts, sp.max_quotations, sp.ai_enabled, sp.price_monthly
       FROM subscriptions s
       JOIN subscription_plans sp ON sp.id = s.plan_id
       WHERE s.user_id = ?`,
      [userId]
    ),
  ]);
  res.json({ user, userProfile, businessProfile, publicProfile, subscription });
});

router.post('/avatar', requireAuth, avatarUpload.single('avatar'), async (req: Request, res: Response) => {
  if (!req.file) {
    res.status(400).json({ error: 'Please select an image file' });
    return;
  }
  const avatarUrl = `/uploads/avatars/${req.file.filename}`;
  await execute(`UPDATE user_profiles SET avatar_url = ?, updated_at = datetime('now') WHERE user_id = ?`, [avatarUrl, req.user!.id]);
  invalidateAuthUserCache(req.user!.id);
  res.json({ avatar_url: avatarUrl });
});

router.put('/account', requireAuth, async (req: Request, res: Response) => {
  const userId = req.user!.id;
  const { full_name, username, mobile, designation, bio, avatar_url, password } = req.body as Record<string, string>;

  if (username !== undefined) {
    const cleanUsername = username.toLowerCase().replace(/[^a-z0-9_]/g, '');
    if (cleanUsername.length < 3) {
      res.status(400).json({ error: 'Username must be at least 3 characters (letters, numbers, underscores)' });
      return;
    }
    const taken = await queryOne<{ id: string }>(`SELECT id FROM users WHERE username = ? AND id != ?`, [cleanUsername, userId]);
    if (taken) {
      res.status(409).json({ error: 'This username is already taken' });
      return;
    }
    await execute(`UPDATE users SET username = ? WHERE id = ?`, [cleanUsername, userId]);
  }

  await execute(
    `UPDATE users SET full_name = COALESCE(?, full_name), mobile = COALESCE(?, mobile), updated_at = datetime('now') WHERE id = ?`,
    [full_name ?? null, mobile ?? null, userId]
  );

  if (password && password.length >= 8) {
    const hash = await hashPassword(password);
    await execute(`UPDATE users SET password_hash = ? WHERE id = ?`, [hash, userId]);
  }

  await execute(
    `UPDATE user_profiles SET designation = COALESCE(?, designation), bio = COALESCE(?, bio), avatar_url = COALESCE(?, avatar_url), updated_at = datetime('now') WHERE user_id = ?`,
    [designation ?? null, bio ?? null, avatar_url ?? null, userId]
  );

  await execute(
    `UPDATE public_profiles SET display_name = COALESCE(?, display_name), headline = COALESCE(?, headline), bio = COALESCE(?, bio), updated_at = datetime('now') WHERE user_id = ?`,
    [full_name ?? null, designation ?? null, bio ?? null, userId]
  );

  invalidateAuthUserCache(userId);
  res.json({ message: 'Account & profile updated' });
});

router.put('/notifications', requireAuth, async (req: Request, res: Response) => {
  const { notification_email, notification_push, notification_browser, followup_reminders } = req.body as Record<string, boolean>;
  await execute(
    `UPDATE user_profiles SET
      notification_email = ?,
      notification_push = ?,
      notification_browser = ?,
      followup_reminders = ?,
      updated_at = datetime('now')
     WHERE user_id = ?`,
    [notification_email ? 1 : 0, notification_push ? 1 : 0, notification_browser ? 1 : 0, followup_reminders ? 1 : 0, req.user!.id]
  );
  res.json({ message: 'Notification preferences updated' });
});

router.put('/alarms', requireAuth, async (req: Request, res: Response) => {
  const {
    alarm_sound,
    default_snooze_minutes,
    max_snooze_count,
    unlimited_snooze,
    default_reminder_intervals,
    quiet_hours_start,
    quiet_hours_end,
  } = req.body as Record<string, unknown>;

  await execute(
    `UPDATE user_profiles SET
      alarm_sound = COALESCE(?, alarm_sound),
      default_snooze_minutes = COALESCE(?, default_snooze_minutes),
      max_snooze_count = COALESCE(?, max_snooze_count),
      unlimited_snooze = COALESCE(?, unlimited_snooze),
      default_reminder_intervals = COALESCE(?, default_reminder_intervals),
      quiet_hours_start = ?,
      quiet_hours_end = ?,
      updated_at = datetime('now')
     WHERE user_id = ?`,
    [
      (alarm_sound as string) ?? null,
      default_snooze_minutes !== undefined ? Number(default_snooze_minutes) : null,
      max_snooze_count !== undefined ? Number(max_snooze_count) : null,
      unlimited_snooze !== undefined ? (unlimited_snooze ? 1 : 0) : null,
      Array.isArray(default_reminder_intervals) ? JSON.stringify(default_reminder_intervals) : null,
      (quiet_hours_start as string) || null,
      (quiet_hours_end as string) || null,
      req.user!.id,
    ]
  );
  res.json({ message: 'Alarm settings updated' });
});

router.put('/business', requireAuth, async (req: Request, res: Response) => {
  const b = req.body as Record<string, unknown>;
  await execute(
    `UPDATE business_profiles SET
      business_name = COALESCE(?, business_name),
      business_category = COALESCE(?, business_category),
      website = COALESCE(?, website),
      services_offered = COALESCE(?, services_offered),
      logo_url = COALESCE(?, logo_url),
      address = COALESCE(?, address),
      city = COALESCE(?, city),
      state = COALESCE(?, state),
      gstin = COALESCE(?, gstin),
      currency = COALESCE(?, currency),
      default_payment_terms = COALESCE(?, default_payment_terms),
      default_quotation_validity_days = COALESCE(?, default_quotation_validity_days),
      quotation_prefix = COALESCE(?, quotation_prefix),
      invoice_prefix = COALESCE(?, invoice_prefix),
      default_tax_rate = COALESCE(?, default_tax_rate),
      terms_and_conditions = COALESCE(?, terms_and_conditions),
      authorized_signature_name = COALESCE(?, authorized_signature_name),
      updated_at = datetime('now')
     WHERE user_id = ?`,
    [
      (b.business_name as string) ?? null,
      (b.business_category as string) ?? null,
      (b.website as string) ?? null,
      (b.services_offered as string) ?? null,
      (b.logo_url as string) ?? null,
      (b.address as string) ?? null,
      (b.city as string) ?? null,
      (b.state as string) ?? null,
      (b.gstin as string) ?? null,
      (b.currency as string) ?? null,
      (b.default_payment_terms as string) ?? null,
      b.default_quotation_validity_days !== undefined ? Number(b.default_quotation_validity_days) : null,
      (b.quotation_prefix as string) ?? null,
      (b.invoice_prefix as string) ?? null,
      b.default_tax_rate !== undefined ? Number(b.default_tax_rate) : null,
      (b.terms_and_conditions as string) ?? null,
      (b.authorized_signature_name as string) ?? null,
      req.user!.id,
    ]
  );
  res.json({ message: 'Business settings updated' });
});

router.put('/privacy', requireAuth, async (req: Request, res: Response) => {
  const p = req.body as Record<string, unknown>;
  await execute(
    `UPDATE public_profiles SET
      is_public = COALESCE(?, is_public),
      qr_visible = COALESCE(?, qr_visible),
      show_phone = COALESCE(?, show_phone),
      show_email = COALESCE(?, show_email),
      show_website = COALESCE(?, show_website),
      show_services = COALESCE(?, show_services),
      display_name = COALESCE(?, display_name),
      headline = COALESCE(?, headline),
      bio = COALESCE(?, bio),
      updated_at = datetime('now')
     WHERE user_id = ?`,
    [
      p.is_public !== undefined ? (p.is_public ? 1 : 0) : null,
      p.qr_visible !== undefined ? (p.qr_visible ? 1 : 0) : null,
      p.show_phone !== undefined ? (p.show_phone ? 1 : 0) : null,
      p.show_email !== undefined ? (p.show_email ? 1 : 0) : null,
      p.show_website !== undefined ? (p.show_website ? 1 : 0) : null,
      p.show_services !== undefined ? (p.show_services ? 1 : 0) : null,
      (p.display_name as string) ?? null,
      (p.headline as string) ?? null,
      (p.bio as string) ?? null,
      req.user!.id,
    ]
  );
  res.json({ message: 'Privacy settings updated' });
});

router.get('/export-data', requireAuth, async (req: Request, res: Response) => {
  const userId = req.user!.id;
  const [contacts, events, meetings, leads, customers, quotations, invoices] = await Promise.all([
    queryAll(`SELECT * FROM contacts WHERE user_id = ?`, [userId]),
    queryAll(`SELECT * FROM networking_events WHERE user_id = ?`, [userId]),
    queryAll(`SELECT * FROM meetings WHERE user_id = ?`, [userId]),
    queryAll(`SELECT * FROM leads WHERE user_id = ?`, [userId]),
    queryAll(`SELECT * FROM customers WHERE user_id = ?`, [userId]),
    queryAll(`SELECT * FROM quotations WHERE user_id = ?`, [userId]),
    queryAll(`SELECT * FROM invoices WHERE user_id = ?`, [userId]),
  ]);
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Content-Disposition', 'attachment; filename="linkwell-data-export.json"');
  res.send(JSON.stringify({ contacts, events, meetings, leads, customers, quotations, invoices }, null, 2));
});

router.delete('/account', requireAuth, async (req: Request, res: Response) => {
  await execute(`DELETE FROM users WHERE id = ?`, [req.user!.id]);
  res.clearCookie('linkwell_token');
  res.json({ message: 'Account and all associated data permanently deleted' });
});

// Notifications endpoints
router.get('/notifications', requireAuth, async (req: Request, res: Response) => {
  const notifications = await queryAll(
    `SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 50`,
    [req.user!.id]
  );
  res.json({ notifications });
});

router.post('/notifications/:id/read', requireAuth, async (req: Request, res: Response) => {
  await execute(`UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?`, [String(req.params.id), req.user!.id]);
  emitToUser(req.user!.id, 'notifications:changed', { id: String(req.params.id), is_read: 1 });
  res.json({ message: 'Notification marked as read' });
});

router.post('/notifications/read-all', requireAuth, async (req: Request, res: Response) => {
  await execute(`UPDATE notifications SET is_read = 1 WHERE user_id = ?`, [req.user!.id]);
  emitToUser(req.user!.id, 'notifications:changed', { allRead: true });
  res.json({ message: 'All notifications marked as read' });
});

router.get('/push-vapid', async (_req: Request, res: Response) => {
  try {
    const { publicKey } = await getVapidKeys();
    res.json({ publicKey });
  } catch {
    res.json({ publicKey: process.env.VAPID_PUBLIC_KEY || null });
  }
});

router.post('/push-subscribe', requireAuth, async (req: Request, res: Response) => {
  const userId = req.user!.id;
  const { fcmToken, endpoint, keys, platform, userAgent } = req.body as {
    fcmToken?: string;
    endpoint?: string;
    keys?: { p256dh?: string; auth?: string };
    platform?: string;
    userAgent?: string;
  };

  await ensurePushSubscriptionsTable();

  // Ensure this physical device token/endpoint only belongs to the currently signed-in account
  if (fcmToken) {
    await execute(`DELETE FROM push_subscriptions WHERE fcm_token = ? AND user_id != ?`, [fcmToken, userId]);
  }
  if (endpoint && endpoint.startsWith('https://')) {
    await execute(`DELETE FROM push_subscriptions WHERE endpoint = ? AND user_id != ?`, [endpoint, userId]);
  }

  const resolvedEndpoint =
    endpoint || (fcmToken ? `fcm:${fcmToken}` : `local-browser-${platform || 'web'}-${userId}`);
  const existing = await queryOne<{ id: string }>(
    `SELECT id FROM push_subscriptions WHERE user_id = ? AND endpoint = ?`,
    [userId, resolvedEndpoint]
  );

  if (existing) {
    await execute(
      `UPDATE push_subscriptions
       SET fcm_token = COALESCE(?, fcm_token), p256dh = ?, auth = ?, platform = ?, user_agent = ?, updated_at = datetime('now')
       WHERE id = ?`,
      [fcmToken || null, keys?.p256dh || null, keys?.auth || null, platform || 'web', userAgent || null, existing.id]
    );
  } else {
    await execute(
      `INSERT INTO push_subscriptions (id, user_id, endpoint, fcm_token, p256dh, auth, platform, user_agent)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [uuidv4(), userId, resolvedEndpoint, fcmToken || null, keys?.p256dh || null, keys?.auth || null, platform || 'web', userAgent || null]
    );
  }

  await execute(
    `UPDATE user_profiles SET notification_push = 1, notification_browser = 1, updated_at = datetime('now') WHERE user_id = ?`,
    [userId]
  );

  res.json({ message: 'Push notifications enabled for this device', fcmRegistered: Boolean(fcmToken) });
});

router.post('/push-unsubscribe', requireAuth, async (req: Request, res: Response) => {
  const userId = req.user!.id;
  const { fcmToken, endpoint } = (req.body || {}) as { fcmToken?: string; endpoint?: string };
  await ensurePushSubscriptionsTable();

  if (fcmToken) {
    await execute(`DELETE FROM push_subscriptions WHERE user_id = ? AND fcm_token = ?`, [userId, fcmToken]);
  }
  if (endpoint) {
    await execute(`DELETE FROM push_subscriptions WHERE user_id = ? AND endpoint = ?`, [userId, endpoint]);
  }
  if (!fcmToken && !endpoint) {
    await execute(`DELETE FROM push_subscriptions WHERE user_id = ?`, [userId]);
  }
  res.json({ message: 'Push subscription removed for this device' });
});

router.post('/push-test', requireAuth, async (req: Request, res: Response) => {
  const userId = req.user!.id;
  const id = uuidv4();
  await execute(
    `INSERT INTO notifications (id, user_id, type, title, message, link) VALUES (?, ?, 'system', ?, ?, ?)`,
    [id, userId, 'Lead Note Push Active', 'Push notifications are enabled on this device.', '/settings']
  );
  emitToUser(userId, 'notifications:changed', { id, title: 'Lead Note Push Active' });
  const fcmResult = await sendFcmToUser(userId, {
    title: 'Lead Note Push Active',
    body: 'Push notifications are enabled on this device.',
    url: '/settings',
    tag: `test-${id}`,
    data: { notificationId: id },
  });
  res.json({ message: 'Test push notification dispatched', fcm: fcmResult });
});

export default router;
