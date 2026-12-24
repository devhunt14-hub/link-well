import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { v4 as uuidv4 } from 'uuid';
import { execute, queryAll, queryOne } from '../db/client.js';
import { requireAuth } from '../middleware/auth.js';
import { emitToUser } from '../services/realtime.js';

const router = Router();

// Customers
router.get('/customers', requireAuth, async (req: Request, res: Response) => {
  const customers = await queryAll(
    `SELECT * FROM customers WHERE user_id = ? ORDER BY created_at DESC`,
    [req.user!.id]
  );
  res.json({ customers });
});

router.post('/customers', requireAuth, async (req: Request, res: Response) => {
  const schema = z.object({
    full_name: z.string().min(1),
    business_name: z.string().optional().nullable(),
    phone: z.string().optional().nullable(),
    email: z.string().optional().nullable(),
    billing_address: z.string().optional().nullable(),
    city: z.string().optional().nullable(),
    state: z.string().optional().nullable(),
    gstin: z.string().optional().nullable(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Valid customer name is required' });
    return;
  }
  const d = parsed.data;
  const id = uuidv4();
  await execute(
    `INSERT INTO customers (id, user_id, full_name, business_name, phone, email, billing_address, city, state, gstin)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [id, req.user!.id, d.full_name, d.business_name || null, d.phone || null, d.email || null, d.billing_address || null, d.city || null, d.state || null, d.gstin || null]
  );
  const customer = await queryOne(`SELECT * FROM customers WHERE id = ?`, [id]);
  emitToUser(req.user!.id, 'customers:changed', { action: 'created', customer });
  res.status(201).json({ customer });
});

router.get('/customers/:id', requireAuth, async (req: Request, res: Response) => {
  const userId = req.user!.id;
  const customer = await queryOne<{ contact_id: string | null; lead_id: string | null }>(
    `SELECT * FROM customers WHERE id = ? AND user_id = ?`,
    [String(req.params.id), userId]
  );
  if (!customer) {
    res.status(404).json({ error: 'Customer not found' });
    return;
  }
  const [quotations, invoices, tasks, meetings, notes] = await Promise.all([
    queryAll(`SELECT * FROM quotations WHERE user_id = ? AND customer_id = ? ORDER BY created_at DESC`, [userId, String(req.params.id)]),
    queryAll(`SELECT * FROM invoices WHERE user_id = ? AND customer_id = ? ORDER BY created_at DESC`, [userId, String(req.params.id)]),
    queryAll(`SELECT * FROM tasks WHERE user_id = ? AND customer_id = ? ORDER BY created_at DESC`, [userId, String(req.params.id)]),
    customer.contact_id
      ? queryAll(`SELECT * FROM meetings WHERE user_id = ? AND contact_id = ? ORDER BY scheduled_at DESC`, [userId, customer.contact_id])
      : Promise.resolve([]),
    queryAll(`SELECT * FROM notes WHERE user_id = ? AND entity_type = 'customer' AND entity_id = ? ORDER BY created_at DESC`, [userId, String(req.params.id)]),
  ]);

  res.json({ customer, quotations, invoices, tasks, meetings, notes });
});

router.delete('/customers/:id', requireAuth, async (req: Request, res: Response) => {
  const userId = req.user!.id;
  const customerId = String(req.params.id);
  await execute(`UPDATE leads SET converted_customer_id = NULL WHERE converted_customer_id = ? AND user_id = ?`, [customerId, userId]);
  await execute(`DELETE FROM customers WHERE id = ? AND user_id = ?`, [customerId, userId]);
  emitToUser(userId, 'customers:changed', { action: 'deleted', id: customerId });
  res.json({ message: 'Customer deleted' });
});

// Tasks
router.get('/tasks', requireAuth, async (req: Request, res: Response) => {
  const tasks = await queryAll(`SELECT * FROM tasks WHERE user_id = ? ORDER BY created_at DESC`, [req.user!.id]);
  res.json({ tasks });
});

router.post('/tasks', requireAuth, async (req: Request, res: Response) => {
  const schema = z.object({
    title: z.string().min(1),
    description: z.string().optional().nullable(),
    due_date: z.string().optional().nullable(),
    priority: z.enum(['low', 'medium', 'high']).default('medium'),
    status: z.enum(['todo', 'in_progress', 'done']).default('todo'),
    contact_id: z.string().optional().nullable(),
    lead_id: z.string().optional().nullable(),
    customer_id: z.string().optional().nullable(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Task title is required' });
    return;
  }
  const d = parsed.data;
  const id = uuidv4();
  await execute(
    `INSERT INTO tasks (id, user_id, contact_id, lead_id, customer_id, title, description, due_date, priority, status)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [id, req.user!.id, d.contact_id || null, d.lead_id || null, d.customer_id || null, d.title, d.description || null, d.due_date || null, d.priority, d.status]
  );
  const task = await queryOne(`SELECT * FROM tasks WHERE id = ?`, [id]);
  emitToUser(req.user!.id, 'tasks:changed', { action: 'created', task });
  res.status(201).json({ task });
});

router.put('/tasks/:id', requireAuth, async (req: Request, res: Response) => {
  const { title, description, due_date, priority, status } = req.body as Record<string, string>;
  await execute(
    `UPDATE tasks SET
      title = COALESCE(?, title),
      description = COALESCE(?, description),
      due_date = COALESCE(?, due_date),
      priority = COALESCE(?, priority),
      status = COALESCE(?, status),
      updated_at = datetime('now')
     WHERE id = ? AND user_id = ?`,
    [title ?? null, description ?? null, due_date ?? null, priority ?? null, status ?? null, String(req.params.id), req.user!.id]
  );
  const task = await queryOne(`SELECT * FROM tasks WHERE id = ?`, [String(req.params.id)]);
  emitToUser(req.user!.id, 'tasks:changed', { action: 'updated', task });
  res.json({ task });
});

router.delete('/tasks/:id', requireAuth, async (req: Request, res: Response) => {
  await execute(`DELETE FROM tasks WHERE id = ? AND user_id = ?`, [String(req.params.id), req.user!.id]);
  emitToUser(req.user!.id, 'tasks:changed', { action: 'deleted', id: String(req.params.id) });
  res.json({ message: 'Task deleted' });
});

export default router;
