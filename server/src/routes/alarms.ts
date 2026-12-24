import { Router, Request, Response } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { execute, queryAll, queryOne } from '../db/client.js';
import { requireAuth } from '../middleware/auth.js';
import { emitToUser } from '../services/realtime.js';
import { processDueReminders } from '../services/alarmScheduler.js';

const router = Router();

router.get('/cron', async (_req: Request, res: Response) => {
  const triggered = await processDueReminders().catch(() => 0);
  res.json({ ok: true, triggered });
});

router.get('/active', requireAuth, async (req: Request, res: Response) => {
  await processDueReminders().catch(() => {});
  if (req.user!.role === 'admin') {
    res.json({ alarms: [], nextTriggerAt: null });
    return;
  }
  const [rows, nextRow] = await Promise.all([
    queryAll<{ id: string; payload: string; triggered_at: string }>(
      `SELECT id, payload, triggered_at FROM alarm_events WHERE user_id = ? AND status = 'ringing' ORDER BY triggered_at DESC`,
      [req.user!.id]
    ),
    queryOne<{ trigger_at: string }>(
      `SELECT mr.trigger_at FROM meeting_reminders mr
       JOIN meetings m ON m.id = mr.meeting_id
       WHERE mr.user_id = ? AND mr.status = 'scheduled' AND m.status NOT IN ('cancelled', 'completed', 'missed')
       ORDER BY mr.trigger_at ASC LIMIT 1`,
      [req.user!.id]
    ),
  ]);
  const alarms = rows.map((r) => ({ ...JSON.parse(r.payload), alarmId: r.id, triggeredAt: r.triggered_at }));
  res.json({ alarms, nextTriggerAt: nextRow?.trigger_at || null });
});

router.get('/history', requireAuth, async (req: Request, res: Response) => {
  const userId = req.user!.id;
  const [events, snoozes] = await Promise.all([
    queryAll(`SELECT * FROM alarm_events WHERE user_id = ? ORDER BY triggered_at DESC LIMIT 50`, [userId]),
    queryAll(`SELECT * FROM snooze_history WHERE user_id = ? ORDER BY snoozed_at DESC LIMIT 50`, [userId]),
  ]);
  res.json({ events, snoozes });
});

router.post('/:alarmId/snooze', requireAuth, async (req: Request, res: Response) => {
  const userId = req.user!.id;
  const requestedMinutes = Number(req.body.minutes);

  const alarm = await queryOne<{
    id: string;
    meeting_id: string;
    reminder_id: string;
    status: string;
  }>(`SELECT id, meeting_id, reminder_id, status FROM alarm_events WHERE id = ? AND user_id = ?`, [String(req.params.alarmId), userId]);

  if (!alarm) {
    res.status(404).json({ error: 'Alarm event not found' });
    return;
  }

  const profile = await queryOne<{
    default_snooze_minutes: number;
    max_snooze_count: number;
    unlimited_snooze: number;
  }>(`SELECT default_snooze_minutes, max_snooze_count, unlimited_snooze FROM user_profiles WHERE user_id = ?`, [userId]);

  const reminder = await queryOne<{ snooze_count: number }>(
    `SELECT snooze_count FROM meeting_reminders WHERE id = ?`,
    [alarm.reminder_id]
  );

  const currentSnoozes = reminder?.snooze_count ?? 0;
  const maxSnoozes = profile?.max_snooze_count ?? 5;
  const unlimited = Boolean(profile?.unlimited_snooze);

  if (!unlimited && currentSnoozes >= maxSnoozes) {
    res.status(400).json({ error: `Maximum snooze limit (${maxSnoozes}) reached. Please dismiss the alarm.` });
    return;
  }

  const snoozeMinutes = Number.isFinite(requestedMinutes) && requestedMinutes > 0
    ? Math.min(120, requestedMinutes)
    : (profile?.default_snooze_minutes ?? 10);

  const nextTriggerAt = new Date(Date.now() + snoozeMinutes * 60 * 1000).toISOString();

  await execute(
    `UPDATE alarm_events SET status = 'snoozed', resolved_at = datetime('now') WHERE id = ?`,
    [alarm.id]
  );

  await execute(
    `UPDATE meeting_reminders SET status = 'scheduled', trigger_at = ?, snooze_count = snooze_count + 1 WHERE id = ?`,
    [nextTriggerAt, alarm.reminder_id]
  );

  await execute(
    `INSERT INTO snooze_history (id, user_id, meeting_id, reminder_id, alarm_event_id, snooze_minutes, next_trigger_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [uuidv4(), userId, alarm.meeting_id, alarm.reminder_id, alarm.id, snoozeMinutes, nextTriggerAt]
  );

  emitToUser(userId, 'alarm:resolved', { alarmId: alarm.id, action: 'snoozed', nextTriggerAt, snoozeMinutes });
  res.json({
    message: `Alarm snoozed for ${snoozeMinutes} minutes`,
    nextTriggerAt,
    snoozeMinutes,
    snoozeCount: currentSnoozes + 1,
  });
});

router.post('/:alarmId/dismiss', requireAuth, async (req: Request, res: Response) => {
  const userId = req.user!.id;
  const { nextTriggerAt } = (req.body || {}) as { nextTriggerAt?: string };
  const alarm = await queryOne<{ id: string; meeting_id: string; reminder_id: string }>(
    `SELECT id, meeting_id, reminder_id FROM alarm_events WHERE id = ? AND user_id = ?`,
    [String(req.params.alarmId), userId]
  );
  if (!alarm) {
    res.status(404).json({ error: 'Alarm event not found' });
    return;
  }

  const nowIso = new Date().toISOString();
  await execute(
    `UPDATE alarm_events SET status = 'dismissed', resolved_at = datetime('now') WHERE (id = ? OR (meeting_id = ? AND status = 'ringing')) AND user_id = ?`,
    [alarm.id, alarm.meeting_id, userId]
  );
  await execute(
    `UPDATE meeting_reminders SET status = 'dismissed' WHERE (id = ? OR (meeting_id = ? AND status IN ('scheduled', 'snoozed') AND trigger_at <= ?)) AND user_id = ?`,
    [alarm.reminder_id, alarm.meeting_id, nowIso, userId]
  );

  if (nextTriggerAt && !Number.isNaN(new Date(nextTriggerAt).getTime())) {
    await execute(
      `INSERT INTO meeting_reminders (id, user_id, meeting_id, minutes_before, label, trigger_at, status)
       VALUES (?, ?, ?, 0, 'Custom Next Alarm', ?, 'scheduled')`,
      [uuidv4(), userId, alarm.meeting_id, new Date(nextTriggerAt).toISOString()]
    );
  }

  emitToUser(userId, 'alarm:resolved', { alarmId: alarm.id, action: 'dismissed', nextTriggerAt });
  res.json({ message: nextTriggerAt ? 'Alarm dismissed & next clock time scheduled' : 'Alarm dismissed' });
});

export default router;
