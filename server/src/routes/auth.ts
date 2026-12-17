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
  verifyOtpHash,
  verifyPassword,
} from '../utils/crypto.js';
import { sendOtpEmail } from '../services/email.js';
import { env } from '../config/env.js';
import { requireAuth } from '../middleware/auth.js';

const router = Router();

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  message: { error: 'Too many authentication requests. Please try again later.' },
});

const otpLimiter = rateLimit({
  windowMs: 5 * 60 * 1000,
  max: 15,
  message: { error: 'Too many OTP attempts. Please wait a few minutes.' },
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

export async function provisionUserDefaults(userId: string, fullName: string, email: string) {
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

async function createAndSendOtp(userId: string, email: string, fullName: string) {
  // Invalidate any previous active OTPs
  await execute(
    `UPDATE email_otps SET is_invalidated = 1 WHERE user_id = ? AND is_used = 0 AND is_invalidated = 0`,
    [userId]
  );

  const otp = generateOtp(6);
  const otpHash = hashOtp(otp);
  const expiresAt = new Date(Date.now() + 5 * 60 * 1000).toISOString();

  await execute(
    `INSERT INTO email_otps (id, user_id, email, otp_hash, expires_at) VALUES (?, ?, ?, ?, ?)`,
    [uuidv4(), userId, email, otpHash, expiresAt]
  );

  return sendOtpEmail(email, fullName, otp);
}

router.post('/register', authLimiter, async (req: Request, res: Response) => {
  try {
    const parsed = registerSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.errors[0]?.message || 'Invalid registration data' });
      return;
    }

    const { fullName, email, mobile, password } = parsed.data;
    const existing = await queryOne<{ id: string; is_verified: number }>(
      `SELECT id, is_verified FROM users WHERE email = ?`,
      [email]
    );

    const passwordHash = await hashPassword(password);
    let userId: string;

    if (existing) {
      if (existing.is_verified) {
        res.status(409).json({ error: 'An account with this email already exists. Please log in.' });
        return;
      }
      userId = existing.id;
      await execute(
        `UPDATE users SET full_name = ?, mobile = ?, password_hash = ?, updated_at = datetime('now') WHERE id = ?`,
        [fullName, mobile, passwordHash, userId]
      );
    } else {
      userId = uuidv4();
      // First registered user can be admin if desired, default is 'user'
      await execute(
        `INSERT INTO users (id, full_name, email, mobile, password_hash, role, is_verified) VALUES (?, ?, ?, ?, ?, 'user', 0)`,
        [userId, fullName, email, mobile, passwordHash]
      );
    }

    const emailResult = await createAndSendOtp(userId, email, fullName);

    res.status(201).json({
      message: 'Registration successful. Please verify the 6-digit OTP sent to your email.',
      email,
      expiresInSeconds: 300,
      resendCooldownSeconds: 60,
      ...(emailResult.devOtp ? { devOtp: emailResult.devOtp } : {}),
    });
  } catch (err) {
    console.error('Register error:', err);
    res.status(500).json({ error: 'Failed to register user' });
  }
});

router.post('/verify-otp', otpLimiter, async (req: Request, res: Response) => {
  try {
    const schema = z.object({
      email: z.string().email().toLowerCase().trim(),
      otp: z.string().length(6, 'OTP must be 6 digits').regex(/^\d{6}$/, 'OTP must be 6 digits'),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.errors[0]?.message || 'Invalid OTP format' });
      return;
    }

    const { email, otp } = parsed.data;
    const user = await queryOne<{
      id: string;
      full_name: string;
      email: string;
      role: 'user' | 'admin';
      onboarding_completed: number;
    }>(`SELECT id, full_name, email, role, onboarding_completed FROM users WHERE email = ?`, [email]);

    if (!user) {
      res.status(404).json({ error: 'Account not found for this email' });
      return;
    }

    const record = await queryOne<{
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

    if (!record) {
      res.status(400).json({ error: 'No active OTP found. Please request a new OTP.' });
      return;
    }

    if (new Date(record.expires_at).getTime() < Date.now()) {
      await execute(`UPDATE email_otps SET is_invalidated = 1 WHERE id = ?`, [record.id]);
      res.status(400).json({ error: 'OTP has expired. Please request a new OTP.' });
      return;
    }

    if (record.attempts >= record.max_attempts) {
      await execute(`UPDATE email_otps SET is_invalidated = 1 WHERE id = ?`, [record.id]);
      res.status(400).json({ error: 'Maximum incorrect attempts reached. Please request a new OTP.' });
      return;
    }

    const valid = verifyOtpHash(otp, record.otp_hash);
    if (!valid) {
      const nextAttempts = record.attempts + 1;
      const invalidate = nextAttempts >= record.max_attempts ? 1 : 0;
      await execute(
        `UPDATE email_otps SET attempts = ?, is_invalidated = ? WHERE id = ?`,
        [nextAttempts, invalidate, record.id]
      );
      const remaining = Math.max(0, record.max_attempts - nextAttempts);
      res.status(400).json({
        error: remaining > 0
          ? `Incorrect OTP. ${remaining} attempt(s) remaining.`
          : 'Maximum incorrect attempts reached. Please request a new OTP.',
      });
      return;
    }

    await execute(`UPDATE email_otps SET is_used = 1 WHERE id = ?`, [record.id]);
    await execute(
      `UPDATE users SET is_verified = 1, last_login_at = datetime('now'), updated_at = datetime('now') WHERE id = ?`,
      [user.id]
    );
    await provisionUserDefaults(user.id, user.full_name, user.email);

    const token = signJwt({ userId: user.id, email: user.email, role: user.role });
    res.cookie('linkwell_token', token, {
      httpOnly: true,
      sameSite: 'lax',
      secure: env.NODE_ENV === 'production',
      maxAge: 7 * 24 * 60 * 60 * 1000,
    });

    res.json({
      message: 'Email verified successfully',
      token,
      user: {
        id: user.id,
        full_name: user.full_name,
        email: user.email,
        role: user.role,
        is_verified: 1,
        onboarding_completed: user.onboarding_completed,
      },
    });
  } catch (err) {
    console.error('Verify OTP error:', err);
    res.status(500).json({ error: 'OTP verification failed' });
  }
});

router.post('/resend-otp', otpLimiter, async (req: Request, res: Response) => {
  try {
    const schema = z.object({ email: z.string().email().toLowerCase().trim() });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Valid email is required' });
      return;
    }

    const user = await queryOne<{ id: string; full_name: string; email: string; is_verified: number }>(
      `SELECT id, full_name, email, is_verified FROM users WHERE email = ?`,
      [parsed.data.email]
    );

    if (!user) {
      res.status(404).json({ error: 'Account not found' });
      return;
    }
    if (user.is_verified) {
      res.status(400).json({ error: 'Account is already verified. Please log in.' });
      return;
    }

    const latestOtp = await queryOne<{ created_at: string }>(
      `SELECT created_at FROM email_otps WHERE user_id = ? ORDER BY created_at DESC LIMIT 1`,
      [user.id]
    );
    if (latestOtp) {
      const elapsedSec = (Date.now() - new Date(latestOtp.created_at + 'Z').getTime()) / 1000;
      if (elapsedSec < 60 && elapsedSec >= 0) {
        const wait = Math.ceil(60 - elapsedSec);
        res.status(429).json({ error: `Please wait ${wait} seconds before requesting a new OTP.`, retryAfterSeconds: wait });
        return;
      }
    }

    const emailResult = await createAndSendOtp(user.id, user.email, user.full_name);
    res.json({
      message: 'A new 6-digit OTP has been sent to your email.',
      expiresInSeconds: 300,
      resendCooldownSeconds: 60,
      ...(emailResult.devOtp ? { devOtp: emailResult.devOtp } : {}),
    });
  } catch (err) {
    console.error('Resend OTP error:', err);
    res.status(500).json({ error: 'Failed to resend OTP' });
  }
});

router.post('/login', authLimiter, async (req: Request, res: Response) => {
  try {
    const schema = z.object({
      email: z.string().email().toLowerCase().trim(),
      password: z.string().min(1, 'Password is required'),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.errors[0]?.message || 'Invalid credentials' });
      return;
    }

    const user = await queryOne<{
      id: string;
      full_name: string;
      email: string;
      password_hash: string | null;
      role: 'user' | 'admin';
      is_verified: number;
      is_suspended: number;
      onboarding_completed: number;
    }>(
      `SELECT id, full_name, email, password_hash, role, is_verified, is_suspended, onboarding_completed FROM users WHERE email = ?`,
      [parsed.data.email]
    );

    if (!user || !user.password_hash) {
      res.status(401).json({ error: 'Invalid email or password' });
      return;
    }

    const ok = await verifyPassword(parsed.data.password, user.password_hash);
    if (!ok) {
      res.status(401).json({ error: 'Invalid email or password' });
      return;
    }

    if (user.is_suspended) {
      res.status(403).json({ error: 'Your account has been suspended. Contact support.' });
      return;
    }

    if (!user.is_verified) {
      res.status(403).json({
        error: 'Email verification required before accessing the dashboard.',
        code: 'EMAIL_NOT_VERIFIED',
        email: user.email,
      });
      return;
    }

    await execute(`UPDATE users SET last_login_at = datetime('now') WHERE id = ?`, [user.id]);
    await provisionUserDefaults(user.id, user.full_name, user.email);

    const token = signJwt({ userId: user.id, email: user.email, role: user.role });
    res.cookie('linkwell_token', token, {
      httpOnly: true,
      sameSite: 'lax',
      secure: env.NODE_ENV === 'production',
      maxAge: 7 * 24 * 60 * 60 * 1000,
    });

    res.json({
      token,
      user: {
        id: user.id,
        full_name: user.full_name,
        email: user.email,
        role: user.role,
        is_verified: user.is_verified,
        onboarding_completed: user.onboarding_completed,
      },
    });
  } catch (err) {
    console.error('Login error:', err);
    res.status(500).json({ error: 'Login failed' });
  }
});

// Google OAuth2 redirect
router.get('/google', (req: Request, res: Response) => {
  if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET) {
    res.status(503).json({
      error: 'Google OAuth is not configured on the server. Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in .env.',
    });
    return;
  }
  const params = new URLSearchParams({
    client_id: env.GOOGLE_CLIENT_ID,
    redirect_uri: env.GOOGLE_CALLBACK_URL,
    response_type: 'code',
    scope: 'openid email profile',
    access_type: 'offline',
    prompt: 'select_account',
  });
  res.redirect(`https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`);
});

router.get('/google/callback', async (req: Request, res: Response) => {
  try {
    const code = String(req.query.code || '');
    if (!code) {
      res.redirect(`${env.CLIENT_URL}/login?error=google_auth_cancelled`);
      return;
    }

    const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code,
        client_id: env.GOOGLE_CLIENT_ID,
        client_secret: env.GOOGLE_CLIENT_SECRET,
        redirect_uri: env.GOOGLE_CALLBACK_URL,
        grant_type: 'authorization_code',
      }),
    });
    const tokenData = (await tokenRes.json()) as { access_token?: string };
    if (!tokenData.access_token) {
      res.redirect(`${env.CLIENT_URL}/login?error=google_token_failed`);
      return;
    }

    const userInfoRes = await fetch('https://www.googleapis.com/oauth2/v2/userinfo', {
      headers: { Authorization: `Bearer ${tokenData.access_token}` },
    });
    const profile = (await userInfoRes.json()) as {
      id: string;
      email: string;
      name: string;
      picture?: string;
    };

    if (!profile.email) {
      res.redirect(`${env.CLIENT_URL}/login?error=google_email_missing`);
      return;
    }

    const email = profile.email.toLowerCase();
    let user = await queryOne<{
      id: string;
      full_name: string;
      email: string;
      role: 'user' | 'admin';
      is_suspended: number;
      onboarding_completed: number;
    }>(`SELECT id, full_name, email, role, is_suspended, onboarding_completed FROM users WHERE email = ?`, [email]);

    if (!user) {
      const userId = uuidv4();
      await execute(
        `INSERT INTO users (id, full_name, email, google_id, role, is_verified, last_login_at) VALUES (?, ?, ?, ?, 'user', 1, datetime('now'))`,
        [userId, profile.name || email.split('@')[0], email, profile.id]
      );
      await provisionUserDefaults(userId, profile.name || email.split('@')[0], email);
      if (profile.picture) {
        await execute(`UPDATE user_profiles SET avatar_url = ? WHERE user_id = ?`, [profile.picture, userId]);
      }
      user = {
        id: userId,
        full_name: profile.name || email.split('@')[0],
        email,
        role: 'user',
        is_suspended: 0,
        onboarding_completed: 0,
      };
    } else {
      if (user.is_suspended) {
        res.redirect(`${env.CLIENT_URL}/login?error=account_suspended`);
        return;
      }
      await execute(
        `UPDATE users SET google_id = COALESCE(google_id, ?), is_verified = 1, last_login_at = datetime('now') WHERE id = ?`,
        [profile.id, user.id]
      );
      await provisionUserDefaults(user.id, user.full_name, user.email);
    }

    const token = signJwt({ userId: user.id, email: user.email, role: user.role });
    res.cookie('linkwell_token', token, {
      httpOnly: true,
      sameSite: 'lax',
      secure: env.NODE_ENV === 'production',
      maxAge: 7 * 24 * 60 * 60 * 1000,
    });

    const target = user.onboarding_completed ? '/dashboard' : '/onboarding';
    res.redirect(`${env.CLIENT_URL}/oauth-callback?token=${encodeURIComponent(token)}&next=${encodeURIComponent(target)}`);
  } catch (err) {
    console.error('Google OAuth callback error:', err);
    res.redirect(`${env.CLIENT_URL}/login?error=google_oauth_error`);
  }
});

router.get('/me', requireAuth, async (req: Request, res: Response) => {
  const userId = req.user!.id;
  const userProfile = await queryOne(`SELECT * FROM user_profiles WHERE user_id = ?`, [userId]);
  const businessProfile = await queryOne(`SELECT * FROM business_profiles WHERE user_id = ?`, [userId]);
  const publicProfile = await queryOne(`SELECT * FROM public_profiles WHERE user_id = ?`, [userId]);
  res.json({
    user: req.user,
    userProfile,
    businessProfile,
    publicProfile,
  });
});

router.post('/logout', (_req: Request, res: Response) => {
  res.clearCookie('linkwell_token');
  res.json({ message: 'Logged out successfully' });
});

export default router;
