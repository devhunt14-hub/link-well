import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { v4 as uuidv4 } from 'uuid';
import { batchWrite, execute, queryAll, queryOne } from '../db/client.js';
import { requireAuth } from '../middleware/auth.js';
import { emitToUser } from '../services/realtime.js';
import { logActivity } from '../services/activity.js';

const router = Router();

const meetingSchema = z.object({
  contact_id: z.string().optional().nullable(),
  contact_name: z.string().min(1, 'Contact name is required'),
  business_name: z.string().optional().nullable(),
  contact_phone: z.string().optional().nullable(),
  contact_email: z.string().optional().nullable(),
  purpose: z.string().min(1, 'Meeting purpose is required'),
  meeting_type: z.string().default('Business Discussion'),
  meeting_date: z.string().min(1, 'Meeting date is required'),
  meeting_time: z.string().min(1, 'Meeting time is required'),
  duration_minutes: z.number().int().min(5).max(480).default(30),
  location: z.string().optional().nullable(),
  meeting_link: z.string().optional().nullable(),
  notes: z.string().optional().nullable(),
  status: z.enum(['upcoming', 'confirmed', 'completed', 'cancelled', 'missed']).default('upcoming'),
  timezone: z.string().default('Asia/Kolkata'),
  scheduled_at: z.string().optional(),
  reminder_minutes: z.array(z.number().int().min(0).max(43200)).default([]),
});

function computeScheduledIso(dateStr: string, timeStr: string, clientIso?: string): string {
  if (clientIso) {
    const parsed = new Date(clientIso);
    if (!isNaN(parsed.getTime())) return parsed.toISOString();
  }
  // Default to +05:30 (IST) if no explicit offset/Z is provided, so UTC servers (Vercel) match user local time
  const cleanTime = timeStr.length === 5 ? `${timeStr}:00` : timeStr;
  const withOffset = `${dateStr}T${cleanTime}+05:30`;
  const base = new Date(withOffset);
  if (isNaN(base.getTime())) {
    return new Date().toISOString();
  }
  return base.toISOString();
}

function formatReminderLabel(minutes: number): string {
  if (minutes === 0) return 'At meeting time';
  if (minutes < 60) return `${minutes} Minutes Before`;
  if (minutes < 1440) {
    const hrs = Math.round(minutes / 60);
    return `${hrs} Hour${hrs > 1 ? 's' : ''} Before`;
  }
  const days = Math.round(minutes / 1440);
  return `${days} Day${days > 1 ? 's' : ''} Before`;
}

router.get('/', requireAuth, async (req: Request, res: Response) => {
  const userId = req.user!.id;
  const status = String(req.query.status || '').trim();
  let sql = `SELECT * FROM meetings WHERE user_id = ?`;
  const args: string[] = [userId];
  if (status && status !== 'all') {
    sql += ` AND status = ?`;
    args.push(status);
  }
  sql += ` ORDER BY meeting_date ASC, meeting_time ASC`;
  const meetings = await queryAll<Record<string, unknown>>(sql, args);

  // Attach reminders
  const reminders = await queryAll<{ meeting_id: string; id: string; minutes_before: number; label: string; trigger_at: string; status: string }>(
    `SELECT id, meeting_id, minutes_before, label, trigger_at, status FROM meeting_reminders WHERE user_id = ?`,
    [userId]
  );

  const byMeeting = new Map<string, typeof reminders>();
  for (const r of reminders) {
    const list = byMeeting.get(r.meeting_id) || [];
    list.push(r);
    byMeeting.set(r.meeting_id, list);
  }

  const enriched = meetings.map((m) => ({
    ...m,
    reminders: byMeeting.get(String(m.id)) || [],
  }));

  res.json({ meetings: enriched });
});

router.post('/', requireAuth, async (req: Request, res: Response) => {
  try {
    const parsed = meetingSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.errors[0]?.message || 'Invalid meeting data' });
      return;
    }
    const d = parsed.data;
    const userId = req.user!.id;
    const id = uuidv4();
    const scheduledAt = computeScheduledIso(d.meeting_date, d.meeting_time, d.scheduled_at);

    const writes: Array<{ sql: string; args?: any[] }> = [
      {
        sql: `INSERT INTO meetings (
          id, user_id, contact_id, contact_name, business_name, contact_phone, contact_email,
          purpose, meeting_type, meeting_date, meeting_time, scheduled_at, duration_minutes,
          location, meeting_link, notes, status, timezone
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        args: [
          id,
          userId,
          d.contact_id || null,
          d.contact_name,
          d.business_name || null,
          d.contact_phone || null,
          d.contact_email || null,
          d.purpose,
          d.meeting_type,
          d.meeting_date,
          d.meeting_time,
          scheduledAt,
          d.duration_minutes,
          d.location || null,
          d.meeting_link || null,
          d.notes || null,
          d.status,
          d.timezone,
        ],
      },
    ];

    const uniqueMinutes = [...new Set(d.reminder_minutes)];
    const scheduledMs = new Date(scheduledAt).getTime();
    for (const mins of uniqueMinutes) {
      const triggerAt = new Date(scheduledMs - mins * 60 * 1000).toISOString();
      writes.push({
        sql: `INSERT INTO meeting_reminders (id, user_id, meeting_id, minutes_before, label, trigger_at, status)
              VALUES (?, ?, ?, ?, ?, ?, 'scheduled')`,
        args: [uuidv4(), userId, id, mins, formatReminderLabel(mins), triggerAt],
      });
    }

    const activityId = uuidv4();
    const activityDesc = `Scheduled ${d.meeting_type} with ${d.contact_name} on ${d.meeting_date} at ${d.meeting_time}`;
    writes.push({
      sql: `INSERT INTO activity_logs (id, user_id, entity_type, entity_id, action, description, metadata) VALUES (?, ?, 'meeting', ?, 'scheduled', ?, NULL)`,
      args: [activityId, userId, id, activityDesc],
    });

    await batchWrite(writes);

    const [created, reminders] = await Promise.all([
      queryOne(`SELECT * FROM meetings WHERE id = ?`, [id]),
      queryAll(`SELECT * FROM meeting_reminders WHERE meeting_id = ?`, [id]),
    ]);
    emitToUser(userId, 'meetings:changed', { action: 'created', meeting: { ...created, reminders } });
    emitToUser(userId, 'activity:new', {
      id: activityId,
      entity_type: 'meeting',
      entity_id: id,
      action: 'scheduled',
      description: activityDesc,
      created_at: new Date().toISOString(),
    });

    res.status(201).json({ meeting: { ...created, reminders } });
  } catch (err) {
    console.error('Create meeting error:', err);
    res.status(500).json({ error: 'Failed to schedule meeting' });
  }
});

router.put('/:id', requireAuth, async (req: Request, res: Response) => {
  const userId = req.user!.id;
  const existing = await queryOne<{ id: string; meeting_date: string; meeting_time: string; scheduled_at: string }>(
    `SELECT id, meeting_date, meeting_time, scheduled_at FROM meetings WHERE id = ? AND user_id = ?`,
    [String(req.params.id), userId]
  );
  if (!existing) {
    res.status(404).json({ error: 'Meeting not found' });
    return;
  }

  const parsed = meetingSchema.partial().safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.errors[0]?.message || 'Invalid meeting update' });
    return;
  }
  const d = parsed.data;
  const nextDate = d.meeting_date || existing.meeting_date;
  const nextTime = d.meeting_time || existing.meeting_time;
  const shouldRecomputeTime = Boolean(d.meeting_date || d.meeting_time || d.scheduled_at);
  const scheduledAt = shouldRecomputeTime
    ? computeScheduledIso(nextDate, nextTime, d.scheduled_at)
    : existing.scheduled_at;

  const writes: Array<{ sql: string; args?: any[] }> = [
    {
      sql: `UPDATE meetings SET
        contact_name = COALESCE(?, contact_name),
        business_name = COALESCE(?, business_name),
        contact_phone = COALESCE(?, contact_phone),
        purpose = COALESCE(?, purpose),
        meeting_type = COALESCE(?, meeting_type),
        meeting_date = ?,
        meeting_time = ?,
        scheduled_at = ?,
        duration_minutes = COALESCE(?, duration_minutes),
        location = COALESCE(?, location),
        notes = COALESCE(?, notes),
        status = COALESCE(?, status),
        updated_at = datetime('now')
       WHERE id = ? AND user_id = ?`,
      args: [
        d.contact_name ?? null,
        d.business_name ?? null,
        d.contact_phone ?? null,
        d.purpose ?? null,
        d.meeting_type ?? null,
        nextDate,
        nextTime,
        scheduledAt,
        d.duration_minutes ?? null,
        d.location ?? null,
        d.notes ?? null,
        d.status ?? null,
        String(req.params.id),
        userId,
      ],
    },
  ];

  // Prevent old reminders from triggering after meeting cancellation or completion
  if (d.status && ['cancelled', 'completed', 'missed'].includes(d.status)) {
    writes.push(
      {
        sql: `UPDATE meeting_reminders SET status = 'cancelled' WHERE meeting_id = ? AND status IN ('scheduled', 'snoozed')`,
        args: [String(req.params.id)],
      },
      {
        sql: `UPDATE alarm_events SET status = 'dismissed', resolved_at = datetime('now') WHERE meeting_id = ? AND status = 'ringing'`,
        args: [String(req.params.id)],
      }
    );
  } else if (d.meeting_date || d.meeting_time || d.reminder_minutes !== undefined) {
    writes.push({
      sql: `UPDATE meeting_reminders SET status = 'cancelled' WHERE meeting_id = ? AND status IN ('scheduled', 'snoozed')`,
      args: [String(req.params.id)],
    });
    const intervals = d.reminder_minutes && d.reminder_minutes.length > 0 ? d.reminder_minutes : [];
    const meetingMs = new Date(scheduledAt).getTime();
    for (const mins of intervals) {
      const triggerAt = new Date(meetingMs - mins * 60 * 1000).toISOString();
      writes.push({
        sql: `INSERT INTO meeting_reminders (id, user_id, meeting_id, minutes_before, label, trigger_at, status)
              VALUES (?, ?, ?, ?, ?, ?, 'scheduled')`,
        args: [uuidv4(), userId, String(req.params.id), mins, formatReminderLabel(mins), triggerAt],
      });
    }
  }

  await batchWrite(writes);

  const [updated, updatedReminders] = await Promise.all([
    queryOne(`SELECT * FROM meetings WHERE id = ?`, [String(req.params.id)]),
    queryAll(
      `SELECT id, meeting_id, minutes_before, label, trigger_at, status FROM meeting_reminders WHERE meeting_id = ?`,
      [String(req.params.id)]
    ),
  ]);
  emitToUser(userId, 'meetings:changed', { action: 'updated', meeting: { ...updated, reminders: updatedReminders } });
  res.json({ meeting: { ...updated, reminders: updatedReminders } });
});

router.delete('/:id', requireAuth, async (req: Request, res: Response) => {
  const userId = req.user!.id;
  await execute(`DELETE FROM meetings WHERE id = ? AND user_id = ?`, [String(req.params.id), userId]);
  emitToUser(userId, 'meetings:changed', { action: 'deleted', id: String(req.params.id) });
  res.json({ message: 'Meeting deleted' });
});

export default router;
