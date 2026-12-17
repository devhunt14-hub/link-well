import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { v4 as uuidv4 } from 'uuid';
import { execute, queryAll, queryOne } from '../db/client.js';
import { requireAuth } from '../middleware/auth.js';
import { emitToUser } from '../services/realtime.js';
import { logActivity } from '../services/activity.js';

const router = Router();

const followupSchema = z.object({
  contact_id: z.string().optional().nullable(),
  lead_id: z.string().optional().nullable(),
  contact_name: z.string().min(1, 'Contact name is required'),
  purpose: z.string().min(1, 'Purpose is required'),
  followup_date: z.string().min(1, 'Date is required'),
  followup_time: z.string().default('10:00'),
  notes: z.string().optional().nullable(),
  reminder_enabled: z.boolean().default(true),
  status: z.enum(['pending', 'completed', 'cancelled']).default('pending'),
});

router.get('/', requireAuth, async (req: Request, res: Response) => {
  const userId = req.user!.id;
  const rows = await queryAll(
    `SELECT f.*, c.phone as contact_phone, c.email as contact_email, c.business_name
     FROM followups f
     LEFT JOIN contacts c ON c.id = f.contact_id
     WHERE f.user_id = ?
     ORDER BY f.followup_date ASC, f.followup_time ASC`,
    [userId]
  );
  res.json({ followups: rows });
});

router.post('/', requireAuth, async (req: Request, res: Response) => {
  const parsed = followupSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.errors[0]?.message || 'Invalid follow-up data' });
    return;
  }
  const d = parsed.data;
  const userId = req.user!.id;
  const id = uuidv4();

  await execute(
    `INSERT INTO followups (id, user_id, contact_id, lead_id, contact_name, purpose, followup_date, followup_time, notes, reminder_enabled, status)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [id, userId, d.contact_id || null, d.lead_id || null, d.contact_name, d.purpose, d.followup_date, d.followup_time, d.notes || null, d.reminder_enabled ? 1 : 0, d.status]
  );

  const created = await queryOne(`SELECT * FROM followups WHERE id = ?`, [id]);
  emitToUser(userId, 'followups:changed', { action: 'created', followup: created });
  await logActivity({
    userId,
    entityType: 'followup',
    entityId: id,
    action: 'created',
    description: `Scheduled follow-up with ${d.contact_name} on ${d.followup_date}`,
  });
  res.status(201).json({ followup: created });
});

router.put('/:id', requireAuth, async (req: Request, res: Response) => {
  const userId = req.user!.id;
  const parsed = followupSchema.partial().safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid follow-up update' });
    return;
  }
  const d = parsed.data;
  const completedAt = d.status === 'completed' ? new Date().toISOString() : null;

  await execute(
    `UPDATE followups SET
      purpose = COALESCE(?, purpose),
      followup_date = COALESCE(?, followup_date),
      followup_time = COALESCE(?, followup_time),
      notes = COALESCE(?, notes),
      status = COALESCE(?, status),
      completed_at = COALESCE(?, completed_at),
      updated_at = datetime('now')
     WHERE id = ? AND user_id = ?`,
    [d.purpose ?? null, d.followup_date ?? null, d.followup_time ?? null, d.notes ?? null, d.status ?? null, completedAt, String(req.params.id), userId]
  );

  const updated = await queryOne(`SELECT * FROM followups WHERE id = ? AND user_id = ?`, [String(req.params.id), userId]);
  emitToUser(userId, 'followups:changed', { action: 'updated', followup: updated });
  res.json({ followup: updated });
});

router.delete('/:id', requireAuth, async (req: Request, res: Response) => {
  await execute(`DELETE FROM followups WHERE id = ? AND user_id = ?`, [String(req.params.id), req.user!.id]);
  emitToUser(req.user!.id, 'followups:changed', { action: 'deleted', id: String(req.params.id) });
  res.json({ message: 'Follow-up deleted' });
});

export default router;
