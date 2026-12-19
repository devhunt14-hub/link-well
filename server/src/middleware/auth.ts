import { Request, Response, NextFunction } from 'express';
import { verifyJwt } from '../utils/crypto.js';
import { queryOne, execute } from '../db/client.js';

const lastPresenceUpdate = new Map<string, number>();

export interface AuthUser {
  id: string;
  email: string;
  full_name: string;
  username?: string | null;
  user_code?: string | null;
  avatar_url?: string | null;
  role: 'user' | 'admin';
  is_verified: number;
  is_suspended: number;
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
    const user = await queryOne<AuthUser>(
      `SELECT u.id, u.email, u.full_name, u.username, u.user_code, up.avatar_url, u.role, u.is_verified, u.is_suspended, u.onboarding_completed
       FROM users u
       LEFT JOIN user_profiles up ON up.user_id = u.id
       WHERE u.id = ?`,
      [decoded.userId]
    );

    if (!user) {
      res.status(401).json({ error: 'User not found' });
      return;
    }

    if (user.is_suspended) {
      res.status(403).json({ error: 'Account is suspended. Please contact support.' });
      return;
    }

    if (!user.is_verified) {
      res.status(403).json({ error: 'Email verification required before accessing the dashboard', code: 'EMAIL_NOT_VERIFIED' });
      return;
    }

    req.user = user;
    const nowMs = Date.now();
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
