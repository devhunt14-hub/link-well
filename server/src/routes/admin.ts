import { Router, Request, Response } from 'express';
import { execute, queryAll, queryOne } from '../db/client.js';
import { requireAdmin, requireAuth } from '../middleware/auth.js';

const router = Router();

router.use(requireAuth, requireAdmin);

router.get('/overview', async (_req: Request, res: Response) => {
  const [totalUsers, verifiedUsers, activeUsers, suspendedUsers, totalContacts, totalQuotations, totalInvoices, totalNotifications, plans] = await Promise.all([
    queryOne<{ cnt: number }>(`SELECT COUNT(*) as cnt FROM users`),
    queryOne<{ cnt: number }>(`SELECT COUNT(*) as cnt FROM users WHERE is_verified = 1`),
    queryOne<{ cnt: number }>(`SELECT COUNT(*) as cnt FROM users WHERE is_active = 1 AND is_suspended = 0`),
    queryOne<{ cnt: number }>(`SELECT COUNT(*) as cnt FROM users WHERE is_suspended = 1`),
    queryOne<{ cnt: number }>(`SELECT COUNT(*) as cnt FROM contacts`),
    queryOne<{ cnt: number }>(`SELECT COUNT(*) as cnt FROM quotations`),
    queryOne<{ cnt: number }>(`SELECT COUNT(*) as cnt FROM invoices`),
    queryOne<{ cnt: number }>(`SELECT COUNT(*) as cnt FROM notifications`),
    queryAll(`SELECT * FROM subscription_plans ORDER BY price_monthly ASC`),
  ]);

  res.json({
    stats: {
      totalUsers: Number(totalUsers?.cnt ?? 0),
      verifiedUsers: Number(verifiedUsers?.cnt ?? 0),
      activeUsers: Number(activeUsers?.cnt ?? 0),
      suspendedUsers: Number(suspendedUsers?.cnt ?? 0),
      totalContacts: Number(totalContacts?.cnt ?? 0),
      totalQuotations: Number(totalQuotations?.cnt ?? 0),
      totalInvoices: Number(totalInvoices?.cnt ?? 0),
      totalNotifications: Number(totalNotifications?.cnt ?? 0),
    },
    plans,
    system: {
      uptimeSeconds: Math.round(process.uptime()),
      nodeVersion: process.version,
      memoryMb: Math.round(process.memoryUsage().rss / 1024 / 1024),
    },
  });
});

// Protects user-private networking information: returns only account & subscription metadata
router.get('/users', async (_req: Request, res: Response) => {
  const users = await queryAll(
    `SELECT u.id, u.full_name, u.email, u.role, u.is_verified, u.is_active, u.is_suspended, u.last_login_at, u.created_at,
            sp.name as plan_name, s.status as subscription_status, s.plan_id
     FROM users u
     LEFT JOIN subscriptions s ON s.user_id = u.id
     LEFT JOIN subscription_plans sp ON sp.id = s.plan_id
     ORDER BY u.created_at DESC`
  );
  res.json({ users });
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

router.put('/plans/:id', async (req: Request, res: Response) => {
  const { price_monthly, price_yearly, max_contacts, max_quotations, ai_enabled } = req.body as Record<string, number | boolean>;
  await execute(
    `UPDATE subscription_plans SET
      price_monthly = COALESCE(?, price_monthly),
      price_yearly = COALESCE(?, price_yearly),
      max_contacts = COALESCE(?, max_contacts),
      max_quotations = COALESCE(?, max_quotations),
      ai_enabled = COALESCE(?, ai_enabled)
     WHERE id = ?`,
    [
      price_monthly ?? null,
      price_yearly ?? null,
      max_contacts ?? null,
      max_quotations ?? null,
      ai_enabled !== undefined ? (ai_enabled ? 1 : 0) : null,
      String(req.params.id),
    ]
  );
  res.json({ message: 'Plan updated' });
});

export default router;
