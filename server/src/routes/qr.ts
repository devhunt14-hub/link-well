import { Router, Request, Response } from 'express';
import QRCode from 'qrcode';
import { v4 as uuidv4 } from 'uuid';
import { execute, queryOne } from '../db/client.js';
import { requireAuth } from '../middleware/auth.js';
import { generateSecureToken } from '../utils/crypto.js';
import { env } from '../config/env.js';

const router = Router();

function resolvePublicOrigin(req: Request): string {
  const configured = (process.env.CLIENT_URL || '').trim().replace(/\/+$/, '');
  const originHeader = String(req.headers.origin || '').trim().replace(/\/+$/, '');
  const fwdProto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim();
  const fwdHost = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim();
  const requestOrigin = fwdHost ? `${fwdProto || req.protocol || 'https'}://${fwdHost}` : '';

  if (configured && !/localhost|127\.0\.0\.1/i.test(configured)) {
    return configured;
  }
  if (originHeader && /^https?:\/\//i.test(originHeader)) {
    return originHeader;
  }
  if (requestOrigin && !/localhost|127\.0\.0\.1/i.test(requestOrigin)) {
    return requestOrigin;
  }
  return configured || requestOrigin || env.CLIENT_URL.replace(/\/+$/, '');
}

async function getActiveQrToken(userId: string) {
  let row = await queryOne<{ id: string; token: string; scan_count: number; created_at: string }>(
    `SELECT id, token, scan_count, created_at FROM qr_tokens WHERE user_id = ? AND is_active = 1 ORDER BY created_at DESC LIMIT 1`,
    [userId]
  );
  if (!row) {
    const id = uuidv4();
    const token = `lw_${generateSecureToken(18)}`;
    await execute(`INSERT INTO qr_tokens (id, user_id, token, is_active) VALUES (?, ?, ?, 1)`, [id, userId, token]);
    row = { id, token, scan_count: 0, created_at: new Date().toISOString() };
  }
  return row;
}

router.get('/my-code', requireAuth, async (req: Request, res: Response) => {
  const userId = req.user!.id;
  const qr = await getActiveQrToken(userId);
  const publicProfile = await queryOne(`SELECT * FROM public_profiles WHERE user_id = ?`, [userId]);
  const profileUrl = `${resolvePublicOrigin(req)}/p/${qr.token}`;
  const qrDataUrl = await QRCode.toDataURL(profileUrl, {
    width: 360,
    margin: 2,
    color: { dark: '#4c1d95', light: '#ffffff' },
  });
  res.json({
    token: qr.token,
    profileUrl,
    qrDataUrl,
    scanCount: qr.scan_count,
    publicProfile,
  });
});

router.post('/regenerate', requireAuth, async (req: Request, res: Response) => {
  const userId = req.user!.id;
  await execute(`UPDATE qr_tokens SET is_active = 0, revoked_at = datetime('now') WHERE user_id = ? AND is_active = 1`, [userId]);
  const id = uuidv4();
  const token = `lw_${generateSecureToken(18)}`;
  await execute(`INSERT INTO qr_tokens (id, user_id, token, is_active) VALUES (?, ?, ?, 1)`, [id, userId, token]);
  const profileUrl = `${resolvePublicOrigin(req)}/p/${token}`;
  const qrDataUrl = await QRCode.toDataURL(profileUrl, {
    width: 360,
    margin: 2,
    color: { dark: '#4c1d95', light: '#ffffff' },
  });
  res.json({ token, profileUrl, qrDataUrl });
});

const publicProfileCache = new Map<string, { data: any; expiresAt: number }>();
const PUBLIC_PROFILE_TTL_MS = 30_000;

async function buildPublicProfileByToken(token: string) {
  const now = Date.now();
  const cached = publicProfileCache.get(token);
  if (cached && cached.expiresAt > now) {
    if (cached.data && !cached.data.privateProfile && cached.data._qrId) {
      void execute(`UPDATE qr_tokens SET scan_count = scan_count + 1 WHERE id = ?`, [cached.data._qrId]).catch(() => {});
    }
    return cached.data;
  }

  const row = await queryOne<{
    qr_id: string;
    is_active: number;
    user_id: string;
    full_name: string;
    username: string | null;
    user_code: string | null;
    email: string;
    mobile: string | null;
    designation: string | null;
    avatar_url: string | null;
    business_name: string | null;
    business_category: string | null;
    website: string | null;
    services_offered: string | null;
    is_public: number;
    qr_visible: number;
    show_phone: number;
    show_email: number;
    show_website: number;
    show_services: number;
    display_name: string | null;
    headline: string | null;
    bio: string | null;
  }>(
    `SELECT qt.id as qr_id, qt.is_active,
            u.id as user_id, u.full_name, u.username, u.user_code, u.email, u.mobile,
            up.designation, up.avatar_url,
            bp.business_name, bp.business_category, bp.website, bp.services_offered,
            pp.is_public, pp.qr_visible, pp.show_phone, pp.show_email, pp.show_website, pp.show_services,
            pp.display_name, pp.headline, pp.bio
     FROM qr_tokens qt
     INNER JOIN users u ON u.id = qt.user_id AND u.is_suspended = 0
     LEFT JOIN user_profiles up ON up.user_id = u.id
     LEFT JOIN business_profiles bp ON bp.user_id = u.id
     LEFT JOIN public_profiles pp ON pp.user_id = u.id
     WHERE qt.token = ?`,
    [token]
  );

  if (!row || !row.is_active) {
    return null;
  }

  if (!row.is_public || !row.qr_visible) {
    const privateRes = { privateProfile: true, user_id: row.user_id };
    publicProfileCache.set(token, { data: privateRes, expiresAt: now + PUBLIC_PROFILE_TTL_MS });
    return privateRes;
  }

  // Increment scan count without blocking the response
  void execute(`UPDATE qr_tokens SET scan_count = scan_count + 1 WHERE id = ?`, [row.qr_id]).catch(() => {});

  const result = {
    _qrId: row.qr_id,
    privateProfile: false,
    user_id: row.user_id,
    name: row.display_name || row.full_name,
    username: row.username,
    user_code: row.user_code,
    designation: row.headline || row.designation,
    avatar_url: row.avatar_url,
    business_name: row.business_name,
    business_category: row.business_category,
    bio: row.bio,
    services_offered: row.show_services ? row.services_offered : null,
    website: row.show_website ? row.website : null,
    email: row.show_email ? row.email : null,
    phone: row.show_phone ? row.mobile : null,
  };

  // Cap cache size to prevent unbounded memory growth
  if (publicProfileCache.size > 500) {
    const firstKey = publicProfileCache.keys().next().value;
    if (firstKey) publicProfileCache.delete(firstKey);
  }
  publicProfileCache.set(token, { data: result, expiresAt: now + PUBLIC_PROFILE_TTL_MS });
  return result;
}

router.get('/public/:token', async (req: Request, res: Response) => {
  const profile = await buildPublicProfileByToken(String(req.params.token));
  if (!profile) {
    res.status(404).json({ error: 'Invalid or revoked QR code' });
    return;
  }
  if (profile.privateProfile) {
    res.status(403).json({ error: 'This networking profile is currently private' });
    return;
  }
  const { _qrId: _, ...publicData } = profile;
  res.setHeader('Cache-Control', 'public, max-age=30, stale-while-revalidate=120');
  res.json({ profile: publicData });
});

router.post('/scan-resolve', requireAuth, async (req: Request, res: Response) => {
  const raw = String(req.body.qrValue || '').trim();
  if (!raw) {
    res.status(400).json({ error: 'QR value is required' });
    return;
  }

  let token = raw;
  const match = raw.match(/\/p\/([A-Za-z0-9_-]+)/);
  if (match) {
    token = match[1];
  }

  const profile = await buildPublicProfileByToken(token);
  if (!profile) {
    res.status(404).json({ error: 'Invalid or revoked Lead Note QR code' });
    return;
  }
  if (profile.privateProfile) {
    res.status(403).json({ error: 'This user has set their QR profile to private' });
    return;
  }

  const viewerId = req.user!.id;
  const isSelf = viewerId === profile.user_id;
  const existingConn = await queryOne(
    `SELECT id FROM connections WHERE user_id = ? AND connected_user_id = ?`,
    [viewerId, profile.user_id]
  );
  const pendingReq = await queryOne(
    `SELECT id, status FROM connection_requests WHERE sender_id = ? AND recipient_id = ? AND status = 'pending'`,
    [viewerId, profile.user_id]
  );

  res.json({
    token,
    profile,
    isSelf,
    isConnected: Boolean(existingConn),
    hasPendingRequest: Boolean(pendingReq),
  });
});

export default router;
