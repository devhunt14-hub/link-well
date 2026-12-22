import { v4 as uuidv4 } from 'uuid';
import { execute, queryAll, queryOne } from '../db/client.js';
import { emitToUser } from './realtime.js';
import { createNotification } from './activity.js';

let schedulerTimer: NodeJS.Timeout | null = null;
let isRunning = false;

export async function processDueReminders(): Promise<number> {
  if (isRunning) return 0;
  isRunning = true;
  let triggeredCount = 0;

  try {
    const nowIso = new Date().toISOString();
    const lookaheadIso = new Date(Date.now() + 1000).toISOString();
    const dueReminders = await queryAll<{
      id: string;
      user_id: string;
      meeting_id: string;
      minutes_before: number;
      label: string | null;
      snooze_count: number;
      contact_name: string;
      business_name: string | null;
      contact_phone: string | null;
      contact_email: string | null;
      purpose: string;
      meeting_date: string;
      meeting_time: string;
      meeting_type: string | null;
      notes: string | null;
      location: string | null;
      meeting_status: string;
      alarm_sound: string | null;
      default_snooze_minutes: number | null;
      max_snooze_count: number | null;
      unlimited_snooze: number | null;
    }>(
      `SELECT mr.id, mr.user_id, mr.meeting_id, mr.minutes_before, mr.label, mr.snooze_count,
              m.contact_name, m.business_name, m.contact_phone, m.contact_email, m.purpose,
              m.meeting_date, m.meeting_time, m.meeting_type, m.notes, m.location, m.status as meeting_status,
              up.alarm_sound, up.default_snooze_minutes, up.max_snooze_count, up.unlimited_snooze
       FROM meeting_reminders mr
       JOIN meetings m ON m.id = mr.meeting_id
       JOIN users u ON u.id = mr.user_id
       LEFT JOIN user_profiles up ON up.user_id = mr.user_id
       WHERE mr.status = 'scheduled' AND mr.trigger_at <= ? AND COALESCE(u.role, 'user') != 'admin'`,
      [lookaheadIso]
    );

    for (const r of dueReminders) {
      // Cancel reminders for cancelled/completed/missed meetings
      if (['cancelled', 'completed', 'missed'].includes(r.meeting_status)) {
        await execute(`UPDATE meeting_reminders SET status = 'cancelled' WHERE id = ?`, [r.id]);
        continue;
      }

      // Prevent duplicate ringing alarms for the same reminder
      const existingRinging = await queryOne(
        `SELECT id FROM alarm_events WHERE reminder_id = ? AND status = 'ringing'`,
        [r.id]
      );
      if (existingRinging) {
        continue;
      }

      // Atomically mark reminder as triggered
      await execute(
        `UPDATE meeting_reminders SET status = 'triggered', last_triggered_at = ? WHERE id = ? AND status = 'scheduled'`,
        [nowIso, r.id]
      );

      const alarmId = uuidv4();
      const payload = {
        alarmId,
        meetingId: r.meeting_id,
        reminderId: r.id,
        title: 'UPCOMING BUSINESS MEETING',
        contactName: r.contact_name,
        businessName: r.business_name,
        contactPhone: r.contact_phone,
        contactEmail: r.contact_email,
        purpose: r.purpose,
        meetingDate: r.meeting_date,
        meetingTime: r.meeting_time,
        meetingType: r.meeting_type || 'Business Discussion',
        notes: r.notes || '',
        location: r.location || 'Online / TBD',
        minutesBefore: r.minutes_before,
        label: r.label,
        snoozeCount: r.snooze_count,
        defaultSnoozeMinutes: r.default_snooze_minutes ?? 10,
        maxSnoozeCount: r.max_snooze_count ?? 5,
        unlimitedSnooze: Boolean(r.unlimited_snooze),
        alarmSound: r.alarm_sound || 'chime',
        triggeredAt: nowIso,
      };

      await execute(
        `INSERT INTO alarm_events (id, user_id, meeting_id, reminder_id, title, payload, status, triggered_at)
         VALUES (?, ?, ?, ?, ?, ?, 'ringing', ?)`,
        [alarmId, r.user_id, r.meeting_id, r.id, payload.title, JSON.stringify(payload), nowIso]
      );

      await createNotification({
        userId: r.user_id,
        type: 'alarm',
        title: `Meeting Alarm: ${r.contact_name}`,
        message: `${r.purpose} at ${r.meeting_time} (${r.meeting_date})`,
        link: '/meetings',
        metadata: payload,
      });

      emitToUser(r.user_id, 'alarm:ring', payload);
      triggeredCount++;
    }

    // Upcoming networking event notifications (within next 24 hours)
    const todayStr = nowIso.slice(0, 10);
    const tomorrowStr = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    const upcomingEvents = await queryAll<{
      id: string;
      user_id: string;
      name: string;
      event_date: string;
      event_time: string | null;
      location: string | null;
    }>(
      `SELECT id, user_id, name, event_date, event_time, location
       FROM networking_events
       WHERE COALESCE(reminder_sent, 0) = 0 AND event_date >= ? AND event_date <= ?`,
      [todayStr, tomorrowStr]
    );

    for (const ev of upcomingEvents) {
      await execute(`UPDATE networking_events SET reminder_sent = 1 WHERE id = ?`, [ev.id]);
      const timePart = ev.event_time ? ` at ${ev.event_time}` : '';
      const placePart = ev.location ? ` • ${ev.location}` : '';
      const msg = `"${ev.name}" is coming up on ${ev.event_date}${timePart}${placePart}.`;

      await createNotification({
        userId: ev.user_id,
        type: 'system',
        title: `Upcoming Event: ${ev.name}`,
        message: msg,
        link: '/events',
      });
      emitToUser(ev.user_id, 'events:changed', { action: 'upcoming_reminder', id: ev.id });

      const acceptedInvitees = await queryAll<{ recipient_id: string }>(
        `SELECT recipient_id FROM event_invites WHERE event_id = ? AND status = 'accepted'`,
        [ev.id]
      );
      for (const inv of acceptedInvitees) {
        await createNotification({
          userId: inv.recipient_id,
          type: 'system',
          title: `Upcoming Event: ${ev.name}`,
          message: msg,
          link: '/network?tab=invites',
        });
        emitToUser(inv.recipient_id, 'events:changed', { action: 'upcoming_reminder', id: ev.id });
      }
    }
  } catch (err) {
    console.error('Alarm scheduler error:', err);
  } finally {
    isRunning = false;
  }

  return triggeredCount;
}

export function startAlarmScheduler() {
  if (schedulerTimer) return;
  schedulerTimer = setInterval(() => {
    void processDueReminders();
  }, 2000);
  // Run once shortly after startup
  setTimeout(() => {
    void processDueReminders();
  }, 1500);
}

export function stopAlarmScheduler() {
  if (schedulerTimer) {
    clearInterval(schedulerTimer);
    schedulerTimer = null;
  }
}
