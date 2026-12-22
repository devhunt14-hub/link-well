import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { v4 as uuidv4 } from 'uuid';
import { batchWrite, execute, queryAll, queryOne } from '../db/client.js';
import { requireAuth } from '../middleware/auth.js';
import { emitToUser } from '../services/realtime.js';
import { logActivity } from '../services/activity.js';

const router = Router();

const LEAD_STATUSES = [
  'new_lead',
  'contacted',
  'requirement_collected',
  'proposal_sent',
  'negotiation',
  'won',
  'lost',
] as const;

const leadSchema = z.object({
  contact_id: z.string().optional().nullable(),
  lead_name: z.string().min(1, 'Lead name is required'),
  business_name: z.string().optional().nullable(),
  phone: z.string().optional().nullable(),
  email: z.string().optional().nullable(),
  required_service: z.string().optional().nullable(),
  business_requirements: z.string().optional().nullable(),
  estimated_value: z.number().nonnegative().default(0),
  lead_source: z.string().default('Networking'),
  event_id: z.string().optional().nullable(),
  event_name: z.string().optional().nullable(),
  followup_date: z.string().optional().nullable(),
  status: z.enum(LEAD_STATUSES).default('new_lead'),
});

async function convertLeadToCustomer(userId: string, leadId: string) {
  const lead = await queryOne<{
    id: string;
    contact_id: string | null;
    lead_name: string;
    business_name: string | null;
    phone: string | null;
    email: string | null;
    estimated_value: number;
    converted_customer_id: string | null;
  }>(`SELECT * FROM leads WHERE id = ? AND user_id = ?`, [leadId, userId]);

  if (!lead) return null;
  if (lead.converted_customer_id) {
    return queryOne(`SELECT * FROM customers WHERE id = ?`, [lead.converted_customer_id]);
  }

  const customerId = uuidv4();
  const nowIso = new Date().toISOString();
  const activityId = uuidv4();
  const activityDesc = `Lead "${lead.lead_name}" won and converted to customer`;

  await batchWrite([
    {
      sql: `INSERT INTO customers (id, user_id, contact_id, lead_id, full_name, business_name, phone, email, total_revenue, converted_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      args: [customerId, userId, lead.contact_id, lead.id, lead.lead_name, lead.business_name, lead.phone, lead.email, lead.estimated_value || 0, nowIso],
    },
    {
      sql: `UPDATE leads SET status = 'won', converted_customer_id = ?, converted_at = ?, updated_at = datetime('now') WHERE id = ?`,
      args: [customerId, nowIso, lead.id],
    },
    {
      sql: `INSERT INTO activity_logs (id, user_id, entity_type, entity_id, action, description, metadata) VALUES (?, ?, 'lead', ?, 'converted_to_customer', ?, NULL)`,
      args: [activityId, userId, lead.id, activityDesc],
    },
  ]);

  const customer = await queryOne(`SELECT * FROM customers WHERE id = ?`, [customerId]);
  emitToUser(userId, 'customers:changed', { action: 'created', customer });
  emitToUser(userId, 'activity:new', {
    id: activityId,
    entity_type: 'lead',
    entity_id: lead.id,
    action: 'converted_to_customer',
    description: activityDesc,
    created_at: nowIso,
  });
  return customer;
}

router.get('/', requireAuth, async (req: Request, res: Response) => {
  const userId = req.user!.id;
  const search = String(req.query.search || '').trim().toLowerCase();
  const status = String(req.query.status || '').trim();

  let sql = `SELECT * FROM leads WHERE user_id = ?`;
  const args: string[] = [userId];
  if (status && status !== 'all') {
    sql += ` AND status = ?`;
    args.push(status);
  }
  sql += ` ORDER BY updated_at DESC, created_at DESC`;

  let leads = await queryAll<Record<string, unknown>>(sql, args);
  if (search) {
    leads = leads.filter((l) =>
      [l.lead_name, l.business_name, l.required_service, l.phone, l.email, l.event_name]
        .some((v) => String(v || '').toLowerCase().includes(search))
    );
  }
  res.json({ leads });
});

router.post('/', requireAuth, async (req: Request, res: Response) => {
  const parsed = leadSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.errors[0]?.message || 'Invalid lead data' });
    return;
  }
  const d = parsed.data;
  const userId = req.user!.id;
  const id = uuidv4();

  let resolvedEventName = d.event_name || null;
  if (d.event_id) {
    const ev = await queryOne<{ name: string }>(`SELECT name FROM networking_events WHERE id = ? AND user_id = ?`, [d.event_id, userId]);
    if (ev) resolvedEventName = ev.name;
  }

  await execute(
    `INSERT INTO leads (
      id, user_id, contact_id, lead_name, business_name, phone, email,
      required_service, business_requirements, estimated_value, lead_source,
      event_id, event_name, followup_date, status
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      userId,
      d.contact_id || null,
      d.lead_name,
      d.business_name || null,
      d.phone || null,
      d.email || null,
      d.required_service || null,
      d.business_requirements || null,
      d.estimated_value,
      d.lead_source,
      d.event_id || null,
      resolvedEventName,
      d.followup_date || null,
      d.status,
    ]
  );

  if (d.status === 'won') {
    await convertLeadToCustomer(userId, id);
  }

  const created = await queryOne(`SELECT * FROM leads WHERE id = ?`, [id]);
  emitToUser(userId, 'leads:changed', { action: 'created', lead: created });
  void logActivity({
    userId,
    entityType: 'lead',
    entityId: id,
    action: 'created',
    description: `Created lead "${d.lead_name}" (${d.required_service || 'General'})`,
  }).catch(() => {});
  res.status(201).json({ lead: created });
});

router.get('/:id', requireAuth, async (req: Request, res: Response) => {
  const userId = req.user!.id;
  const lead = await queryOne(`SELECT * FROM leads WHERE id = ? AND user_id = ?`, [String(req.params.id), userId]);
  if (!lead) {
    res.status(404).json({ error: 'Lead not found' });
    return;
  }
  const [notes, followups, quotations] = await Promise.all([
    queryAll(`SELECT * FROM notes WHERE user_id = ? AND entity_type = 'lead' AND entity_id = ? ORDER BY created_at DESC`, [userId, String(req.params.id)]),
    queryAll(`SELECT * FROM followups WHERE user_id = ? AND lead_id = ? ORDER BY followup_date DESC`, [userId, String(req.params.id)]),
    queryAll(`SELECT * FROM quotations WHERE user_id = ? AND lead_id = ? ORDER BY created_at DESC`, [userId, String(req.params.id)]),
  ]);
  res.json({ lead, notes, followups, quotations });
});

router.put('/:id', requireAuth, async (req: Request, res: Response) => {
  const userId = req.user!.id;
  const existing = await queryOne<{ id: string; status: string }>(`SELECT id, status FROM leads WHERE id = ? AND user_id = ?`, [String(req.params.id), userId]);
  if (!existing) {
    res.status(404).json({ error: 'Lead not found' });
    return;
  }
  const parsed = leadSchema.partial().safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.errors[0]?.message || 'Invalid lead update' });
    return;
  }
  const d = parsed.data;
  await execute(
    `UPDATE leads SET
      lead_name = COALESCE(?, lead_name),
      business_name = COALESCE(?, business_name),
      phone = COALESCE(?, phone),
      email = COALESCE(?, email),
      required_service = COALESCE(?, required_service),
      business_requirements = COALESCE(?, business_requirements),
      estimated_value = COALESCE(?, estimated_value),
      lead_source = COALESCE(?, lead_source),
      followup_date = COALESCE(?, followup_date),
      status = COALESCE(?, status),
      updated_at = datetime('now')
     WHERE id = ? AND user_id = ?`,
    [
      d.lead_name ?? null,
      d.business_name ?? null,
      d.phone ?? null,
      d.email ?? null,
      d.required_service ?? null,
      d.business_requirements ?? null,
      d.estimated_value ?? null,
      d.lead_source ?? null,
      d.followup_date ?? null,
      d.status ?? null,
      String(req.params.id),
      userId,
    ]
  );

  let customer = null;
  if (d.status === 'won' && existing.status !== 'won') {
    customer = await convertLeadToCustomer(userId, String(req.params.id));
  }

  const updated = await queryOne(`SELECT * FROM leads WHERE id = ?`, [String(req.params.id)]);
  emitToUser(userId, 'leads:changed', { action: 'updated', lead: updated });
  res.json({ lead: updated, customer });
});

router.post('/:id/notes', requireAuth, async (req: Request, res: Response) => {
  const content = String(req.body.content || '').trim();
  if (!content) {
    res.status(400).json({ error: 'Note content is required' });
    return;
  }
  const id = uuidv4();
  await execute(
    `INSERT INTO notes (id, user_id, entity_type, entity_id, content) VALUES (?, ?, 'lead', ?, ?)`,
    [id, req.user!.id, String(req.params.id), content]
  );
  const note = await queryOne(`SELECT * FROM notes WHERE id = ?`, [id]);
  res.status(201).json({ note });
});

router.delete('/:id', requireAuth, async (req: Request, res: Response) => {
  await execute(`DELETE FROM leads WHERE id = ? AND user_id = ?`, [String(req.params.id), req.user!.id]);
  emitToUser(req.user!.id, 'leads:changed', { action: 'deleted', id: String(req.params.id) });
  res.json({ message: 'Lead deleted' });
});

export default router;
