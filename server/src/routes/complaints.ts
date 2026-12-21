import { Router, Request, Response } from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { v4 as uuidv4 } from 'uuid';
import { execute, queryOne } from '../db/client.js';
import { requireAuth } from '../middleware/auth.js';

const router = Router();

const complaintRateLimit = rateLimit({
  windowMs: 24 * 60 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  validate: { xForwardedForHeader: false },
  message: { error: 'Daily report limit reached. Please try again tomorrow.' },
});

const createComplaintSchema = z.object({
  reportedUserId: z.string().min(1, 'Reported user is required'),
  reason: z.enum(['violence', 'spam', 'fake_profile', 'harassment', 'fraud', 'other']),
  description: z.string().min(5, 'Please provide a brief description (min 5 characters)').max(2000),
  evidenceUrl: z.string().max(500).optional().nullable(),
});

router.post('/', requireAuth, complaintRateLimit, async (req: Request, res: Response) => {
  const parsed = createComplaintSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.errors[0]?.message || 'Invalid complaint data' });
    return;
  }

  const complainantId = req.user!.id;
  const { reportedUserId, reason, description, evidenceUrl } = parsed.data;

  if (reportedUserId === complainantId) {
    res.status(400).json({ error: 'You cannot report your own account' });
    return;
  }

  const targetUser = await queryOne<{ id: string }>(
    `SELECT id FROM users WHERE id = ? AND deleted_at IS NULL`,
    [reportedUserId]
  );
  if (!targetUser) {
    res.status(404).json({ error: 'Reported user not found' });
    return;
  }

  // Enforce 5 complaints per day per user in DB
  const dailyCount = await queryOne<{ cnt: number }>(
    `SELECT COUNT(*) as cnt FROM complaints WHERE complainant_id = ? AND created_at >= datetime('now', '-1 day')`,
    [complainantId]
  );
  if (Number(dailyCount?.cnt ?? 0) >= 5) {
    res.status(429).json({ error: 'You can submit at most 5 reports per day.' });
    return;
  }

  // Prevent duplicate open complaint for the same pair
  const dup = await queryOne<{ id: string }>(
    `SELECT id FROM complaints WHERE complainant_id = ? AND reported_user_id = ? AND status IN ('open', 'under_review')`,
    [complainantId, reportedUserId]
  );
  if (dup) {
    res.status(409).json({ error: 'You already have an open report against this user.' });
    return;
  }

  const safeEvidence =
    evidenceUrl && /^https?:\/\//i.test(evidenceUrl.trim()) ? evidenceUrl.trim() : null;

  const id = uuidv4();
  try {
    await execute(
      `INSERT INTO complaints (id, complainant_id, reported_user_id, reason, description, evidence_url, status)
       VALUES (?, ?, ?, ?, ?, ?, 'open')`,
      [id, complainantId, reportedUserId, reason, description.trim(), safeEvidence]
    );
  } catch {
    // Fallback for existing SQLite tables whose CHECK constraint predates 'violence'
    const fallbackReason = reason === 'violence' ? 'harassment' : reason;
    const desc = reason === 'violence' ? `[Violence] ${description.trim()}` : description.trim();
    await execute(
      `INSERT INTO complaints (id, complainant_id, reported_user_id, reason, description, evidence_url, status)
       VALUES (?, ?, ?, ?, ?, ?, 'open')`,
      [id, complainantId, reportedUserId, fallbackReason, desc, safeEvidence]
    );
  }

  res.status(201).json({
    message: 'Report submitted. Our team will review it shortly.',
    complaintId: id,
  });
});

export default router;
