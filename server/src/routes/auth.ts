import { Router, Request, Response } from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { v4 as uuidv4 } from 'uuid';
import { execute, queryOne } from '../db/client.js';
import {
  generateOtp,
  generateSecureToken,
  hashOtp,
  hashPassword,
  signJwt,
  verifyJwt,
  verifyOtpHash,
  verifyPassword,
} from '../utils/crypto.js';
import { env } from '../config/env.js';
import { requireAuth } from '../middleware/auth.js';
import { sendPasswordResetOtpEmail } from '../services/email.js';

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

router.post('/forgot-password', authLimiter, async (req: Request, res: Response) => {
  try {
    const schema = z.object({
      email: z.string().email('Valid registered email address is required').toLowerCase().trim(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.errors[0]?.message || 'Valid email is required' });
      return;
    }

    const user = await queryOne<{
      id: string;
      full_name: string;
      email: string;
      is_active: number;
      deleted_at: string | null;
    }>(
      `SELECT id, full_name, email, is_active, deleted_at FROM users WHERE lower(email) = ? AND deleted_at IS NULL`,
      [parsed.data.email]
    );

    if (!user || user.is_active === 0) {
      res.status(404).json({ error: 'No active account found with this email address' });
      return;
    }

    await execute(`UPDATE email_otps SET is_invalidated = 1 WHERE user_id = ? AND is_used = 0`, [user.id]);

    const otp = generateOtp(6);
    const otpHash = hashOtp(otp);
    await execute(
      `INSERT INTO email_otps (id, user_id, email, otp_hash, attempts, max_attempts, is_used, is_invalidated, expires_at)
       VALUES (?, ?, ?, ?, 0, 5, 0, 0, datetime('now', '+10 minutes'))`,
      [uuidv4(), user.id, user.email, otpHash]
    );

    const delivery = await sendPasswordResetOtpEmail(user.email, user.full_name, otp);
    res.json({
      message: `OTP sent to ${user.email}`,
      ...(delivery.devOtp ? { devOtp: delivery.devOtp } : {}),
    });
  } catch (err: any) {
    console.error('Forgot password error:', err);
    res.status(500).json({ error: err?.message || 'Could not send reset OTP' });
  }
});

router.post('/reset-password', authLimiter, async (req: Request, res: Response) => {
  try {
    const schema = z
      .object({
        email: z.string().email('Valid email address is required').toLowerCase().trim(),
        otp: z.string().trim().regex(/^\d{6}$/, 'Enter the 6-digit OTP'),
        newPassword: z.string().min(8, 'New password must be at least 8 characters').max(100),
        confirmPassword: z.string(),
      })
      .refine((d) => d.newPassword === d.confirmPassword, {
        message: 'Passwords do not match',
        path: ['confirmPassword'],
      });

    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.errors[0]?.message || 'Invalid reset request' });
      return;
    }

    const user = await queryOne<{ id: string; email: string; is_active: number }>(
      `SELECT id, email, is_active FROM users WHERE lower(email) = ? AND deleted_at IS NULL`,
      [parsed.data.email]
    );
    if (!user || user.is_active === 0) {
      res.status(404).json({ error: 'Account not found' });
      return;
    }

    const otpRow = await queryOne<{
      id: string;
      otp_hash: string;
      attempts: number;
      max_attempts: number;
      expires_at: string;
    }>(
      `SELECT id, otp_hash, attempts, max_attempts, expires_at
       FROM email_otps
       WHERE user_id = ? AND is_used = 0 AND is_invalidated = 0
       ORDER BY created_at DESC LIMIT 1`,
      [user.id]
    );

    if (!otpRow) {
      res.status(400).json({ error: 'No active OTP found. Please request a new OTP.' });
      return;
    }

    const expiresMs = new Date(otpRow.expires_at.replace(' ', 'T') + 'Z').getTime();
    if (Number.isNaN(expiresMs) || expiresMs <= Date.now()) {
      res.status(400).json({ error: 'OTP has expired. Please request a new OTP.' });
      return;
    }

    if (otpRow.attempts >= otpRow.max_attempts) {
      res.status(400).json({ error: 'Maximum OTP attempts exceeded. Please request a new OTP.' });
      return;
    }

    if (!verifyOtpHash(parsed.data.otp, otpRow.otp_hash)) {
      await execute(`UPDATE email_otps SET attempts = attempts + 1 WHERE id = ?`, [otpRow.id]);
      res.status(400).json({ error: 'Invalid OTP code. Please try again.' });
      return;
    }

    const newHash = await hashPassword(parsed.data.newPassword);
    await execute(`UPDATE email_otps SET is_used = 1 WHERE id = ?`, [otpRow.id]);
    await execute(
      `UPDATE users SET password_hash = ?, updated_at = datetime('now') WHERE id = ?`,
      [newHash, user.id]
    );

    res.json({ message: 'Password reset successfully. You can now log in.' });
  } catch (err: any) {
    console.error('Reset password error:', err);
    res.status(500).json({ error: err?.message || 'Could not reset password' });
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

export default router;
