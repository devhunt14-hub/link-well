import { Router, Request, Response } from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { v4 as uuidv4 } from 'uuid';
import { execute, queryOne } from '../db/client.js';
import {
  generateSecureToken,
  hashPassword,
  signJwt,
  verifyJwt,
  verifyPassword,
} from '../utils/crypto.js';
import { env } from '../config/env.js';
import { requireAuth } from '../middleware/auth.js';
import { sendOtpEmail } from '../services/email.js';

const PERSISTENT_COOKIE_MAX_AGE_MS = 3650 * 24 * 60 * 60 * 1000;

function setPersistentAuthCookie(res: Response, token: string) {
  res.cookie('linkwell_token', token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: env.NODE_ENV === 'production',
    path: '/',
    maxAge: PERSISTENT_COOKIE_MAX_AGE_MS,
  });
}

const router = Router();

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 50,
  standardHeaders: true,
  legacyHeaders: false,
  validate: { xForwardedForHeader: false },
  message: { error: 'Too many authentication requests. Please try again later.' },
});

const registerSchema = z
  .object({
    fullName: z.string().min(2, 'Full name must be at least 2 characters').max(120),
    email: z.string().email('Valid email address is required').toLowerCase().trim(),
    mobile: z.string().min(7, 'Valid mobile number is required').max(20),
    password: z.string().min(8, 'Password must be at least 8 characters').max(100),
    confirmPassword: z.string(),
  })
  .refine((d) => d.password === d.confirmPassword, {
    message: 'Passwords do not match',
    path: ['confirmPassword'],
  });

export async function provisionUserDefaults(userId: string, fullName: string, _email: string) {
  const userRow = await queryOne<{ username: string | null; user_code: string | null }>(
    `SELECT username, user_code FROM users WHERE id = ?`,
    [userId]
  );
  if (userRow && (!userRow.username || !userRow.user_code)) {
    const base = fullName.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '') || 'user';
    const suffix = userId.replace(/-/g, '').slice(0, 4);
    const username = userRow.username || `${base}_${suffix}`;
    const userCode = userRow.user_code || `LW-${userId.replace(/-/g, '').slice(0, 6).toUpperCase()}`;
    await execute(`UPDATE users SET username = ?, user_code = ? WHERE id = ?`, [username, userCode, userId]);
  }

  const existingProfile = await queryOne(`SELECT id FROM user_profiles WHERE user_id = ?`, [userId]);
  if (!existingProfile) {
    await execute(`INSERT INTO user_profiles (id, user_id) VALUES (?, ?)`, [uuidv4(), userId]);
  }
  const existingBiz = await queryOne(`SELECT id FROM business_profiles WHERE user_id = ?`, [userId]);
  if (!existingBiz) {
    await execute(`INSERT INTO business_profiles (id, user_id) VALUES (?, ?)`, [uuidv4(), userId]);
  }
  const existingPublic = await queryOne(`SELECT id FROM public_profiles WHERE user_id = ?`, [userId]);
  if (!existingPublic) {
    const slugBase = fullName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'member';
    const slug = `${slugBase}-${uuidv4().slice(0, 6)}`;
    await execute(
      `INSERT INTO public_profiles (id, user_id, slug, display_name, show_email) VALUES (?, ?, ?, ?, 1)`,
      [uuidv4(), userId, slug, fullName]
    );
  }
  const existingQr = await queryOne(`SELECT id FROM qr_tokens WHERE user_id = ? AND is_active = 1`, [userId]);
  if (!existingQr) {
    await execute(
      `INSERT INTO qr_tokens (id, user_id, token, is_active) VALUES (?, ?, ?, 1)`,
      [uuidv4(), userId, `lw_${generateSecureToken(18)}`]
    );
  }
  const existingSub = await queryOne(`SELECT id FROM subscriptions WHERE user_id = ?`, [userId]);
  if (!existingSub) {
    await execute(
      `INSERT INTO subscriptions (id, user_id, plan_id, status) VALUES (?, ?, 'plan_free', 'active')`,
      [uuidv4(), userId]
    );
  }
}

router.post('/register', authLimiter, async (req: Request, res: Response) => {
  try {
    const parsed = registerSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.errors[0]?.message || 'Invalid registration data' });
      return;
    }

    const { fullName, email, mobile, password } = parsed.data;
    const existing = await queryOne<{ id: string }>(
      `SELECT id FROM users WHERE email = ?`,
      [email]
    );

    if (existing) {
      res.status(409).json({ error: 'An account with this email already exists. Please sign in.' });
      return;
    }

    const passwordHash = await hashPassword(password);
    const userId = uuidv4();
    const base = fullName.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '') || 'user';
    const suffix = userId.replace(/-/g, '').slice(0, 4);
    const username = `${base}_${suffix}`;
    const userCode = `LW-${userId.replace(/-/g, '').slice(0, 6).toUpperCase()}`;

    await execute(
      `INSERT INTO users (id, full_name, email, username, user_code, mobile, password_hash, role, is_verified, last_login_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'user', 1, datetime('now'))`,
      [userId, fullName, email, username, userCode, mobile, passwordHash]
    );

    await provisionUserDefaults(userId, fullName, email);

    const token = signJwt({ userId, email, role: 'user' });
    setPersistentAuthCookie(res, token);

    res.status(201).json({
      message: 'Account created successfully',
      token,
      user: {
        id: userId,
        full_name: fullName,
        email,
        username,
        user_code: userCode,
        role: 'user',
        is_verified: 1,
        onboarding_completed: 0,
      },
    });
  } catch (err: any) {
    console.error('Register error:', err);
    res.status(500).json({ error: err?.message || 'Failed to register user' });
  }
});

router.post('/login', authLimiter, async (req: Request, res: Response) => {
  try {
    const schema = z.object({
      email: z.string().min(1, 'Username or email is required').toLowerCase().trim(),
      password: z.string().min(1, 'Password is required'),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.errors[0]?.message || 'Invalid credentials' });
      return;
    }

    const identifier = parsed.data.email.replace(/^@/, '');
    const user = await queryOne<{
      id: string;
      full_name: string;
      email: string;
      username: string | null;
      user_code: string | null;
      avatar_url: string | null;
      password_hash: string | null;
      role: 'user' | 'admin';
      is_verified: number;
      is_active: number;
      is_suspended: number;
      suspended_reason: string | null;
      suspended_until: string | null;
      deleted_at: string | null;
      onboarding_completed: number;
    }>(
      `SELECT u.id, u.full_name, u.email, u.username, u.user_code, up.avatar_url, u.password_hash, u.role, u.is_verified, u.is_active, u.is_suspended, u.suspended_reason, u.suspended_until, u.deleted_at, u.onboarding_completed
       FROM users u
       LEFT JOIN user_profiles up ON up.user_id = u.id
       WHERE (lower(u.email) = ? OR lower(u.username) = ?) AND u.deleted_at IS NULL`,
      [identifier, identifier]
    );

    if (!user || !user.password_hash || user.is_active === 0) {
      res.status(401).json({ error: 'Invalid email or password' });
      return;
    }

    const ok = await verifyPassword(parsed.data.password, user.password_hash);
    if (!ok) {
      res.status(401).json({ error: 'Invalid email or password' });
      return;
    }

    if (user.is_suspended) {
      const expired = user.suspended_until && new Date(user.suspended_until).getTime() <= Date.now();
      if (expired) {
        await execute(
          `UPDATE users SET is_suspended = 0, suspended_reason = NULL, suspended_at = NULL, suspended_until = NULL, updated_at = datetime('now') WHERE id = ?`,
          [user.id]
        );
      } else {
        const reasonText = user.suspended_reason
          ? `Your account has been suspended: ${user.suspended_reason}`
          : 'Your account has been suspended. Contact support.';
        res.status(403).json({
          error: reasonText,
          code: 'ACCOUNT_SUSPENDED',
          suspended_reason: user.suspended_reason,
          suspended_until: user.suspended_until,
        });
        return;
      }
    }

    await execute(`UPDATE users SET is_verified = 1, last_login_at = datetime('now') WHERE id = ?`, [user.id]);
    await provisionUserDefaults(user.id, user.full_name, user.email);

    const token = signJwt({ userId: user.id, email: user.email, role: user.role });
    setPersistentAuthCookie(res, token);

    res.json({
      token,
      user: {
        id: user.id,
        full_name: user.full_name,
        email: user.email,
        username: user.username,
        user_code: user.user_code,
        avatar_url: user.avatar_url,
        role: user.role,
        is_verified: 1,
        onboarding_completed: user.onboarding_completed,
      },
    });
  } catch (err: any) {
    console.error('Login error:', err);
    res.status(500).json({ error: err?.message || 'Login failed' });
  }
});

router.get('/me', requireAuth, async (req: Request, res: Response) => {
  const userId = req.user!.id;
  const [userProfile, businessProfile, publicProfile] = await Promise.all([
    queryOne(`SELECT * FROM user_profiles WHERE user_id = ?`, [userId]),
    queryOne(`SELECT * FROM business_profiles WHERE user_id = ?`, [userId]),
    queryOne(`SELECT * FROM public_profiles WHERE user_id = ?`, [userId]),
  ]);

  const refreshedToken = signJwt({
    userId: req.user!.id,
    email: req.user!.email,
    role: req.user!.role,
  });
  setPersistentAuthCookie(res, refreshedToken);

  res.json({
    token: refreshedToken,
    user: req.user,
    userProfile,
    businessProfile,
    publicProfile,
  });
});

router.post('/logout', async (req: Request, res: Response) => {
  try {
    const authHeader = req.headers.authorization;
    const token =
      (authHeader && authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null) ||
      req.cookies?.linkwell_token;
    const { fcmToken, endpoint } = (req.body || {}) as { fcmToken?: string; endpoint?: string };

    if (token) {
      try {
        const payload = verifyJwt(token);
        if (payload?.userId) {
          if (fcmToken) {
            await execute(`DELETE FROM push_subscriptions WHERE user_id = ? AND fcm_token = ?`, [
              payload.userId,
              fcmToken,
            ]);
          }
          if (endpoint) {
            await execute(`DELETE FROM push_subscriptions WHERE user_id = ? AND endpoint = ?`, [
              payload.userId,
              endpoint,
            ]);
          }
          await execute(
            `UPDATE users SET is_online = 0, last_seen_at = datetime('now') WHERE id = ?`,
            [payload.userId]
          ).catch(() => {});
        }
      } catch {
        // ignore invalid/expired token on logout
      }
    }
  } catch {
    // ignore cleanup errors
  }

  res.clearCookie('linkwell_token', {
    httpOnly: true,
    sameSite: 'lax',
    secure: env.NODE_ENV === 'production',
    path: '/',
  });
  res.json({ message: 'Logged out successfully' });
});

// Forgot Password — send 6-digit OTP to registered email
router.post('/forgot-password', authLimiter, async (req: Request, res: Response) => {
  const schema = z.object({
    email: z.string().email('Please enter a valid registered email address').toLowerCase().trim(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.errors[0]?.message || 'Valid email is required' });
    return;
  }

  const email = parsed.data.email;
  const user = await queryOne<{ id: string; full_name: string; email: string }>(
    `SELECT id, full_name, email FROM users WHERE lower(email) = ? AND deleted_at IS NULL`,
    [email]
  );

  if (!user) {
    res.status(404).json({ error: 'No account found with this registered email address.' });
    return;
  }

  // Read OTP expiry from site_settings (default 5 min)
  let expiryMinutes = 5;
  try {
    const setting = await queryOne<{ value: string }>(`SELECT value FROM site_settings WHERE key = 'otp_expiry_minutes'`);
    if (setting?.value && Number(setting.value) >= 1) expiryMinutes = Number(setting.value);
  } catch {}

  const otp = String(Math.floor(100000 + Math.random() * 900000));
  const otpHash = await hashPassword(otp);
  const expiresAt = new Date(Date.now() + expiryMinutes * 60 * 1000).toISOString();

  await execute(
    `UPDATE email_otps SET used = 1 WHERE lower(email) = ? AND purpose = 'reset_password' AND used = 0`,
    [email]
  );
  await execute(
    `INSERT INTO email_otps (id, user_id, email, otp_hash, purpose, expires_at, attempts, used)
     VALUES (?, ?, ?, ?, 'reset_password', ?, 0, 0)`,
    [uuidv4(), user.id, email, otpHash, expiresAt]
  );

  const emailResult = await sendOtpEmail(user.email, user.full_name, otp);
  res.json({
    message: emailResult.sent
      ? `A 6-digit OTP has been sent to ${user.email}.`
      : `OTP generated for ${user.email} (email delivery not configured in this environment).`,
    expiresInMinutes: expiryMinutes,
    ...(emailResult.devOtp ? { devOtp: emailResult.devOtp } : {}),
  });
});

// Reset Password — verify 6-digit OTP & set new password
router.post('/reset-password', authLimiter, async (req: Request, res: Response) => {
  const schema = z.object({
    email: z.string().email().toLowerCase().trim(),
    otp: z.string().regex(/^\d{6}$/, 'Enter the 6-digit OTP'),
    newPassword: z.string().min(8, 'New password must be at least 8 characters').max(100),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.errors[0]?.message || 'Invalid reset request' });
    return;
  }

  const { email, otp, newPassword } = parsed.data;
  let maxAttempts = 5;
  try {
    const setting = await queryOne<{ value: string }>(`SELECT value FROM site_settings WHERE key = 'otp_max_attempts'`);
    if (setting?.value && Number(setting.value) >= 1) maxAttempts = Number(setting.value);
  } catch {}

  const record = await queryOne<{
    id: string;
    user_id: string;
    otp_hash: string;
    expires_at: string;
    attempts: number;
  }>(
    `SELECT id, user_id, otp_hash, expires_at, attempts
     FROM email_otps
     WHERE lower(email) = ? AND purpose = 'reset_password' AND used = 0
     ORDER BY created_at DESC LIMIT 1`,
    [email]
  );

  if (!record) {
    res.status(400).json({ error: 'No active OTP found. Please request a new OTP.' });
    return;
  }
  if (new Date(record.expires_at).getTime() < Date.now()) {
    await execute(`UPDATE email_otps SET used = 1 WHERE id = ?`, [record.id]);
    res.status(400).json({ error: 'OTP has expired. Please request a new one.' });
    return;
  }
  if (record.attempts >= maxAttempts) {
    await execute(`UPDATE email_otps SET used = 1 WHERE id = ?`, [record.id]);
    res.status(429).json({ error: 'Too many invalid attempts. Please request a new OTP.' });
    return;
  }

  const valid = await verifyPassword(otp, record.otp_hash);
  if (!valid) {
    await execute(`UPDATE email_otps SET attempts = attempts + 1 WHERE id = ?`, [record.id]);
    res.status(400).json({ error: 'Invalid OTP code. Please check your email and try again.' });
    return;
  }

  const newHash = await hashPassword(newPassword);
  await execute(`UPDATE users SET password_hash = ?, updated_at = datetime('now') WHERE id = ?`, [newHash, record.user_id]);
  await execute(`UPDATE email_otps SET used = 1 WHERE id = ?`, [record.id]);

  res.json({ message: 'Password reset successfully. You can now log in.' });
});

export default router;
