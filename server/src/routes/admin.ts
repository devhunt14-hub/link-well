import { Router, Request, Response } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { execute, queryAll, queryOne } from '../db/client.js';
import { requireAdmin, requireAuth } from '../middleware/auth.js';
import { hashPassword } from '../utils/crypto.js';
import { provisionUserDefaults } from './auth.js';
import { ensureSiteSettingsTable, getSiteConfig } from './siteConfig.js';
import { getSocketServer } from '../services/realtime.js';

const router = Router();
router.use(requireAuth, requireAdmin);

const ENTITY_CONFIG: Record<
  string,
  { table: string; label: string; columns: string[]; required: string[]; titleCol: string }
> = {
  contacts: {
    table: 'contacts',
    label: 'Contacts',
    columns: ['user_id', 'full_name', 'phone', 'email', 'business_name', 'business_requirements', 'where_we_met', 'followup_date', 'meeting_notes', 'category'],
    required: ['user_id', 'full_name'],
    titleCol: 'full_name',
  },
  leads: {
    table: 'leads',
    label: 'Leads',
    columns: ['user_id', 'lead_name', 'business_name', 'phone', 'email', 'required_service', 'estimated_value', 'status', 'lead_source', 'followup_date'],
    required: ['user_id', 'lead_name'],
    titleCol: 'lead_name',
  },
  customers: {
    table: 'customers',
    label: 'Customers',
    columns: ['user_id', 'full_name', 'business_name', 'phone', 'email', 'city', 'state', 'gstin', 'total_revenue'],
    required: ['user_id', 'full_name'],
    titleCol: 'full_name',
  },
  events: {
    table: 'networking_events',
    label: 'Events',
    columns: ['user_id', 'name', 'event_type', 'event_date', 'location', 'organizer', 'description'],
    required: ['user_id', 'name', 'event_date'],
    titleCol: 'name',
  },
  meetings: {
    table: 'meetings',
    label: 'Meetings',
    columns: ['user_id', 'contact_name', 'business_name', 'purpose', 'meeting_type', 'meeting_date', 'meeting_time', 'location', 'status'],
    required: ['user_id', 'contact_name', 'purpose', 'meeting_date', 'meeting_time'],
    titleCol: 'contact_name',
  },
  followups: {
    table: 'followups',
    label: 'Follow-ups',
    columns: ['user_id', 'contact_name', 'purpose', 'followup_date', 'followup_time', 'notes', 'status'],
    required: ['user_id', 'contact_name', 'purpose', 'followup_date'],
    titleCol: 'contact_name',
  },
  tasks: {
    table: 'tasks',
    label: 'Tasks',
    columns: ['user_id', 'title', 'description', 'due_date', 'priority', 'status'],
    required: ['user_id', 'title'],
    titleCol: 'title',
  },
  products: {
    table: 'products_services',
    label: 'Catalogue',
    columns: ['user_id', 'name', 'description', 'sku', 'category', 'unit', 'default_price', 'tax_rate'],
    required: ['user_id', 'name'],
    titleCol: 'name',
  },
  quotations: {
    table: 'quotations',
    label: 'Quotations',
    columns: ['user_id', 'quotation_number', 'customer_name', 'business_name', 'quotation_date', 'valid_until', 'grand_total', 'status'],
    required: ['user_id', 'quotation_number', 'customer_name', 'quotation_date', 'valid_until'],
    titleCol: 'quotation_number',
  },
  invoices: {
    table: 'invoices',
    label: 'Invoices',
    columns: ['user_id', 'invoice_number', 'customer_name', 'business_name', 'invoice_date', 'due_date', 'grand_total', 'paid_amount', 'balance_due', 'status'],
    required: ['user_id', 'invoice_number', 'customer_name', 'invoice_date', 'due_date'],
    titleCol: 'invoice_number',
  },
  notifications: {
    table: 'notifications',
    label: 'Notifications',
    columns: ['user_id', 'type', 'title', 'message', 'is_read'],
    required: ['user_id', 'type', 'title', 'message'],
    titleCol: 'title',
  },
};

router.get('/overview', async (_req: Request, res: Response) => {
  const [totalUsers, verifiedUsers, activeUsers, suspendedUsers, totalContacts, totalLeads, totalQuotations, totalInvoices, totalEvents, plans] = await Promise.all([
    queryOne<{ cnt: number }>(`SELECT COUNT(*) as cnt FROM users`),
    queryOne<{ cnt: number }>(`SELECT COUNT(*) as cnt FROM users WHERE is_verified = 1`),
    queryOne<{ cnt: number }>(`SELECT COUNT(*) as cnt FROM users WHERE is_active = 1 AND is_suspended = 0`),
    queryOne<{ cnt: number }>(`SELECT COUNT(*) as cnt FROM users WHERE is_suspended = 1`),
    queryOne<{ cnt: number }>(`SELECT COUNT(*) as cnt FROM contacts`),
    queryOne<{ cnt: number }>(`SELECT COUNT(*) as cnt FROM leads`),
    queryOne<{ cnt: number }>(`SELECT COUNT(*) as cnt FROM quotations`),
    queryOne<{ cnt: number }>(`SELECT COUNT(*) as cnt FROM invoices`),
    queryOne<{ cnt: number }>(`SELECT COUNT(*) as cnt FROM networking_events`),
    queryAll(`SELECT * FROM subscription_plans ORDER BY price_monthly ASC`),
  ]);

  res.json({
    stats: {
      totalUsers: Number(totalUsers?.cnt ?? 0),
      verifiedUsers: Number(verifiedUsers?.cnt ?? 0),
      activeUsers: Number(activeUsers?.cnt ?? 0),
      suspendedUsers: Number(suspendedUsers?.cnt ?? 0),
      totalContacts: Number(totalContacts?.cnt ?? 0),
      totalLeads: Number(totalLeads?.cnt ?? 0),
      totalQuotations: Number(totalQuotations?.cnt ?? 0),
      totalInvoices: Number(totalInvoices?.cnt ?? 0),
      totalEvents: Number(totalEvents?.cnt ?? 0),
    },
    plans,
    entities: Object.entries(ENTITY_CONFIG).map(([key, cfg]) => ({
      key,
      label: cfg.label,
      columns: cfg.columns,
      required: cfg.required,
      titleCol: cfg.titleCol,
    })),
    system: {
      uptimeSeconds: Math.round(process.uptime()),
      nodeVersion: process.version,
      memoryMb: Math.round(process.memoryUsage().rss / 1024 / 1024),
    },
  });
});

// Users CRUD
router.get('/users', async (_req: Request, res: Response) => {
  const users = await queryAll(
    `SELECT u.id, u.full_name, u.email, u.username, u.user_code, u.mobile, u.role, u.is_verified, u.is_active, u.is_suspended, u.last_login_at, u.created_at,
            sp.name as plan_name, s.status as subscription_status, COALESCE(s.plan_id, 'plan_free') as plan_id
     FROM users u
     LEFT JOIN subscriptions s ON s.user_id = u.id
     LEFT JOIN subscription_plans sp ON sp.id = s.plan_id
     ORDER BY u.created_at DESC`
  );
  res.json({ users });
});

router.get('/users-with-data', async (_req: Request, res: Response) => {
  const [
    users,
    userProfiles,
    businessProfiles,
    publicProfiles,
    contacts,
    events,
    meetings,
    followups,
    leads,
    customers,
    tasks,
    products,
    quotations,
    invoices,
    notifications,
  ] = await Promise.all([
    queryAll<any>(
      `SELECT u.id, u.full_name, u.email, u.username, u.user_code, u.mobile, u.role, u.is_verified, u.is_active, u.is_suspended, u.onboarding_completed, u.last_login_at, u.created_at,
              sp.name as plan_name, s.status as subscription_status, COALESCE(s.plan_id, 'plan_free') as plan_id
       FROM users u
       LEFT JOIN subscriptions s ON s.user_id = u.id
       LEFT JOIN subscription_plans sp ON sp.id = s.plan_id
       ORDER BY u.created_at DESC`
    ),
    queryAll<any>(`SELECT * FROM user_profiles`),
    queryAll<any>(`SELECT * FROM business_profiles`),
    queryAll<any>(`SELECT * FROM public_profiles`),
    queryAll<any>(`SELECT * FROM contacts`),
    queryAll<any>(`SELECT * FROM networking_events`),
    queryAll<any>(`SELECT * FROM meetings`),
    queryAll<any>(`SELECT * FROM followups`),
    queryAll<any>(`SELECT * FROM leads`),
    queryAll<any>(`SELECT * FROM customers`),
    queryAll<any>(`SELECT * FROM tasks`),
    queryAll<any>(`SELECT * FROM products_services`),
    queryAll<any>(`SELECT * FROM quotations`),
    queryAll<any>(`SELECT * FROM invoices`),
    queryAll<any>(`SELECT * FROM notifications`),
  ]);

  const groupByUser = (rows: any[]) => {
    const map = new Map<string, any[]>();
    for (const r of rows) {
      const list = map.get(r.user_id) || [];
      list.push(r);
      map.set(r.user_id, list);
    }
    return map;
  };

  const singleByUser = (rows: any[]) => {
    const map = new Map<string, any>();
    for (const r of rows) map.set(r.user_id, r);
    return map;
  };

  const upMap = singleByUser(userProfiles);
  const bpMap = singleByUser(businessProfiles);
  const ppMap = singleByUser(publicProfiles);
  const cMap = groupByUser(contacts);
  const eMap = groupByUser(events);
  const mMap = groupByUser(meetings);
  const fMap = groupByUser(followups);
  const lMap = groupByUser(leads);
  const cuMap = groupByUser(customers);
  const tMap = groupByUser(tasks);
  const pMap = groupByUser(products);
  const qMap = groupByUser(quotations);
  const iMap = groupByUser(invoices);
  const nMap = groupByUser(notifications);

  const enriched = users.map((u) => ({
    ...u,
    userProfile: upMap.get(u.id) || null,
    businessProfile: bpMap.get(u.id) || null,
    publicProfile: ppMap.get(u.id) || null,
    data: {
      contacts: cMap.get(u.id) || [],
      events: eMap.get(u.id) || [],
      meetings: mMap.get(u.id) || [],
      followups: fMap.get(u.id) || [],
      leads: lMap.get(u.id) || [],
      customers: cuMap.get(u.id) || [],
      tasks: tMap.get(u.id) || [],
      products: pMap.get(u.id) || [],
      quotations: qMap.get(u.id) || [],
      invoices: iMap.get(u.id) || [],
      notifications: nMap.get(u.id) || [],
    },
  }));

  res.json({ users: enriched, totalUsers: enriched.length });
});

router.post('/users', async (req: Request, res: Response) => {
  const { full_name, email, username, mobile, password, role, plan_id } = req.body as Record<string, string>;
  if (!full_name || !email || !password) {
    res.status(400).json({ error: 'Full name, email, and password are required' });
    return;
  }
  const cleanEmail = email.toLowerCase().trim();
  const cleanUsername = (username || full_name.toLowerCase().replace(/[^a-z0-9]+/g, '_')).toLowerCase().replace(/[^a-z0-9_]/g, '');
  const exists = await queryOne(`SELECT id FROM users WHERE email = ? OR username = ?`, [cleanEmail, cleanUsername]);
  if (exists) {
    res.status(409).json({ error: 'Email or username already exists' });
    return;
  }

  const id = uuidv4();
  const userCode = `LW-${id.replace(/-/g, '').slice(0, 6).toUpperCase()}`;
  const hash = await hashPassword(password);
  await execute(
    `INSERT INTO users (id, full_name, email, username, user_code, mobile, password_hash, role, is_verified, onboarding_completed)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, 1)`,
    [id, full_name, cleanEmail, cleanUsername, userCode, mobile || null, hash, role === 'admin' ? 'admin' : 'user']
  );
  await provisionUserDefaults(id, full_name, cleanEmail);
  if (plan_id) {
    await execute(`UPDATE subscriptions SET plan_id = ? WHERE user_id = ?`, [plan_id, id]);
  }
  res.status(201).json({ message: 'User created', id });
});

router.put('/users/:id', async (req: Request, res: Response) => {
  const id = String(req.params.id);
  const { full_name, email, username, mobile, role, is_verified, is_suspended, password, plan_id } = req.body as Record<string, any>;

  await execute(
    `UPDATE users SET
      full_name = COALESCE(?, full_name),
      email = COALESCE(?, email),
      username = COALESCE(?, username),
      mobile = COALESCE(?, mobile),
      role = COALESCE(?, role),
      is_verified = COALESCE(?, is_verified),
      is_suspended = COALESCE(?, is_suspended),
      updated_at = datetime('now')
     WHERE id = ?`,
    [
      full_name ?? null,
      email ? String(email).toLowerCase().trim() : null,
      username ? String(username).toLowerCase().replace(/[^a-z0-9_]/g, '') : null,
      mobile ?? null,
      role ?? null,
      is_verified !== undefined ? (is_verified ? 1 : 0) : null,
      is_suspended !== undefined ? (is_suspended ? 1 : 0) : null,
      id,
    ]
  );

  if (password && String(password).length >= 6) {
    const hash = await hashPassword(String(password));
    await execute(`UPDATE users SET password_hash = ? WHERE id = ?`, [hash, id]);
  }

  if (plan_id) {
    await execute(`UPDATE subscriptions SET plan_id = ? WHERE user_id = ?`, [plan_id, id]);
  }

  res.json({ message: 'User updated' });
});

router.delete('/users/:id', async (req: Request, res: Response) => {
  const id = String(req.params.id);
  if (id === req.user!.id) {
    res.status(400).json({ error: 'Cannot delete your own active admin account' });
    return;
  }
  await execute(`DELETE FROM users WHERE id = ?`, [id]);
  res.json({ message: 'User deleted' });
});

router.post('/users/:id/suspend', async (req: Request, res: Response) => {
  const { suspended } = req.body as { suspended: boolean };
  await execute(`UPDATE users SET is_suspended = ?, updated_at = datetime('now') WHERE id = ?`, [suspended ? 1 : 0, String(req.params.id)]);
  res.json({ message: suspended ? 'User suspended' : 'User reactivated' });
});

router.post('/users/:id/plan', async (req: Request, res: Response) => {
  const { planId } = req.body as { planId: string };
  await execute(`UPDATE subscriptions SET plan_id = ? WHERE user_id = ?`, [planId, String(req.params.id)]);
  res.json({ message: 'Subscription plan updated' });
});

// Subscription Plans CRUD
router.post('/plans', async (req: Request, res: Response) => {
  const { name, price_monthly, price_yearly, max_contacts, max_quotations, ai_enabled } = req.body as Record<string, any>;
  if (!name) {
    res.status(400).json({ error: 'Plan name is required' });
    return;
  }
  const id = `plan_${uuidv4().slice(0, 8)}`;
  await execute(
    `INSERT INTO subscription_plans (id, name, price_monthly, price_yearly, max_contacts, max_quotations, ai_enabled, features_json)
     VALUES (?, ?, ?, ?, ?, ?, ?, '[]')`,
    [id, name, Number(price_monthly || 0), Number(price_yearly || 0), Number(max_contacts || 100), Number(max_quotations || 20), ai_enabled ? 1 : 0]
  );
  res.status(201).json({ message: 'Plan created', id });
});

router.put('/plans/:id', async (req: Request, res: Response) => {
  const { name, price_monthly, price_yearly, max_contacts, max_quotations, ai_enabled } = req.body as Record<string, any>;
  await execute(
    `UPDATE subscription_plans SET
      name = COALESCE(?, name),
      price_monthly = COALESCE(?, price_monthly),
      price_yearly = COALESCE(?, price_yearly),
      max_contacts = COALESCE(?, max_contacts),
      max_quotations = COALESCE(?, max_quotations),
      ai_enabled = COALESCE(?, ai_enabled)
     WHERE id = ?`,
    [
      name ?? null,
      price_monthly !== undefined ? Number(price_monthly) : null,
      price_yearly !== undefined ? Number(price_yearly) : null,
      max_contacts !== undefined ? Number(max_contacts) : null,
      max_quotations !== undefined ? Number(max_quotations) : null,
      ai_enabled !== undefined ? (ai_enabled ? 1 : 0) : null,
      String(req.params.id),
    ]
  );
  res.json({ message: 'Plan updated' });
});

router.delete('/plans/:id', async (req: Request, res: Response) => {
  await execute(`DELETE FROM subscription_plans WHERE id = ?`, [String(req.params.id)]);
  res.json({ message: 'Plan deleted' });
});

// Generic Website Entity CRUD (Admin can manage everything)
router.get('/records/:entity', async (req: Request, res: Response) => {
  const cfg = ENTITY_CONFIG[String(req.params.entity)];
  if (!cfg) {
    res.status(404).json({ error: 'Unknown entity' });
    return;
  }
  const rows = await queryAll(
    `SELECT t.*, u.email as owner_email, u.username as owner_username
     FROM ${cfg.table} t
     LEFT JOIN users u ON u.id = t.user_id
     ORDER BY t.rowid DESC LIMIT 200`
  );
  res.json({ records: rows, config: cfg });
});

router.post('/records/:entity', async (req: Request, res: Response) => {
  const cfg = ENTITY_CONFIG[String(req.params.entity)];
  if (!cfg) {
    res.status(404).json({ error: 'Unknown entity' });
    return;
  }
  const body = { ...req.body } as Record<string, any>;
  if (!body.user_id) body.user_id = req.user!.id;

  // Auto-fill extra required DB columns for quotations/invoices/meetings if created from generic CRUD
  if (cfg.table === 'meetings' && !body.scheduled_at && body.meeting_date && body.meeting_time) {
    body.scheduled_at = `${body.meeting_date}T${body.meeting_time}:00.000Z`;
  }
  if (cfg.table === 'quotations') {
    if (!body.base_number) body.base_number = body.quotation_number;
    if (!body.share_token) body.share_token = `qt_${uuidv4().slice(0, 12)}`;
  }

  const presentCols = Object.keys(body).filter((k) => cfg.columns.includes(k) || k === 'scheduled_at' || k === 'base_number' || k === 'share_token');
  for (const reqCol of cfg.required) {
    if (!body[reqCol]) {
      res.status(400).json({ error: `${reqCol} is required` });
      return;
    }
  }

  const id = uuidv4();
  const cols = ['id', ...presentCols];
  const placeholders = cols.map(() => '?').join(', ');
  const values = [id, ...presentCols.map((c) => body[c] ?? null)];

  await execute(`INSERT INTO ${cfg.table} (${cols.join(', ')}) VALUES (${placeholders})`, values);
  const created = await queryOne(`SELECT * FROM ${cfg.table} WHERE id = ?`, [id]);
  res.status(201).json({ record: created });
});

router.put('/records/:entity/:id', async (req: Request, res: Response) => {
  const cfg = ENTITY_CONFIG[String(req.params.entity)];
  if (!cfg) {
    res.status(404).json({ error: 'Unknown entity' });
    return;
  }
  const body = req.body as Record<string, any>;
  const updates = Object.keys(body).filter((k) => cfg.columns.includes(k));
  if (updates.length === 0) {
    res.status(400).json({ error: 'No valid fields to update' });
    return;
  }
  const setSql = updates.map((c) => `${c} = ?`).join(', ');
  const values = [...updates.map((c) => body[c] ?? null), String(req.params.id)];
  await execute(`UPDATE ${cfg.table} SET ${setSql} WHERE id = ?`, values);
  const updated = await queryOne(`SELECT * FROM ${cfg.table} WHERE id = ?`, [String(req.params.id)]);
  res.json({ record: updated });
});

router.delete('/records/:entity/:id', async (req: Request, res: Response) => {
  const cfg = ENTITY_CONFIG[String(req.params.entity)];
  if (!cfg) {
    res.status(404).json({ error: 'Unknown entity' });
    return;
  }
  await execute(`DELETE FROM ${cfg.table} WHERE id = ?`, [String(req.params.id)]);
  res.json({ message: 'Record deleted' });
});

// Site Content, Branding & Logos CMS
router.get('/site-config', async (_req: Request, res: Response) => {
  const config = await getSiteConfig();
  res.json({ config });
});

router.put('/site-config', async (req: Request, res: Response) => {
  await ensureSiteSettingsTable();
  const { updates } = (req.body || {}) as { updates?: Record<string, string> };
  if (!updates || typeof updates !== 'object') {
    res.status(400).json({ error: 'updates object is required' });
    return;
  }

  for (const [key, val] of Object.entries(updates)) {
    if (typeof val !== 'string') continue;
    await execute(
      `INSERT INTO site_settings (key, value, updated_at)
       VALUES (?, ?, datetime('now'))
       ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')`,
      [key, val]
    );
  }

  const config = await getSiteConfig();
  getSocketServer()?.emit('site-config:changed', { config });
  res.json({ config, message: 'Site content & branding updated' });
});

router.post('/site-config/reset', async (_req: Request, res: Response) => {
  await ensureSiteSettingsTable();
  await execute(`DELETE FROM site_settings`);
  const config = await getSiteConfig();
  getSocketServer()?.emit('site-config:changed', { config });
  res.json({ config, message: 'Site content reset to defaults' });
});

// Logged-in Admin self-account update (reset own username, password, email, full name)
router.put('/account', async (req: Request, res: Response) => {
  const adminId = req.user!.id;
  const { full_name, email, username, password } = req.body as Record<string, string>;

  if (username) {
    const cleanUser = username.toLowerCase().trim().replace(/[^a-z0-9_]/g, '');
    if (cleanUser.length < 3) {
      res.status(400).json({ error: 'Username must be at least 3 characters' });
      return;
    }
    const taken = await queryOne(`SELECT id FROM users WHERE lower(username) = ? AND id != ?`, [cleanUser, adminId]);
    if (taken) {
      res.status(409).json({ error: 'That username is already taken' });
      return;
    }
    await execute(`UPDATE users SET username = ?, updated_at = datetime('now') WHERE id = ?`, [cleanUser, adminId]);
  }

  if (email) {
    const cleanEmail = email.toLowerCase().trim();
    const taken = await queryOne(`SELECT id FROM users WHERE lower(email) = ? AND id != ?`, [cleanEmail, adminId]);
    if (taken) {
      res.status(409).json({ error: 'That email is already in use' });
      return;
    }
    await execute(`UPDATE users SET email = ?, updated_at = datetime('now') WHERE id = ?`, [cleanEmail, adminId]);
  }

  if (full_name && full_name.trim().length >= 2) {
    await execute(`UPDATE users SET full_name = ?, updated_at = datetime('now') WHERE id = ?`, [full_name.trim(), adminId]);
  }

  if (password && password.length > 0) {
    if (password.length < 6) {
      res.status(400).json({ error: 'Password must be at least 6 characters' });
      return;
    }
    const hash = await hashPassword(password);
    await execute(`UPDATE users SET password_hash = ?, updated_at = datetime('now') WHERE id = ?`, [hash, adminId]);
  }

  const updated = await queryOne(
    `SELECT id, full_name, email, username, user_code, role, is_verified, onboarding_completed FROM users WHERE id = ?`,
    [adminId]
  );
  res.json({ message: 'Admin credentials updated successfully', user: updated });
});

export default router;
