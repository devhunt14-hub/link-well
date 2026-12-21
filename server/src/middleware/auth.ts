import { Request, Response, NextFunction } from 'express';
import { verifyJwt } from '../utils/crypto.js';
import { queryOne, execute } from '../db/client.js';

const lastPresenceUpdate = new Map<string, number>();
const authUserCache = new Map<string, { user: AuthUser; expiresAt: number }>();
const AUTH_CACHE_TTL_MS = 15_000;

export function invalidateAuthUserCache(userId: string): void {
  authUserCache.delete(userId);
}

export interface AuthUser {
  id: string;
  email: string;
  full_name: string;
  username?: string | null;
  user_code?: string | null;
  avatar_url?: string | null;
  role: 'user' | 'admin';
  is_verified: number;
  is_active: number;
  is_suspended: number;
  suspended_reason?: string | null;
  suspended_until?: string | null;
  deleted_at?: string | null;
  onboarding_completed: number;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

export async function requireAuth(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const authHeader = req.headers.authorization;
    const cookieToken = req.cookies?.linkwell_token;
    const token = authHeader?.startsWith('Bearer ') ? authHeader.slice(7) : cookieToken;

    if (!token) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }

    const decoded = verifyJwt(token);
    const nowMs = Date.now();
    const cached = authUserCache.get(decoded.userId);
    let user: AuthUser | null = cached && cached.expiresAt > nowMs ? cached.user : null;

    if (!user) {
      user = (await queryOne<AuthUser>(
        `SELECT u.id, u.email, u.full_name, u.username, u.user_code, up.avatar_url, u.role, u.is_verified, u.is_active, u.is_suspended, u.suspended_reason, u.suspended_until, u.deleted_at, u.onboarding_completed
         FROM users u
         LEFT JOIN user_profiles up ON up.user_id = u.id
         WHERE u.id = ?`,
        [decoded.userId]
      )) ?? null;
      if (user) {
        authUserCache.set(decoded.userId, { user, expiresAt: nowMs + AUTH_CACHE_TTL_MS });
      }
    }

    if (!user || user.deleted_at || user.is_active === 0) {
      res.status(401).json({ error: 'User not found or account deleted' });
      return;
    }

    if (user.is_suspended) {
      if (user.suspended_until && new Date(user.suspended_until).getTime() <= nowMs) {
        await execute(
          `UPDATE users SET is_suspended = 0, suspended_reason = NULL, suspended_at = NULL, suspended_until = NULL, updated_at = datetime('now') WHERE id = ?`,
          [user.id]
        );
        user = { ...user, is_suspended: 0, suspended_reason: null, suspended_until: null };
        authUserCache.set(user.id, { user, expiresAt: nowMs + AUTH_CACHE_TTL_MS });
      } else {
        const msg = user.suspended_reason
          ? `Account is suspended: ${user.suspended_reason}`
          : 'Account is suspended. Please contact support.';
        res.status(403).json({
          error: msg,
          code: 'ACCOUNT_SUSPENDED',
          suspended_reason: user.suspended_reason || null,
          suspended_until: user.suspended_until || null,
        });
        return;
      }
    }

    if (!user.is_verified) {
      res.status(403).json({ error: 'Email verification required before accessing the dashboard', code: 'EMAIL_NOT_VERIFIED' });
      return;
    }

    req.user = user;
    const prevMs = lastPresenceUpdate.get(user.id) || 0;
    if (nowMs - prevMs > 15_000) {
      lastPresenceUpdate.set(user.id, nowMs);
      void execute(
        `UPDATE users SET is_online = 1, last_seen_at = datetime('now') WHERE id = ?`,
        [user.id]
      ).catch(() => {});
    }
    next();
  } catch {
    res.status(401).json({ error: 'Invalid or expired session token' });
  }
}

export function requireAdmin(req: Request, res: Response, next: NextFunction): void {
  if (!req.user || req.user.role !== 'admin') {
    res.status(403).json({ error: 'Admin access required' });
    return;
  }
  next();
}
