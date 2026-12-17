import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { execute } from '../db/client.js';
import { requireAuth } from '../middleware/auth.js';
import { logActivity } from '../services/activity.js';

const router = Router();

const onboardingSchema = z.object({
  fullName: z.string().min(2).optional(),
  mobile: z.string().optional(),
  designation: z.string().optional(),
  city: z.string().optional(),
  state: z.string().optional(),
  timezone: z.string().default('Asia/Kolkata'),
  businessName: z.string().optional(),
  businessCategory: z.string().optional(),
  website: z.string().optional(),
  servicesOffered: z.string().optional(),
  notificationEmail: z.boolean().default(true),
  notificationPush: z.boolean().default(true),
  notificationBrowser: z.boolean().default(true),
  alarmSound: z.string().default('chime'),
  defaultSnoozeMinutes: z.number().int().min(1).max(60).default(10),
  defaultReminderIntervals: z.array(z.string()).default(['60', '15']),
});

router.post('/complete', requireAuth, async (req: Request, res: Response) => {
  try {
    const parsed = onboardingSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.errors[0]?.message || 'Invalid onboarding data' });
      return;
    }
    const d = parsed.data;
    const userId = req.user!.id;

    if (d.fullName || d.mobile) {
      await execute(
        `UPDATE users SET full_name = COALESCE(?, full_name), mobile = COALESCE(?, mobile), onboarding_completed = 1, updated_at = datetime('now') WHERE id = ?`,
        [d.fullName ?? null, d.mobile ?? null, userId]
      );
    } else {
      await execute(
        `UPDATE users SET onboarding_completed = 1, updated_at = datetime('now') WHERE id = ?`,
        [userId]
      );
    }

    await execute(
      `UPDATE user_profiles SET
        designation = COALESCE(?, designation),
        city = COALESCE(?, city),
        state = COALESCE(?, state),
        timezone = ?,
        notification_email = ?,
        notification_push = ?,
        notification_browser = ?,
        alarm_sound = ?,
        default_snooze_minutes = ?,
        default_reminder_intervals = ?,
        updated_at = datetime('now')
       WHERE user_id = ?`,
      [
        d.designation ?? null,
        d.city ?? null,
        d.state ?? null,
        d.timezone,
        d.notificationEmail ? 1 : 0,
        d.notificationPush ? 1 : 0,
        d.notificationBrowser ? 1 : 0,
        d.alarmSound,
        d.defaultSnoozeMinutes,
        JSON.stringify(d.defaultReminderIntervals),
        userId,
      ]
    );

    await execute(
      `UPDATE business_profiles SET
        business_name = COALESCE(?, business_name),
        business_category = COALESCE(?, business_category),
        website = COALESCE(?, website),
        services_offered = COALESCE(?, services_offered),
        state = COALESCE(?, state),
        updated_at = datetime('now')
       WHERE user_id = ?`,
      [
        d.businessName ?? null,
        d.businessCategory ?? null,
        d.website ?? null,
        d.servicesOffered ?? null,
        d.state ?? null,
        userId,
      ]
    );

    await execute(
      `UPDATE public_profiles SET
        display_name = COALESCE(?, display_name),
        headline = COALESCE(?, headline),
        updated_at = datetime('now')
       WHERE user_id = ?`,
      [d.fullName ?? null, d.designation ?? null, userId]
    );

    await logActivity({
      userId,
      entityType: 'user',
      entityId: userId,
      action: 'onboarding_completed',
      description: 'Completed workspace onboarding setup',
    });

    res.json({ message: 'Onboarding completed successfully', onboarding_completed: 1 });
  } catch (err) {
    console.error('Onboarding error:', err);
    res.status(500).json({ error: 'Failed to save onboarding details' });
  }
});

export default router;
