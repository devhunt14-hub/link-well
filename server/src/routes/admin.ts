import { Router, Request, Response } from 'express';
import rateLimit from 'express-rate-limit';
import multer from 'multer';
import { z } from 'zod';
import { v4 as uuidv4 } from 'uuid';
import { execute, queryAll, queryOne } from '../db/client.js';
import { invalidateAuthUserCache, requireAdmin, requireAuth } from '../middleware/auth.js';
import { hashPassword } from '../utils/crypto.js';
import { provisionUserDefaults } from './auth.js';
import { ensureSiteSettingsTable, getSiteConfig } from './siteConfig.js';
import { disconnectUserSockets, getSocketServer } from '../services/realtime.js';
import { sendGenericEmail } from '../services/email.js';

const router = Router();
router.use(requireAuth, requireAdmin);

const logoUploadRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  validate: { xForwardedForHeader: false },
  message: { error: 'Too many logo upload requests. Please try again shortly.' },
});

const ALLOWED_LOGO_MIMES = new Set(['image/png', 'image/jpeg', 'image/svg+xml', 'image/webp']);
const logoUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 1 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (!ALLOWED_LOGO_MIMES.has(file.mimetype)) {
      cb(new Error('Only PNG, JPG, SVG, or WebP logos are allowed.'));
      return;
    }
    cb(null, true);
  },
});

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

function sanitizeText(val: string): string {
  return val
    .replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?>[\s\S]*?<\/style>/gi, '')
    .replace(/on\w+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/javascript:/gi, '')
    .replace(/<[^>]+>/g, '');
}

function getClientIp(req: Request): string {
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string') return fwd.split(',')[0].trim();
  return req.ip || req.socket?.remoteAddress || '';
}

async function writeAuditLog(
  req: Request,
  action: string,
  opts: { targetUserId?: string | null; complaintId?: string | null; details?: Record<string, unknown> } = {}
) {
  try {
    await execute(
      `INSERT INTO admin_audit_logs (id, admin_id, action, target_user_id, complaint_id, details, ip)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        uuidv4(),
        req.user!.id,
        action,
        opts.targetUserId || null,
        opts.complaintId || null,
        opts.details ? JSON.stringify(opts.details) : null,
        getClientIp(req),
      ]
    );
  } catch (err) {
    console.error('Audit log error:', err);
  }
}

async function countActiveAdmins(): Promise<number> {
  const row = await queryOne<{ cnt: number }>(
    `SELECT COUNT(*) as cnt FROM users WHERE role = 'admin' AND is_active = 1 AND is_suspended = 0 AND deleted_at IS NULL`
  );
  return Number(row?.cnt ?? 0);
}

// 1. OVERVIEW
router.get('/overview', async (_req: Request, res: Response) => {
  const [
    totalUsers,
    verifiedUsers,
    activeUsers,
    suspendedUsers,
    unverifiedOld,
    openComplaints,
    totalContacts,
    totalLeads,
    totalQuotations,
    totalInvoices,
    totalEvents,
    plans,
    usersByPlan,
    activityTrend,
    recentSignups,
    recentAuditLogs,
  ] = await Promise.all([
    queryOne<{ cnt: number }>(`SELECT COUNT(*) as cnt FROM users WHERE deleted_at IS NULL AND role != 'admin'`),
    queryOne<{ cnt: number }>(`SELECT COUNT(*) as cnt FROM users WHERE is_verified = 1 AND deleted_at IS NULL AND role != 'admin'`),
    queryOne<{ cnt: number }>(`SELECT COUNT(*) as cnt FROM users WHERE is_active = 1 AND is_suspended = 0 AND deleted_at IS NULL AND role != 'admin'`),
    queryOne<{ cnt: number }>(`SELECT COUNT(*) as cnt FROM users WHERE is_suspended = 1 AND deleted_at IS NULL AND role != 'admin'`),
    queryOne<{ cnt: number }>(`SELECT COUNT(*) as cnt FROM users WHERE is_verified = 0 AND deleted_at IS NULL AND role != 'admin' AND created_at <= datetime('now', '-7 days')`),
    queryOne<{ cnt: number }>(`SELECT COUNT(*) as cnt FROM complaints WHERE status IN ('open', 'under_review')`),
    queryOne<{ cnt: number }>(`SELECT COUNT(*) as cnt FROM contacts`),
    queryOne<{ cnt: number }>(`SELECT COUNT(*) as cnt FROM leads`),
    queryOne<{ cnt: number }>(`SELECT COUNT(*) as cnt FROM quotations`),
    queryOne<{ cnt: number }>(`SELECT COUNT(*) as cnt FROM invoices`),
    queryOne<{ cnt: number }>(`SELECT COUNT(*) as cnt FROM networking_events`),
    queryAll(`SELECT * FROM subscription_plans ORDER BY price_monthly ASC`),
    queryAll(
      `SELECT COALESCE(sp.name, 'Free') as name, COUNT(u.id) as value
       FROM users u
       LEFT JOIN subscriptions s ON s.user_id = u.id
       LEFT JOIN subscription_plans sp ON sp.id = s.plan_id
       WHERE u.deleted_at IS NULL
       GROUP BY COALESCE(sp.name, 'Free')`
    ),
    queryAll(
      `SELECT substr(created_at, 1, 10) as day, COUNT(*) as count
       FROM activity_logs
       WHERE created_at >= datetime('now', '-14 days')
       GROUP BY substr(created_at, 1, 10)
       ORDER BY day ASC`
    ),
    queryAll(
      `SELECT u.id, u.full_name, u.email, u.username, u.role, u.is_verified, u.is_suspended, u.created_at,
              COALESCE(sp.name, 'Free') as plan_name
       FROM users u
       LEFT JOIN subscriptions s ON s.user_id = u.id
       LEFT JOIN subscription_plans sp ON sp.id = s.plan_id
       WHERE u.deleted_at IS NULL AND u.role != 'admin'
       ORDER BY u.created_at DESC
       LIMIT 8`
    ),
    queryAll(
      `SELECT a.id, a.action, a.target_user_id, a.complaint_id, a.details, a.created_at,
              adm.full_name as admin_name, adm.username as admin_username,
              tu.full_name as target_name
       FROM admin_audit_logs a
       LEFT JOIN users adm ON adm.id = a.admin_id
       LEFT JOIN users tu ON tu.id = a.target_user_id
       ORDER BY a.created_at DESC
       LIMIT 10`
    ),
  ]);

  res.json({
    stats: {
      totalUsers: Number(totalUsers?.cnt ?? 0),
      verifiedUsers: Number(verifiedUsers?.cnt ?? 0),
      activeUsers: Number(activeUsers?.cnt ?? 0),
      suspendedUsers: Number(suspendedUsers?.cnt ?? 0),
      unverifiedOld: Number(unverifiedOld?.cnt ?? 0),
      openComplaints: Number(openComplaints?.cnt ?? 0),
      totalContacts: Number(totalContacts?.cnt ?? 0),
      totalLeads: Number(totalLeads?.cnt ?? 0),
      totalQuotations: Number(totalQuotations?.cnt ?? 0),
      totalInvoices: Number(totalInvoices?.cnt ?? 0),
      totalEvents: Number(totalEvents?.cnt ?? 0),
    },
    plans,
    usersByPlan,
    activityTrend,
    recentSignups,
    recentAuditLogs,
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

// Monthly signups chart
router.get('/stats/signups', async (req: Request, res: Response) => {
  const parsed = z.coerce.number().int().min(1).max(36).safeParse(req.query.months ?? 12);
  const months = parsed.success ? parsed.data : 12;

  const rows = await queryAll<{ month: string; count: number }>(
    `SELECT substr(created_at, 1, 7) as month, COUNT(*) as count
     FROM users
     WHERE deleted_at IS NULL AND created_at >= datetime('now', ?)
     GROUP BY substr(created_at, 1, 7)
     ORDER BY month ASC`,
    [`-${months} months`]
  );

  // Fill missing months with 0
  const map = new Map(rows.map((r) => [r.month, Number(r.count)]));
  const series: { month: string; count: number }[] = [];
  const now = new Date();
  for (let i = months - 1; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    series.push({ month: key, count: map.get(key) || 0 });
  }

  res.json({ months, series });
});

// 2. ORGANIZATIONS (business_profiles joined with owner & plan)
router.get('/organizations', async (req: Request, res: Response) => {
  const search = String(req.query.search || '').trim().toLowerCase();
  const plan = String(req.query.plan || '').trim();
  const status = String(req.query.status || '').trim();
  const page = Math.max(1, Number(req.query.page || 1));
  const limit = Math.min(100, Math.max(1, Number(req.query.limit || 20)));
  const offset = (page - 1) * limit;

  const where: string[] = ['u.deleted_at IS NULL'];
  const params: any[] = [];

  if (search) {
    where.push(`(lower(COALESCE(bp.business_name, '')) LIKE ? OR lower(u.full_name) LIKE ? OR lower(u.email) LIKE ?)`);
    const like = `%${search}%`;
    params.push(like, like, like);
  }
  if (plan && plan !== 'all') {
    where.push(`COALESCE(s.plan_id, 'plan_free') = ?`);
    params.push(plan);
  }
  if (status === 'active') {
    where.push(`u.is_suspended = 0 AND u.is_active = 1`);
  } else if (status === 'suspended') {
    where.push(`u.is_suspended = 1`);
  }

  const whereSql = where.join(' AND ');
  const countRow = await queryOne<{ cnt: number }>(
    `SELECT COUNT(*) as cnt
     FROM business_profiles bp
     JOIN users u ON u.id = bp.user_id
     LEFT JOIN subscriptions s ON s.user_id = u.id
     WHERE ${whereSql}`,
    params
  );

  const organizations = await queryAll(
    `SELECT bp.id, bp.user_id, bp.business_name, bp.business_category, bp.city, bp.state, bp.created_at,
            u.full_name as owner_name, u.email as owner_email, u.username as owner_username,
            u.is_suspended, u.is_active,
            COALESCE(s.plan_id, 'plan_free') as plan_id, COALESCE(sp.name, 'Free') as plan_name,
            (SELECT COUNT(*) FROM contacts c WHERE c.user_id = u.id) as contacts_count
     FROM business_profiles bp
     JOIN users u ON u.id = bp.user_id
     LEFT JOIN subscriptions s ON s.user_id = u.id
     LEFT JOIN subscription_plans sp ON sp.id = s.plan_id
     WHERE ${whereSql}
     ORDER BY bp.created_at DESC
     LIMIT ? OFFSET ?`,
    [...params, limit, offset]
  );

  const total = Number(countRow?.cnt ?? 0);
  res.json({ organizations, total, page, limit, totalPages: Math.max(1, Math.ceil(total / limit)) });
});

// 3. USERS CRUD (Paginated + Filtered + Sorted, backward-compatible { users })
const createUserSchema = z.object({
  full_name: z.string().min(2).max(120),
  email: z.string().email().max(200),
  username: z.string().max(60).optional(),
  mobile: z.string().max(30).optional().nullable(),
  password: z.string().min(6).max(100),
  role: z.enum(['user', 'admin']).default('user'),
  plan_id: z.string().optional(),
});

const updateUserSchema = z.object({
  full_name: z.string().min(2).max(120).optional(),
  email: z.string().email().max(200).optional(),
  username: z.string().max(60).optional(),
  mobile: z.string().max(30).optional().nullable(),
  role: z.enum(['user', 'admin']).optional(),
  is_verified: z.boolean().or(z.number()).optional(),
  is_suspended: z.boolean().or(z.number()).optional(),
  password: z.string().min(6).max(100).optional(),
  plan_id: z.string().optional(),
});

const SORT_COLUMNS: Record<string, string> = {
  created_at: 'u.created_at',
  full_name: 'u.full_name',
  email: 'u.email',
  last_login_at: 'u.last_login_at',
};

router.get('/users', async (req: Request, res: Response) => {
  const search = String(req.query.search || '').trim().toLowerCase();
  const role = String(req.query.role || '').trim();
  const plan = String(req.query.plan || '').trim();
  const verified = String(req.query.verified || '').trim();
  const active = String(req.query.active || '').trim();
  const suspended = String(req.query.suspended || '').trim();
  const sortKey = String(req.query.sort || 'created_at');
  const order = String(req.query.order || 'desc').toLowerCase() === 'asc' ? 'ASC' : 'DESC';
  const hasPagination = req.query.page !== undefined || req.query.limit !== undefined;
  const page = Math.max(1, Number(req.query.page || 1));
  const limit = hasPagination ? Math.min(100, Math.max(1, Number(req.query.limit || 20))) : 500;
  const offset = (page - 1) * limit;

  const where: string[] = ['u.deleted_at IS NULL'];
  const params: any[] = [];

  if (search) {
    const like = `%${search}%`;
    where.push(
      `(lower(u.full_name) LIKE ? OR lower(u.email) LIKE ? OR lower(COALESCE(u.username, '')) LIKE ? OR lower(COALESCE(u.user_code, '')) LIKE ? OR lower(COALESCE(u.mobile, '')) LIKE ?)`
    );
    params.push(like, like, like, like, like);
  }
  if (role === 'admin') {
    where.push(`u.role = 'admin'`);
  } else {
    where.push(`u.role != 'admin'`);
  }
  if (plan && plan !== 'all') {
    where.push(`COALESCE(s.plan_id, 'plan_free') = ?`);
    params.push(plan);
  }
  if (verified === '1' || verified === 'true') where.push(`u.is_verified = 1`);
  if (verified === '0' || verified === 'false') where.push(`u.is_verified = 0`);
  if (active === '1' || active === 'true') where.push(`u.is_active = 1`);
  if (active === '0' || active === 'false') where.push(`u.is_active = 0`);
  if (suspended === '1' || suspended === 'true') where.push(`u.is_suspended = 1`);
  if (suspended === '0' || suspended === 'false') where.push(`u.is_suspended = 0`);

  const whereSql = where.join(' AND ');
  const orderCol = SORT_COLUMNS[sortKey] || 'u.created_at';

  const countRow = await queryOne<{ cnt: number }>(
    `SELECT COUNT(*) as cnt FROM users u LEFT JOIN subscriptions s ON s.user_id = u.id WHERE ${whereSql}`,
    params
  );

  const users = await queryAll(
    `SELECT u.id, u.full_name, u.email, u.username, u.user_code, u.mobile, u.role, u.is_verified, u.is_active, u.is_suspended,
            u.suspended_reason, u.suspended_at, u.suspended_until, u.last_login_at, u.last_seen_at, u.created_at,
            up.avatar_url,
            COALESCE(sp.name, 'Free') as plan_name, s.status as subscription_status, COALESCE(s.plan_id, 'plan_free') as plan_id,
            (SELECT COUNT(*) FROM complaints c WHERE c.reported_user_id = u.id AND c.status IN ('open', 'under_review')) as open_complaints_count
     FROM users u
     LEFT JOIN user_profiles up ON up.user_id = u.id
     LEFT JOIN subscriptions s ON s.user_id = u.id
     LEFT JOIN subscription_plans sp ON sp.id = s.plan_id
     WHERE ${whereSql}
     ORDER BY ${orderCol} ${order}
     LIMIT ? OFFSET ?`,
    [...params, limit, offset]
  );

  const total = Number(countRow?.cnt ?? 0);
  res.json({ users, total, page, limit, totalPages: Math.max(1, Math.ceil(total / limit)) });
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
      `SELECT u.id, u.full_name, u.email, u.username, u.user_code, u.mobile, u.role, u.is_verified, u.is_active, u.is_suspended,
              u.onboarding_completed, u.last_login_at, u.created_at,
              sp.name as plan_name, s.status as subscription_status, COALESCE(s.plan_id, 'plan_free') as plan_id
       FROM users u
       LEFT JOIN subscriptions s ON s.user_id = u.id
       LEFT JOIN subscription_plans sp ON sp.id = s.plan_id
       WHERE u.deleted_at IS NULL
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

// Full User Detail
router.get('/users/:id', async (req: Request, res: Response) => {
  const id = String(req.params.id);
  const user = await queryOne<any>(
    `SELECT u.id, u.full_name, u.email, u.username, u.user_code, u.mobile, u.role,
            u.is_verified, u.is_active, u.is_suspended, u.suspended_reason, u.suspended_at, u.suspended_until,
            u.deleted_at, u.onboarding_completed, u.is_online, u.last_seen_at, u.last_login_at, u.created_at, u.updated_at,
            COALESCE(sp.name, 'Free') as plan_name, s.status as subscription_status, COALESCE(s.plan_id, 'plan_free') as plan_id
     FROM users u
     LEFT JOIN subscriptions s ON s.user_id = u.id
     LEFT JOIN subscription_plans sp ON sp.id = s.plan_id
     WHERE u.id = ?`,
    [id]
  );

  if (!user) {
    res.status(404).json({ error: 'User not found' });
    return;
  }

  const [
    userProfile,
    businessProfile,
    contactsCount,
    leadsCount,
    customersCount,
    meetingsCount,
    followupsCount,
    quotationsCount,
    invoicesCount,
    eventsCount,
    qrScansCount,
    activityLogs,
    auditLogs,
    complaints,
  ] = await Promise.all([
    queryOne(`SELECT * FROM user_profiles WHERE user_id = ?`, [id]),
    queryOne(`SELECT * FROM business_profiles WHERE user_id = ?`, [id]),
    queryOne<{ cnt: number }>(`SELECT COUNT(*) as cnt FROM contacts WHERE user_id = ?`, [id]),
    queryOne<{ cnt: number }>(`SELECT COUNT(*) as cnt FROM leads WHERE user_id = ?`, [id]),
    queryOne<{ cnt: number }>(`SELECT COUNT(*) as cnt FROM customers WHERE user_id = ?`, [id]),
    queryOne<{ cnt: number }>(`SELECT COUNT(*) as cnt FROM meetings WHERE user_id = ?`, [id]),
    queryOne<{ cnt: number }>(`SELECT COUNT(*) as cnt FROM followups WHERE user_id = ?`, [id]),
    queryOne<{ cnt: number }>(`SELECT COUNT(*) as cnt FROM quotations WHERE user_id = ?`, [id]),
    queryOne<{ cnt: number }>(`SELECT COUNT(*) as cnt FROM invoices WHERE user_id = ?`, [id]),
    queryOne<{ cnt: number }>(`SELECT COUNT(*) as cnt FROM networking_events WHERE user_id = ?`, [id]),
    queryOne<{ cnt: number }>(`SELECT COUNT(*) as cnt FROM qr_scan_logs WHERE scanned_by_user_id = ? OR target_user_id = ?`, [id, id]).catch(() => ({ cnt: 0 })),
    queryAll(`SELECT id, entity_type, action, description, created_at FROM activity_logs WHERE user_id = ? ORDER BY created_at DESC LIMIT 50`, [id]),
    queryAll(
      `SELECT a.*, adm.full_name as admin_name, adm.username as admin_username
       FROM admin_audit_logs a
       LEFT JOIN users adm ON adm.id = a.admin_id
       WHERE a.target_user_id = ?
       ORDER BY a.created_at DESC LIMIT 50`,
      [id]
    ),
    queryAll(
      `SELECT c.*, comp.full_name as complainant_name, comp.email as complainant_email
       FROM complaints c
       LEFT JOIN users comp ON comp.id = c.complainant_id
       WHERE c.reported_user_id = ?
       ORDER BY c.created_at DESC`,
      [id]
    ),
  ]);

  res.json({
    user,
    userProfile,
    businessProfile,
    usage: {
      contacts: Number(contactsCount?.cnt ?? 0),
      leads: Number(leadsCount?.cnt ?? 0),
      customers: Number(customersCount?.cnt ?? 0),
      meetings: Number(meetingsCount?.cnt ?? 0),
      followups: Number(followupsCount?.cnt ?? 0),
      quotations: Number(quotationsCount?.cnt ?? 0),
      invoices: Number(invoicesCount?.cnt ?? 0),
      events: Number(eventsCount?.cnt ?? 0),
      qrScans: Number(qrScansCount?.cnt ?? 0),
    },
    activityLogs,
    auditLogs,
    complaints,
  });
});

router.post('/users', async (req: Request, res: Response) => {
  const parsed = createUserSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.errors[0]?.message || 'Invalid user data' });
    return;
  }
  const { full_name, email, username, mobile, password, role, plan_id } = parsed.data;
  const cleanEmail = email.toLowerCase().trim();
  const cleanUsername = (username || full_name.toLowerCase().replace(/[^a-z0-9]+/g, '_'))
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, '');

  const exists = await queryOne(`SELECT id FROM users WHERE lower(email) = ? OR lower(username) = ?`, [cleanEmail, cleanUsername]);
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
    [id, full_name, cleanEmail, cleanUsername, userCode, mobile || null, hash, role]
  );
  await provisionUserDefaults(id, full_name, cleanEmail);
  if (plan_id) {
    await execute(`UPDATE subscriptions SET plan_id = ? WHERE user_id = ?`, [plan_id, id]);
  }
  await writeAuditLog(req, 'user.create', { targetUserId: id, details: { email: cleanEmail, role, plan_id } });
  res.status(201).json({ message: 'User created', id });
});

router.put('/users/:id', async (req: Request, res: Response) => {
  const id = String(req.params.id);
  const parsed = updateUserSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.errors[0]?.message || 'Invalid update data' });
    return;
  }
  const target = await queryOne<{ id: string; role: string; is_suspended: number }>(`SELECT id, role, is_suspended FROM users WHERE id = ?`, [id]);
  if (!target) {
    res.status(404).json({ error: 'User not found' });
    return;
  }

  const { full_name, email, username, mobile, role, is_verified, is_suspended, password, plan_id } = parsed.data;

  // Guard: cannot demote self or last active admin
  if (role === 'user' && target.role === 'admin') {
    if (id === req.user!.id) {
      res.status(400).json({ error: 'You cannot demote your own admin account.' });
      return;
    }
    const activeAdmins = await countActiveAdmins();
    if (activeAdmins <= 1) {
      res.status(400).json({ error: 'Cannot demote the last remaining admin.' });
      return;
    }
  }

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
      email ? email.toLowerCase().trim() : null,
      username ? username.toLowerCase().replace(/[^a-z0-9_]/g, '') : null,
      mobile ?? null,
      role ?? null,
      is_verified !== undefined ? (is_verified ? 1 : 0) : null,
      is_suspended !== undefined ? (is_suspended ? 1 : 0) : null,
      id,
    ]
  );

  if (password) {
    const hash = await hashPassword(password);
    await execute(`UPDATE users SET password_hash = ? WHERE id = ?`, [hash, id]);
  }
  if (plan_id) {
    await execute(`UPDATE subscriptions SET plan_id = ? WHERE user_id = ?`, [plan_id, id]);
  }

  invalidateAuthUserCache(id);
  await writeAuditLog(req, 'user.update', { targetUserId: id, details: { role, plan_id, passwordChanged: Boolean(password) } });
  res.json({ message: 'User updated' });
});

// Send password reset email via existing Resend service
router.post('/users/:id/reset-password', async (req: Request, res: Response) => {
  const id = String(req.params.id);
  const target = await queryOne<{ id: string; email: string; full_name: string }>(
    `SELECT id, email, full_name FROM users WHERE id = ? AND deleted_at IS NULL`,
    [id]
  );
  if (!target) {
    res.status(404).json({ error: 'User not found' });
    return;
  }

  const tempPassword = `LW-${uuidv4().replace(/-/g, '').slice(0, 10)}!`;
  const hash = await hashPassword(tempPassword);
  await execute(`UPDATE users SET password_hash = ?, updated_at = datetime('now') WHERE id = ?`, [hash, id]);
  invalidateAuthUserCache(id);

  const sent = await sendGenericEmail(
    target.email,
    'LinkWell Password Reset',
    `<div style="font-family:Inter,Arial,sans-serif;max-width:520px;margin:0 auto;padding:24px;border:1px solid #e2e8f0;border-radius:16px;">
      <h2 style="margin:0 0 12px;color:#1d4ed8;">Password Reset</h2>
      <p>Hi ${sanitizeText(target.full_name)},</p>
      <p>An administrator initiated a password reset for your LinkWell account. Use this temporary password to sign in, then change it in Settings:</p>
      <div style="margin:18px 0;padding:14px;background:#f1f5f9;border-radius:12px;font-size:18px;font-weight:700;text-align:center;letter-spacing:1px;">${tempPassword}</div>
      <p style="font-size:12px;color:#64748b;">If you did not expect this email, contact support immediately.</p>
    </div>`
  );

  await writeAuditLog(req, 'user.reset_password', { targetUserId: id, details: { emailSent: sent } });
  res.json({ message: sent ? 'Password reset email sent.' : 'Password reset processed (email provider not configured).' });
});

const suspendSchema = z.object({
  suspended: z.boolean().optional(),
  reason: z.string().max(500).optional().nullable(),
  until: z.string().optional().nullable(),
});

router.post('/users/:id/suspend', async (req: Request, res: Response) => {
  const id = String(req.params.id);
  const parsed = suspendSchema.safeParse(req.body || {});
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.errors[0]?.message || 'Invalid suspension payload' });
    return;
  }

  const target = await queryOne<{ id: string; email: string; full_name: string; role: string }>(
    `SELECT id, email, full_name, role FROM users WHERE id = ? AND deleted_at IS NULL`,
    [id]
  );
  if (!target) {
    res.status(404).json({ error: 'User not found' });
    return;
  }

  const isSuspending = parsed.data.suspended !== false;
  if (isSuspending) {
    if (id === req.user!.id) {
      res.status(400).json({ error: 'You cannot suspend your own admin account.' });
      return;
    }
    if (target.role === 'admin' && (await countActiveAdmins()) <= 1) {
      res.status(400).json({ error: 'Cannot suspend the last remaining active admin.' });
      return;
    }

    const reason = (parsed.data.reason || 'Policy violation').trim();
    const until = parsed.data.until || null;

    await execute(
      `UPDATE users SET is_suspended = 1, suspended_reason = ?, suspended_at = datetime('now'), suspended_until = ?, updated_at = datetime('now') WHERE id = ?`,
      [reason, until, id]
    );
    invalidateAuthUserCache(id);
    disconnectUserSockets(id);

    await sendGenericEmail(
      target.email,
      'Your LinkWell Account Has Been Suspended',
      `<p>Hi ${sanitizeText(target.full_name)},</p>
       <p>Your LinkWell account has been suspended.</p>
       <p><strong>Reason:</strong> ${sanitizeText(reason)}</p>
       ${until ? `<p><strong>Suspended until:</strong> ${sanitizeText(until)}</p>` : '<p>Duration: Until further notice.</p>'}`
    );

    await writeAuditLog(req, 'user.suspend', { targetUserId: id, details: { reason, until } });
    res.json({ message: 'User suspended' });
    return;
  }

  // Backward-compatible reactivate when { suspended: false }
  await execute(
    `UPDATE users SET is_suspended = 0, suspended_reason = NULL, suspended_at = NULL, suspended_until = NULL, updated_at = datetime('now') WHERE id = ?`,
    [id]
  );
  invalidateAuthUserCache(id);
  await writeAuditLog(req, 'user.activate', { targetUserId: id });
  res.json({ message: 'User reactivated' });
});

router.post('/users/:id/activate', async (req: Request, res: Response) => {
  const id = String(req.params.id);
  const target = await queryOne<{ id: string; email: string; full_name: string }>(
    `SELECT id, email, full_name FROM users WHERE id = ? AND deleted_at IS NULL`,
    [id]
  );
  if (!target) {
    res.status(404).json({ error: 'User not found' });
    return;
  }

  await execute(
    `UPDATE users SET is_suspended = 0, suspended_reason = NULL, suspended_at = NULL, suspended_until = NULL, updated_at = datetime('now') WHERE id = ?`,
    [id]
  );
  invalidateAuthUserCache(id);

  await sendGenericEmail(
    target.email,
    'Your LinkWell Account Has Been Reactivated',
    `<p>Hi ${sanitizeText(target.full_name)},</p><p>Your LinkWell account has been reactivated. You can sign in again now.</p>`
  );

  await writeAuditLog(req, 'user.activate', { targetUserId: id });
  res.json({ message: 'User activated' });
});

const deleteUserSchema = z.object({
  confirmEmail: z.string().email('confirmEmail is required'),
});

// Soft-delete user with confirmEmail check + open complaint guard
router.delete('/users/:id', async (req: Request, res: Response) => {
  const id = String(req.params.id);
  if (id === req.user!.id) {
    res.status(400).json({ error: 'Cannot delete your own active admin account' });
    return;
  }

  const parsed = deleteUserSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please provide confirmEmail matching the user email.' });
    return;
  }

  const target = await queryOne<{ id: string; email: string; role: string }>(
    `SELECT id, email, role FROM users WHERE id = ? AND deleted_at IS NULL`,
    [id]
  );
  if (!target) {
    res.status(404).json({ error: 'User not found' });
    return;
  }

  if (parsed.data.confirmEmail.toLowerCase().trim() !== target.email.toLowerCase().trim()) {
    res.status(400).json({ error: 'Confirmation email does not match user email.' });
    return;
  }

  if (target.role === 'admin' && (await countActiveAdmins()) <= 1) {
    res.status(400).json({ error: 'Cannot delete the last remaining admin.' });
    return;
  }

  const openComplaint = await queryOne<{ cnt: number }>(
    `SELECT COUNT(*) as cnt FROM complaints WHERE reported_user_id = ? AND status IN ('open', 'under_review')`,
    [id]
  );
  if (Number(openComplaint?.cnt ?? 0) > 0) {
    res.status(409).json({ error: 'Resolve or dismiss all open complaints against this user before deleting.' });
    return;
  }

  const archivedEmail = `deleted_${id}_${Date.now()}@deleted.local`;
  await execute(
    `UPDATE users SET is_active = 0, is_suspended = 1, deleted_at = datetime('now'), email = ?, updated_at = datetime('now') WHERE id = ?`,
    [archivedEmail, id]
  );
  invalidateAuthUserCache(id);
  disconnectUserSockets(id);

  await writeAuditLog(req, 'user.delete', { targetUserId: id, details: { originalEmail: target.email } });
  res.json({ message: 'User soft-deleted' });
});

router.post('/users/:id/plan', async (req: Request, res: Response) => {
  const id = String(req.params.id);
  const schema = z.object({ planId: z.string().min(1) });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'planId is required' });
    return;
  }
  await execute(`UPDATE subscriptions SET plan_id = ? WHERE user_id = ?`, [parsed.data.planId, id]);
  await writeAuditLog(req, 'user.plan_change', { targetUserId: id, details: { planId: parsed.data.planId } });
  res.json({ message: 'Subscription plan updated' });
});

// 4. COMPLAINTS MANAGEMENT
router.get('/complaints', async (req: Request, res: Response) => {
  const status = String(req.query.status || '').trim();
  const reason = String(req.query.reason || '').trim();
  const page = Math.max(1, Number(req.query.page || 1));
  const limit = Math.min(100, Math.max(1, Number(req.query.limit || 20)));
  const offset = (page - 1) * limit;

  const where: string[] = ['1=1'];
  const params: any[] = [];
  if (status && status !== 'all') {
    where.push(`c.status = ?`);
    params.push(status);
  }
  if (reason && reason !== 'all') {
    where.push(`c.reason = ?`);
    params.push(reason);
  }

  const whereSql = where.join(' AND ');
  const countRow = await queryOne<{ cnt: number }>(`SELECT COUNT(*) as cnt FROM complaints c WHERE ${whereSql}`, params);

  const complaints = await queryAll(
    `SELECT c.*,
            rep.full_name as reported_name, rep.email as reported_email, rep.username as reported_username, rep.is_suspended as reported_suspended,
            comp.full_name as complainant_name, comp.email as complainant_email, comp.username as complainant_username
     FROM complaints c
     LEFT JOIN users rep ON rep.id = c.reported_user_id
     LEFT JOIN users comp ON comp.id = c.complainant_id
     WHERE ${whereSql}
     ORDER BY c.created_at DESC
     LIMIT ? OFFSET ?`,
    [...params, limit, offset]
  );

  const total = Number(countRow?.cnt ?? 0);
  res.json({ complaints, total, page, limit, totalPages: Math.max(1, Math.ceil(total / limit)) });
});

router.get('/complaints/:id', async (req: Request, res: Response) => {
  const id = String(req.params.id);
  const complaint = await queryOne<any>(
    `SELECT c.*,
            rep.full_name as reported_name, rep.email as reported_email, rep.username as reported_username, rep.is_suspended as reported_suspended,
            comp.full_name as complainant_name, comp.email as complainant_email, comp.username as complainant_username
     FROM complaints c
     LEFT JOIN users rep ON rep.id = c.reported_user_id
     LEFT JOIN users comp ON comp.id = c.complainant_id
     WHERE c.id = ?`,
    [id]
  );
  if (!complaint) {
    res.status(404).json({ error: 'Complaint not found' });
    return;
  }

  const prevCountRow = await queryOne<{ cnt: number }>(
    `SELECT COUNT(*) as cnt FROM complaints WHERE reported_user_id = ? AND id != ?`,
    [complaint.reported_user_id, id]
  );

  res.json({ complaint, previousComplaintsCount: Number(prevCountRow?.cnt ?? 0) });
});

const patchComplaintSchema = z.object({
  action: z.enum(['dismiss', 'warn', 'suspend', 'under_review', 'resolve']),
  admin_note: z.string().max(1000).optional().nullable(),
  reason: z.string().max(500).optional().nullable(),
  durationDays: z.number().int().positive().nullable().optional(),
});

router.patch('/complaints/:id', async (req: Request, res: Response) => {
  const id = String(req.params.id);
  const parsed = patchComplaintSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.errors[0]?.message || 'Invalid complaint action' });
    return;
  }

  const complaint = await queryOne<any>(`SELECT * FROM complaints WHERE id = ?`, [id]);
  if (!complaint) {
    res.status(404).json({ error: 'Complaint not found' });
    return;
  }

  const { action, admin_note, reason, durationDays } = parsed.data;
  const reported = await queryOne<{ id: string; email: string; full_name: string; role: string }>(
    `SELECT id, email, full_name, role FROM users WHERE id = ?`,
    [complaint.reported_user_id]
  );

  if (action === 'suspend') {
    if (!reason || !reason.trim()) {
      res.status(400).json({ error: 'Suspension reason is required.' });
      return;
    }
    if (reported) {
      if (reported.id === req.user!.id) {
        res.status(400).json({ error: 'You cannot suspend your own account.' });
        return;
      }
      if (reported.role === 'admin' && (await countActiveAdmins()) <= 1) {
        res.status(400).json({ error: 'Cannot suspend the last remaining admin.' });
        return;
      }
      const until = durationDays
        ? new Date(Date.now() + durationDays * 24 * 60 * 60 * 1000).toISOString()
        : null;
      await execute(
        `UPDATE users SET is_suspended = 1, suspended_reason = ?, suspended_at = datetime('now'), suspended_until = ?, updated_at = datetime('now') WHERE id = ?`,
        [reason.trim(), until, reported.id]
      );
      invalidateAuthUserCache(reported.id);
      disconnectUserSockets(reported.id);
      await sendGenericEmail(
        reported.email,
        'Your LinkWell Account Has Been Suspended',
        `<p>Hi ${sanitizeText(reported.full_name)},</p><p>Your account was suspended following a review.</p><p><strong>Reason:</strong> ${sanitizeText(reason)}</p>${until ? `<p><strong>Until:</strong> ${until}</p>` : '<p>Duration: Until further notice.</p>'}`
      );
    }
  }

  if (action === 'warn' && reported) {
    await sendGenericEmail(
      reported.email,
      'Warning Regarding Your LinkWell Account',
      `<p>Hi ${sanitizeText(reported.full_name)},</p>
       <p>We received a report concerning your account (${sanitizeText(complaint.reason)}). Please ensure your activity follows our Terms of Service.</p>
       ${admin_note ? `<p><strong>Note:</strong> ${sanitizeText(admin_note)}</p>` : ''}`
    );
  }

  const nextStatus =
    action === 'dismiss'
      ? 'dismissed'
      : action === 'under_review'
      ? 'under_review'
      : 'resolved';

  await execute(
    `UPDATE complaints SET status = ?, admin_note = COALESCE(?, admin_note), resolved_by = ?, resolved_at = CASE WHEN ? IN ('resolved', 'dismissed') THEN datetime('now') ELSE resolved_at END WHERE id = ?`,
    [nextStatus, admin_note ?? null, req.user!.id, nextStatus, id]
  );

  await writeAuditLog(req, `complaint.${action}`, {
    targetUserId: complaint.reported_user_id,
    complaintId: id,
    details: { admin_note, reason, durationDays },
  });

  res.json({ message: `Complaint updated (${action})`, status: nextStatus });
});

// 5. SUBSCRIPTION PLANS CRUD
const planSchema = z.object({
  name: z.string().min(1).max(100),
  price_monthly: z.coerce.number().min(0),
  price_yearly: z.coerce.number().min(0),
  max_contacts: z.coerce.number().int().min(1),
  max_quotations: z.coerce.number().int().min(1),
  ai_enabled: z.boolean().or(z.number()).optional(),
});

router.post('/plans', async (req: Request, res: Response) => {
  const parsed = planSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.errors[0]?.message || 'Invalid plan data' });
    return;
  }
  const { name, price_monthly, price_yearly, max_contacts, max_quotations, ai_enabled } = parsed.data;
  const id = `plan_${uuidv4().slice(0, 8)}`;
  await execute(
    `INSERT INTO subscription_plans (id, name, price_monthly, price_yearly, max_contacts, max_quotations, ai_enabled, features_json)
     VALUES (?, ?, ?, ?, ?, ?, ?, '[]')`,
    [id, name, price_monthly, price_yearly, max_contacts, max_quotations, ai_enabled ? 1 : 0]
  );
  await writeAuditLog(req, 'plan.create', { details: { id, name } });
  res.status(201).json({ message: 'Plan created', id });
});

router.put('/plans/:id', async (req: Request, res: Response) => {
  const parsed = planSchema.partial().safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.errors[0]?.message || 'Invalid plan data' });
    return;
  }
  const { name, price_monthly, price_yearly, max_contacts, max_quotations, ai_enabled } = parsed.data;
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
      price_monthly !== undefined ? price_monthly : null,
      price_yearly !== undefined ? price_yearly : null,
      max_contacts !== undefined ? max_contacts : null,
      max_quotations !== undefined ? max_quotations : null,
      ai_enabled !== undefined ? (ai_enabled ? 1 : 0) : null,
      String(req.params.id),
    ]
  );
  await writeAuditLog(req, 'plan.update', { details: { id: String(req.params.id), name } });
  res.json({ message: 'Plan updated' });
});

router.delete('/plans/:id', async (req: Request, res: Response) => {
  await execute(`DELETE FROM subscription_plans WHERE id = ?`, [String(req.params.id)]);
  await writeAuditLog(req, 'plan.delete', { details: { id: String(req.params.id) } });
  res.json({ message: 'Plan deleted' });
});

// 6. GENERIC RECORDS CRUD (supports ?user_id= filter)
router.get('/records/:entity', async (req: Request, res: Response) => {
  const cfg = ENTITY_CONFIG[String(req.params.entity)];
  if (!cfg) {
    res.status(404).json({ error: 'Unknown entity' });
    return;
  }
  const filterUserId = String(req.query.user_id || '').trim();
  const limit = Math.min(200, Math.max(1, Number(req.query.limit || 200)));

  const rows = filterUserId
    ? await queryAll(
        `SELECT t.*, u.email as owner_email, u.username as owner_username
         FROM ${cfg.table} t
         LEFT JOIN users u ON u.id = t.user_id
         WHERE t.user_id = ?
         ORDER BY t.rowid DESC LIMIT ?`,
        [filterUserId, limit]
      )
    : await queryAll(
        `SELECT t.*, u.email as owner_email, u.username as owner_username
         FROM ${cfg.table} t
         LEFT JOIN users u ON u.id = t.user_id
         ORDER BY t.rowid DESC LIMIT ?`,
        [limit]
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

  if (cfg.table === 'meetings' && !body.scheduled_at && body.meeting_date && body.meeting_time) {
    body.scheduled_at = `${body.meeting_date}T${body.meeting_time}:00.000Z`;
  }
  if (cfg.table === 'quotations') {
    if (!body.base_number) body.base_number = body.quotation_number;
    if (!body.share_token) body.share_token = `qt_${uuidv4().slice(0, 12)}`;
  }

  const presentCols = Object.keys(body).filter(
    (k) => cfg.columns.includes(k) || k === 'scheduled_at' || k === 'base_number' || k === 'share_token'
  );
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
  await writeAuditLog(req, `record.create.${String(req.params.entity)}`, { targetUserId: body.user_id, details: { id } });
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
  await writeAuditLog(req, `record.update.${String(req.params.entity)}`, { details: { id: String(req.params.id) } });
  res.json({ record: updated });
});

router.delete('/records/:entity/:id', async (req: Request, res: Response) => {
  const cfg = ENTITY_CONFIG[String(req.params.entity)];
  if (!cfg) {
    res.status(404).json({ error: 'Unknown entity' });
    return;
  }
  await execute(`DELETE FROM ${cfg.table} WHERE id = ?`, [String(req.params.id)]);
  await writeAuditLog(req, `record.delete.${String(req.params.entity)}`, { details: { id: String(req.params.id) } });
  res.json({ message: 'Record deleted' });
});

// 7. SITE CONTENT, BRANDING & LOGO UPLOAD (Vercel-safe base64 data URL in site_settings)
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
    const safeKey = key.replace(/[^a-z0-9_]/gi, '');
    if (!safeKey) continue;
    const isLogoOrColor = safeKey === 'app_logo_url' || safeKey === 'partner_logo_url';
    const cleanVal = isLogoOrColor ? val.trim() : sanitizeText(val);
    if (isLogoOrColor && cleanVal && !/^(data:image\/(png|jpeg|jpg|svg\+xml|webp);base64,|https?:\/\/|\/)/i.test(cleanVal)) {
      continue;
    }
    await execute(
      `INSERT INTO site_settings (key, value, updated_at)
       VALUES (?, ?, datetime('now'))
       ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')`,
      [safeKey, cleanVal]
    );
  }

  const config = await getSiteConfig();
  getSocketServer()?.emit('site-config:changed', { config });
  await writeAuditLog(req, 'site_config.update', { details: { keys: Object.keys(updates) } });
  res.json({ config, message: 'Site content & branding updated' });
});

router.post('/site-config/reset', async (req: Request, res: Response) => {
  await ensureSiteSettingsTable();
  await execute(`DELETE FROM site_settings`);
  const config = await getSiteConfig();
  getSocketServer()?.emit('site-config:changed', { config });
  await writeAuditLog(req, 'site_config.reset');
  res.json({ config, message: 'Site content reset to defaults' });
});

router.post('/uploads/logo', logoUploadRateLimit, (req: Request, res: Response) => {
  logoUpload.single('logo')(req, res, async (err: any) => {
    if (err) {
      res.status(400).json({ error: err.message || 'Invalid logo file' });
      return;
    }
    if (!req.file) {
      res.status(400).json({ error: 'Logo file is required' });
      return;
    }
    if (!ALLOWED_LOGO_MIMES.has(req.file.mimetype)) {
      res.status(400).json({ error: 'Only PNG, JPG, SVG, or WebP logos are allowed.' });
      return;
    }
    if (req.file.mimetype === 'image/svg+xml') {
      const svgText = req.file.buffer.toString('utf8');
      if (/<script|on\w+\s*=|javascript:/i.test(svgText)) {
        res.status(400).json({ error: 'SVG contains unsafe content and was rejected.' });
        return;
      }
    }

    const field = req.body?.target === 'partner_logo_url' ? 'partner_logo_url' : 'app_logo_url';
    const dataUrl = `data:${req.file.mimetype};base64,${req.file.buffer.toString('base64')}`;

    await ensureSiteSettingsTable();
    await execute(
      `INSERT INTO site_settings (key, value, updated_at)
       VALUES (?, ?, datetime('now'))
       ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')`,
      [field, dataUrl]
    );

    const config = await getSiteConfig();
    getSocketServer()?.emit('site-config:changed', { config });
    await writeAuditLog(req, 'logo.upload', {
      details: { field, mime: req.file.mimetype, sizeBytes: req.file.size, randomId: uuidv4() },
    });
    res.json({ url: dataUrl, field, config });
  });
});

// 8. ADMIN SETTINGS (OTP expiry & max attempts)
router.get('/settings', async (_req: Request, res: Response) => {
  const config = await getSiteConfig();
  res.json({
    otp_expiry_minutes: Number(config.otp_expiry_minutes || 5),
    otp_max_attempts: Number(config.otp_max_attempts || 5),
  });
});

router.put('/settings', async (req: Request, res: Response) => {
  const schema = z.object({
    otp_expiry_minutes: z.coerce.number().int().min(1).max(60),
    otp_max_attempts: z.coerce.number().int().min(1).max(20),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.errors[0]?.message || 'Invalid settings' });
    return;
  }
  await ensureSiteSettingsTable();
  for (const [key, val] of Object.entries(parsed.data)) {
    await execute(
      `INSERT INTO site_settings (key, value, updated_at) VALUES (?, ?, datetime('now'))
       ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')`,
      [key, String(val)]
    );
  }
  await writeAuditLog(req, 'settings.update', { details: parsed.data });
  res.json({ message: 'Settings saved', ...parsed.data });
});

// Logged-in admin can change their own username, email, name & password
router.put('/account', async (req: Request, res: Response) => {
  const adminId = req.user!.id;
  const schema = z.object({
    full_name: z.string().min(2).max(120).optional(),
    email: z.string().email().max(200).optional(),
    username: z.string().min(3).max(60).optional(),
    password: z.string().min(6).max(100).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.errors[0]?.message || 'Invalid credentials' });
    return;
  }

  const { full_name, email, username, password } = parsed.data;
  if (username) {
    const cleanUser = username.toLowerCase().trim().replace(/[^a-z0-9_]/g, '');
    if (cleanUser.length < 3) {
      res.status(400).json({ error: 'Username must be at least 3 characters' });
      return;
    }
    const taken = await queryOne(`SELECT id FROM users WHERE lower(username) = ? AND id != ?`, [cleanUser, adminId]);
    if (taken) {
      res.status(409).json({ error: 'Username is already taken' });
      return;
    }
    await execute(`UPDATE users SET username = ?, updated_at = datetime('now') WHERE id = ?`, [cleanUser, adminId]);
  }

  if (email) {
    const cleanEmail = email.toLowerCase().trim();
    const taken = await queryOne(`SELECT id FROM users WHERE lower(email) = ? AND id != ?`, [cleanEmail, adminId]);
    if (taken) {
      res.status(409).json({ error: 'Email is already in use' });
      return;
    }
    await execute(`UPDATE users SET email = ?, updated_at = datetime('now') WHERE id = ?`, [cleanEmail, adminId]);
  }

  if (full_name) {
    await execute(`UPDATE users SET full_name = ?, updated_at = datetime('now') WHERE id = ?`, [full_name.trim(), adminId]);
  }

  if (password) {
    const hash = await hashPassword(password);
    await execute(`UPDATE users SET password_hash = ?, updated_at = datetime('now') WHERE id = ?`, [hash, adminId]);
  }

  invalidateAuthUserCache(adminId);
  await writeAuditLog(req, 'admin.account_update', { targetUserId: adminId, details: { changedPassword: Boolean(password) } });

  const updated = await queryOne(
    `SELECT id, full_name, email, username, user_code, role, is_verified, onboarding_completed FROM users WHERE id = ?`,
    [adminId]
  );
  res.json({ message: 'Admin credentials updated', user: updated });
});

export default router;
