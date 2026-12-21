import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { v4 as uuidv4 } from 'uuid';
import * as XLSX from 'xlsx';
import { execute, queryAll, queryOne } from '../db/client.js';
import { requireAuth } from '../middleware/auth.js';
import { emitToUser } from '../services/realtime.js';
import { createNotification, logActivity } from '../services/activity.js';

const router = Router();

const eventSchema = z.object({
  name: z.string().min(1, 'Event name is required').max(150),
  event_type: z.string().max(80).default('Conference'),
  event_date: z.string().min(1, 'Event date is required'),
  event_time: z.string().max(40).optional().nullable(),
  end_date: z.string().max(40).optional().nullable(),
  end_time: z.string().max(40).optional().nullable(),
  location: z.string().max(200).optional().nullable(),
  organizer: z.string().max(150).optional().nullable(),
  description: z.string().max(2000).optional().nullable(),
  notes: z.string().max(2000).optional().nullable(),
  poster_url: z.string().max(1_500_000).optional().nullable(),
  ticket_link: z.string().max(500).optional().nullable(),
});

let eventExtraColumnsEnsured = false;
async function ensureEventExtraColumns() {
  if (eventExtraColumnsEnsured) return;
  const cols = [
    `ALTER TABLE networking_events ADD COLUMN end_date TEXT`,
    `ALTER TABLE networking_events ADD COLUMN end_time TEXT`,
    `ALTER TABLE networking_events ADD COLUMN poster_url TEXT`,
    `ALTER TABLE networking_events ADD COLUMN ticket_link TEXT`,
  ];
  for (const sql of cols) {
    try {
      await execute(sql);
    } catch {
      // Column already exists
    }
  }
  eventExtraColumnsEnsured = true;
}

router.get('/', requireAuth, async (req: Request, res: Response) => {
  await ensureEventExtraColumns();
  const userId = req.user!.id;
  const events = await queryAll(
    `SELECT e.*,
      (SELECT COUNT(*) FROM contacts c WHERE c.event_id = e.id AND c.user_id = e.user_id) as contacts_count,
      (SELECT COUNT(*) FROM leads l WHERE l.event_id = e.id AND l.user_id = e.user_id) as leads_count
     FROM networking_events e
     WHERE e.user_id = ?
     ORDER BY e.event_date DESC, e.created_at DESC`,
    [userId]
  );
  res.json({ events });
});

router.get('/invites/received', requireAuth, async (req: Request, res: Response) => {
  const invites = await queryAll(
    `SELECT ei.*, ne.name as event_name, ne.event_type, ne.event_date, ne.event_time, ne.location as event_location, ne.description as event_description,
            u.full_name as sender_name, u.username as sender_username, up.avatar_url as sender_avatar
     FROM event_invites ei
     JOIN networking_events ne ON ne.id = ei.event_id
     JOIN users u ON u.id = ei.sender_id
     LEFT JOIN user_profiles up ON up.user_id = u.id
     WHERE ei.recipient_id = ?
     ORDER BY ei.created_at DESC`,
    [req.user!.id]
  );
  res.json({ invites });
});

router.get('/invites/sent', requireAuth, async (req: Request, res: Response) => {
  const invites = await queryAll(
    `SELECT ei.*, ne.name as event_name, ne.event_type, ne.event_date, ne.event_time, ne.location as event_location,
            u.full_name as recipient_name, u.username as recipient_username, up.avatar_url as recipient_avatar
     FROM event_invites ei
     JOIN networking_events ne ON ne.id = ei.event_id
     JOIN users u ON u.id = ei.recipient_id
     LEFT JOIN user_profiles up ON up.user_id = u.id
     WHERE ei.sender_id = ?
     ORDER BY ei.created_at DESC`,
    [req.user!.id]
  );
  res.json({ invites });
});

router.post('/:id/invite', requireAuth, async (req: Request, res: Response) => {
  const senderId = req.user!.id;
  const eventId = String(req.params.id);
  const { recipientIds } = req.body as { recipientIds: string[] };

  if (!Array.isArray(recipientIds) || recipientIds.length === 0) {
    res.status(400).json({ error: 'Select at least one connection to invite' });
    return;
  }

  const event = await queryOne<{ id: string; name: string; event_date: string; event_time: string | null; location: string | null }>(
    `SELECT id, name, event_date, event_time, location FROM networking_events WHERE id = ? AND user_id = ?`,
    [eventId, senderId]
  );
  if (!event) {
    res.status(404).json({ error: 'Event not found' });
    return;
  }

  let invitedCount = 0;
  for (const recipientId of recipientIds) {
    const isConnected = await queryOne(
      `SELECT id FROM connections WHERE user_id = ? AND connected_user_id = ?`,
      [senderId, recipientId]
    );
    if (!isConnected) continue;

    const existing = await queryOne(
      `SELECT id FROM event_invites WHERE event_id = ? AND recipient_id = ?`,
      [eventId, recipientId]
    );
    if (existing) continue;

    const inviteId = uuidv4();
    await execute(
      `INSERT INTO event_invites (id, event_id, sender_id, recipient_id, status) VALUES (?, ?, ?, ?, 'pending')`,
      [inviteId, eventId, senderId, recipientId]
    );

    await createNotification({
      userId: recipientId,
      type: 'system',
      title: 'Event Invitation',
      message: `${req.user!.full_name} invited you to "${event.name}" on ${event.event_date}${event.event_time ? ` at ${event.event_time}` : ''}${event.location ? ` (${event.location})` : ''}`,
      link: '/network?tab=invites',
    });
    emitToUser(recipientId, 'events:changed', { action: 'invite_received', inviteId });
    invitedCount++;
  }

  emitToUser(senderId, 'events:changed', { action: 'invites_sent', eventId });
  res.status(201).json({ message: `Sent ${invitedCount} event invite(s)`, invitedCount });
});

router.post('/invites/:inviteId/respond', requireAuth, async (req: Request, res: Response) => {
  const userId = req.user!.id;
  const inviteId = String(req.params.inviteId);
  const { decision } = req.body as { decision: 'accept' | 'reject' };
  if (decision !== 'accept' && decision !== 'reject') {
    res.status(400).json({ error: 'Decision must be accept or reject' });
    return;
  }

  const invite = await queryOne<{ id: string; event_id: string; sender_id: string; status: string }>(
    `SELECT id, event_id, sender_id, status FROM event_invites WHERE id = ? AND recipient_id = ?`,
    [inviteId, userId]
  );
  if (!invite) {
    res.status(404).json({ error: 'Event invite not found' });
    return;
  }

  const nextStatus = decision === 'accept' ? 'accepted' : 'rejected';
  await execute(
    `UPDATE event_invites SET status = ?, responded_at = datetime('now') WHERE id = ?`,
    [nextStatus, inviteId]
  );

  const ev = await queryOne<{ name: string }>(`SELECT name FROM networking_events WHERE id = ?`, [invite.event_id]);
  await createNotification({
    userId: invite.sender_id,
    type: 'system',
    title: `Event Invite ${nextStatus === 'accepted' ? 'Accepted' : 'Rejected'}`,
    message: `${req.user!.full_name} ${nextStatus} your invite to "${ev?.name || 'Event'}"`,
    link: '/network',
  });
  emitToUser(invite.sender_id, 'events:changed', { action: 'invite_responded', inviteId, status: nextStatus });
  emitToUser(userId, 'events:changed', { action: 'invite_responded', inviteId, status: nextStatus });

  res.json({ message: `Event invite ${nextStatus}`, status: nextStatus });
});

router.post('/', requireAuth, async (req: Request, res: Response) => {
  await ensureEventExtraColumns();
  const parsed = eventSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.errors[0]?.message || 'Invalid event data' });
    return;
  }
  const d = parsed.data;
  const userId = req.user!.id;
  const id = uuidv4();
  await execute(
    `INSERT INTO networking_events (id, user_id, name, event_type, event_date, event_time, end_date, end_time, location, organizer, description, notes, poster_url, ticket_link)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      userId,
      d.name,
      d.event_type,
      d.event_date,
      d.event_time || null,
      d.end_date || null,
      d.end_time || null,
      d.location || null,
      d.organizer || null,
      d.description || null,
      d.notes || null,
      d.poster_url || null,
      d.ticket_link || null,
    ]
  );
  const created = await queryOne(`SELECT * FROM networking_events WHERE id = ?`, [id]);
  emitToUser(userId, 'events:changed', { action: 'created', event: created });
  await logActivity({
    userId,
    entityType: 'event',
    entityId: id,
    action: 'created',
    description: `Created networking event "${d.name}"`,
  });
  res.status(201).json({ event: created });
});

router.get('/:id', requireAuth, async (req: Request, res: Response) => {
  const userId = req.user!.id;
  const event = await queryOne(`SELECT * FROM networking_events WHERE id = ? AND user_id = ?`, [String(req.params.id), userId]);
  if (!event) {
    res.status(404).json({ error: 'Event not found' });
    return;
  }
  const [contacts, leads, connections] = await Promise.all([
    queryAll(`SELECT * FROM contacts WHERE user_id = ? AND event_id = ? ORDER BY created_at DESC`, [userId, String(req.params.id)]),
    queryAll(`SELECT * FROM leads WHERE user_id = ? AND event_id = ? ORDER BY created_at DESC`, [userId, String(req.params.id)]),
    queryAll(
      `SELECT conn.*, u.full_name, u.email, bp.business_name, up.designation
       FROM connections conn
       JOIN users u ON u.id = conn.connected_user_id
       LEFT JOIN business_profiles bp ON bp.user_id = u.id
       LEFT JOIN user_profiles up ON up.user_id = u.id
       WHERE conn.user_id = ? AND conn.event_id = ?`,
      [userId, String(req.params.id)]
    ),
  ]);

  const wonLeads = leads.filter((l: any) => l.status === 'won');
  const pipelineValue = leads.reduce((sum: number, l: any) => sum + Number(l.estimated_value || 0), 0);

  res.json({
    event,
    contacts,
    leads,
    connections,
    performance: {
      totalContacts: contacts.length,
      totalLeads: leads.length,
      wonLeads: wonLeads.length,
      totalConnections: connections.length,
      pipelineValue,
    },
  });
});

router.put('/:id', requireAuth, async (req: Request, res: Response) => {
  await ensureEventExtraColumns();
  const userId = req.user!.id;
  const parsed = eventSchema.partial().safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.errors[0]?.message || 'Invalid event data' });
    return;
  }
  const d = parsed.data;
  await execute(
    `UPDATE networking_events SET
      name = COALESCE(?, name),
      event_type = COALESCE(?, event_type),
      event_date = COALESCE(?, event_date),
      event_time = COALESCE(?, event_time),
      end_date = COALESCE(?, end_date),
      end_time = COALESCE(?, end_time),
      location = COALESCE(?, location),
      organizer = COALESCE(?, organizer),
      description = COALESCE(?, description),
      notes = COALESCE(?, notes),
      poster_url = COALESCE(?, poster_url),
      ticket_link = COALESCE(?, ticket_link),
      updated_at = datetime('now')
     WHERE id = ? AND user_id = ?`,
    [
      d.name ?? null,
      d.event_type ?? null,
      d.event_date ?? null,
      d.event_time ?? null,
      d.end_date ?? null,
      d.end_time ?? null,
      d.location ?? null,
      d.organizer ?? null,
      d.description ?? null,
      d.notes ?? null,
      d.poster_url ?? null,
      d.ticket_link ?? null,
      String(req.params.id),
      userId,
    ]
  );
  const updated = await queryOne(`SELECT * FROM networking_events WHERE id = ? AND user_id = ?`, [String(req.params.id), userId]);
  emitToUser(userId, 'events:changed', { action: 'updated', event: updated });
  res.json({ event: updated });
});

router.post('/:id/contacts', requireAuth, async (req: Request, res: Response) => {
  const userId = req.user!.id;
  const { contactId } = req.body as { contactId: string };
  const event = await queryOne<{ id: string; name: string }>(`SELECT id, name FROM networking_events WHERE id = ? AND user_id = ?`, [String(req.params.id), userId]);
  if (!event) {
    res.status(404).json({ error: 'Event not found' });
    return;
  }
  await execute(`UPDATE contacts SET event_id = ?, event_name = ? WHERE id = ? AND user_id = ?`, [event.id, event.name, contactId, userId]);
  await execute(`INSERT OR IGNORE INTO event_contacts (id, event_id, contact_id, user_id) VALUES (?, ?, ?, ?)`, [uuidv4(), event.id, contactId, userId]);
  res.json({ message: 'Contact associated with event' });
});

router.get('/:id/export', requireAuth, async (req: Request, res: Response) => {
  const userId = req.user!.id;
  const rows = await queryAll<Record<string, unknown>>(
    `SELECT full_name, phone, email, designation, business_name, where_we_met, meeting_notes FROM contacts WHERE user_id = ? AND event_id = ?`,
    [userId, String(req.params.id)]
  );
  const ws = XLSX.utils.json_to_sheet(rows);
  const csv = XLSX.utils.sheet_to_csv(ws);
  res.setHeader('Content-Type', 'text/csv');
  res.setHeader('Content-Disposition', `attachment; filename="event-${String(req.params.id)}-contacts.csv"`);
  res.send(csv);
});

router.delete('/:id', requireAuth, async (req: Request, res: Response) => {
  const userId = req.user!.id;
  const eventId = String(req.params.id);
  const event = await queryOne<{ id: string; name: string; event_date: string; event_time: string | null; location: string | null }>(
    `SELECT id, name, event_date, event_time, location FROM networking_events WHERE id = ? AND user_id = ?`,
    [eventId, userId]
  );
  if (!event) {
    res.status(404).json({ error: 'Event not found' });
    return;
  }

  const invitesToNotify = await queryAll<{ recipient_id: string; status: string }>(
    `SELECT recipient_id, status FROM event_invites WHERE event_id = ? AND status IN ('pending', 'accepted')`,
    [eventId]
  );

  await execute(`DELETE FROM networking_events WHERE id = ? AND user_id = ?`, [eventId, userId]);

  for (const inv of invitesToNotify) {
    await createNotification({
      userId: inv.recipient_id,
      type: 'system',
      title: 'Event Cancelled',
      message: `"${event.name}" scheduled for ${event.event_date}${event.event_time ? ` at ${event.event_time}` : ''} was cancelled by ${req.user!.full_name}.`,
      link: '/network?tab=invites',
    });
    emitToUser(inv.recipient_id, 'events:changed', { action: 'cancelled', id: eventId });
  }

  emitToUser(userId, 'events:changed', { action: 'deleted', id: eventId });
  res.json({ message: 'Event deleted and invitees notified' });
});

export default router;
