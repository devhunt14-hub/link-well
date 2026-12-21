import { Router, Request, Response } from 'express';
import { v4 as uuidv4 } from 'uuid';
import multer from 'multer';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { execute, queryAll, queryOne } from '../db/client.js';
import { requireAuth } from '../middleware/auth.js';
import { createNotification, logActivity } from '../services/activity.js';
import { sendFcmToUser } from '../services/fcm.js';
import { emitToUser } from '../services/realtime.js';

const router = Router();
let checkedMessageCols = false;
let checkedPresenceCols = false;

async function ensurePresenceColumns() {
  if (checkedPresenceCols) return;
  for (const col of [
    `ALTER TABLE users ADD COLUMN is_online INTEGER NOT NULL DEFAULT 0`,
    `ALTER TABLE users ADD COLUMN last_seen_at TEXT`,
  ]) {
    try {
      await execute(col);
    } catch {
      // Column already exists
    }
  }
  checkedPresenceCols = true;
}

function parseUtcMs(ts?: string | null): number {
  if (!ts) return 0;
  const normalized = ts.includes('T')
    ? (ts.endsWith('Z') || /[+-]\d{2}:?\d{2}$/.test(ts) ? ts : `${ts}Z`)
    : `${ts.replace(' ', 'T')}Z`;
  const ms = Date.parse(normalized);
  return Number.isNaN(ms) ? 0 : ms;
}

function computeIsOnline(isOnlineFlag: unknown, lastSeenAt?: string | null): boolean {
  if (Number(isOnlineFlag) !== 1) return false;
  const ms = parseUtcMs(lastSeenAt);
  if (!ms) return false;
  return Date.now() - ms < 60_000;
}

async function ensureMessageReadColumn() {
  if (checkedMessageCols) return;
  for (const col of [
    `ALTER TABLE connection_messages ADD COLUMN is_read INTEGER NOT NULL DEFAULT 0`,
    `ALTER TABLE connection_messages ADD COLUMN deleted_for_sender INTEGER NOT NULL DEFAULT 0`,
    `ALTER TABLE connection_messages ADD COLUMN deleted_for_everyone INTEGER NOT NULL DEFAULT 0`,
    `ALTER TABLE connection_messages ADD COLUMN reply_to_id TEXT`,
    `ALTER TABLE connection_messages ADD COLUMN reply_to_preview TEXT`,
    `ALTER TABLE connection_messages ADD COLUMN reply_to_sender TEXT`,
  ]) {
    try {
      await execute(col);
    } catch {
      // Column already exists
    }
  }
  checkedMessageCols = true;
}

const chatUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
});

router.get('/', requireAuth, async (req: Request, res: Response) => {
  const userId = req.user!.id;
  await ensureMessageReadColumn();

  const [connections, sentRequests, receivedRequests, rejectedRequests, unreadRow, userLeads] = await Promise.all([
    queryAll(
      `SELECT c.id, c.connected_user_id, c.event_id, c.event_name, c.meeting_notes, c.created_at,
              u.full_name, u.username, u.user_code, up.designation, up.bio, up.avatar_url, bp.business_name, bp.business_category, bp.website, bp.services_offered,
              CASE WHEN pp.show_email = 1 THEN u.email ELSE NULL END as email,
              CASE WHEN pp.show_phone = 1 THEN u.mobile ELSE NULL END as phone
       FROM connections c
       JOIN users u ON u.id = c.connected_user_id
       LEFT JOIN user_profiles up ON up.user_id = u.id
       LEFT JOIN business_profiles bp ON bp.user_id = u.id
       LEFT JOIN public_profiles pp ON pp.user_id = u.id
       WHERE c.user_id = ?
       ORDER BY c.created_at DESC`,
      [userId]
    ),
    queryAll(
      `SELECT cr.*, u.full_name as recipient_name, bp.business_name as recipient_business, up.designation as recipient_designation
       FROM connection_requests cr
       JOIN users u ON u.id = cr.recipient_id
       LEFT JOIN business_profiles bp ON bp.user_id = u.id
       LEFT JOIN user_profiles up ON up.user_id = u.id
       WHERE cr.sender_id = ? AND cr.status = 'pending'
       ORDER BY cr.created_at DESC`,
      [userId]
    ),
    queryAll(
      `SELECT cr.*, u.full_name as sender_name, u.username as sender_username, u.user_code as sender_user_code,
              bp.business_name as sender_business, up.designation as sender_designation, up.avatar_url as sender_avatar
       FROM connection_requests cr
       JOIN users u ON u.id = cr.sender_id
       LEFT JOIN business_profiles bp ON bp.user_id = u.id
       LEFT JOIN user_profiles up ON up.user_id = u.id
       WHERE cr.recipient_id = ? AND cr.status = 'pending'
       ORDER BY cr.created_at DESC`,
      [userId]
    ),
    queryAll(
      `SELECT cr.*, u.full_name as other_name, bp.business_name as other_business
       FROM connection_requests cr
       JOIN users u ON u.id = CASE WHEN cr.sender_id = ? THEN cr.recipient_id ELSE cr.sender_id END
       LEFT JOIN business_profiles bp ON bp.user_id = u.id
       WHERE (cr.sender_id = ? OR cr.recipient_id = ?) AND cr.status = 'rejected'
       ORDER BY cr.responded_at DESC`,
      [userId, userId, userId]
    ),
    queryOne<{ cnt: number }>(
      `SELECT COUNT(*) as cnt FROM connection_messages WHERE recipient_id = ? AND COALESCE(is_read, 0) = 0 AND COALESCE(deleted_for_everyone, 0) = 0`,
      [userId]
    ),
    queryAll<{ lead_name: string; phone: string | null; email: string | null }>(
      `SELECT lead_name, phone, email FROM leads WHERE user_id = ?`,
      [userId]
    ),
  ]);

  const enrichedConnections = (connections as any[]).map((c) => {
    const moved = (userLeads || []).some(
      (l) =>
        (c.email && l.email && c.email.toLowerCase() === l.email.toLowerCase()) ||
        (c.phone && l.phone && c.phone === l.phone) ||
        (c.full_name && l.lead_name && c.full_name.toLowerCase() === l.lead_name.toLowerCase())
    );
    return { ...c, isLeadMoved: moved };
  });

  res.json({
    connections: enrichedConnections,
    sentRequests,
    receivedRequests,
    rejectedRequests,
    unreadMessagesCount: Number(unreadRow?.cnt ?? 0),
  });
});

router.post('/presence/ping', requireAuth, async (req: Request, res: Response) => {
  await ensurePresenceColumns();
  await execute(`UPDATE users SET is_online = 1, last_seen_at = datetime('now') WHERE id = ?`, [req.user!.id]);
  res.json({ ok: true });
});

router.post('/presence/offline', requireAuth, async (req: Request, res: Response) => {
  await ensurePresenceColumns();
  await execute(`UPDATE users SET is_online = 0, last_seen_at = datetime('now') WHERE id = ?`, [req.user!.id]);
  res.json({ ok: true });
});

router.get('/conversations', requireAuth, async (req: Request, res: Response) => {
  const userId = req.user!.id;
  await ensureMessageReadColumn();
  await ensurePresenceColumns();
  const connections = await queryAll<any>(
    `SELECT c.id, c.connected_user_id, u.full_name, u.username, u.user_code, u.is_online, u.last_seen_at,
            up.avatar_url, up.designation, up.bio, bp.business_name
     FROM connections c
     JOIN users u ON u.id = c.connected_user_id
     LEFT JOIN user_profiles up ON up.user_id = u.id
     LEFT JOIN business_profiles bp ON bp.user_id = u.id
     WHERE c.user_id = ?`,
    [userId]
  );

  const rawAllMsgs = await queryAll<any>(
    `SELECT * FROM connection_messages
     WHERE sender_id = ? OR recipient_id = ?`,
    [userId, userId]
  );
  const allMsgs = [...rawAllMsgs].sort((a, b) => parseUtcMs(b.created_at) - parseUtcMs(a.created_at));

  const latestByUser = new Map<string, any>();
  const unreadByUser = new Map<string, number>();
  for (const m of allMsgs) {
    const otherId = m.sender_id === userId ? m.recipient_id : m.sender_id;
    if (!latestByUser.has(otherId)) {
      latestByUser.set(otherId, m);
    }
    if (m.recipient_id === userId && !m.is_read) {
      unreadByUser.set(otherId, (unreadByUser.get(otherId) || 0) + 1);
    }
  }

  const recentConversations: any[] = [];
  const suggestions: any[] = [];

  for (const conn of connections) {
    const withPresence = {
      ...conn,
      is_online: computeIsOnline(conn.is_online, conn.last_seen_at),
      last_seen_at: conn.last_seen_at || null,
    };
    const lastMsg = latestByUser.get(conn.connected_user_id);
    if (lastMsg) {
      recentConversations.push({
        ...withPresence,
        lastMessage: lastMsg,
        unreadCount: unreadByUser.get(conn.connected_user_id) || 0,
      });
    } else {
      suggestions.push(withPresence);
    }
  }

  recentConversations.sort((a, b) =>
    String(b.lastMessage.created_at).localeCompare(String(a.lastMessage.created_at))
  );

  res.json({
    recentConversations,
    suggestions:
      suggestions.length > 0
        ? suggestions
        : connections.slice(0, 6).map((conn) => ({
            ...conn,
            is_online: computeIsOnline(conn.is_online, conn.last_seen_at),
            last_seen_at: conn.last_seen_at || null,
          })),
  });
});

router.get('/profile/:targetId', requireAuth, async (req: Request, res: Response) => {
  const viewerId = req.user!.id;
  const targetId = String(req.params.targetId) === 'me' ? viewerId : String(req.params.targetId);

  const profile = await queryOne<any>(
    `SELECT u.id, u.full_name, u.username, u.user_code,
            ${targetId === viewerId ? 'u.email, u.mobile,' : ''}
            up.designation, up.bio, up.avatar_url, up.city,
            bp.business_name, bp.business_category, bp.website, bp.services_offered, bp.address, bp.gstin
     FROM users u
     LEFT JOIN user_profiles up ON up.user_id = u.id
     LEFT JOIN business_profiles bp ON bp.user_id = u.id
     WHERE u.id = ?`,
    [targetId]
  );
  if (!profile) {
    res.status(404).json({ error: 'Profile not found' });
    return;
  }

  const [followersRow, followingRow, contactsRow, connRow, followsViewerRow, pendingRow] = await Promise.all([
    queryOne<{ cnt: number }>(`SELECT COUNT(*) as cnt FROM connections WHERE connected_user_id = ?`, [targetId]),
    queryOne<{ cnt: number }>(`SELECT COUNT(*) as cnt FROM connections WHERE user_id = ?`, [targetId]),
    queryOne<{ cnt: number }>(`SELECT COUNT(*) as cnt FROM contacts WHERE user_id = ?`, [targetId]),
    queryOne<{ id: string }>(`SELECT id FROM connections WHERE user_id = ? AND connected_user_id = ?`, [viewerId, targetId]),
    queryOne<{ id: string }>(`SELECT id FROM connections WHERE user_id = ? AND connected_user_id = ?`, [targetId, viewerId]),
    queryOne<{ id: string }>(`SELECT id FROM connection_requests WHERE sender_id = ? AND recipient_id = ? AND status = 'pending'`, [viewerId, targetId]),
  ]);

  res.json({
    profile: {
      ...profile,
      contactsCount: Number(contactsRow?.cnt ?? 0),
      followersCount: Number(followersRow?.cnt ?? 0),
      followingCount: Number(followingRow?.cnt ?? 0),
      connectionId: connRow?.id || null,
      isConnected: Boolean(connRow),
      followsViewer: Boolean(followsViewerRow),
      hasPendingRequest: Boolean(pendingRow),
    },
  });
});

router.get('/profile/:targetId/follows', requireAuth, async (req: Request, res: Response) => {
  const viewerId = req.user!.id;
  const targetId = String(req.params.targetId) === 'me' ? viewerId : String(req.params.targetId);

  const [followerRows, followingRows, viewerConns, viewerFollowers, viewerPending] = await Promise.all([
    queryAll<any>(
      `SELECT u.id, u.full_name, u.username, u.user_code, up.avatar_url, up.designation, bp.business_name
       FROM connections c
       JOIN users u ON u.id = c.user_id
       LEFT JOIN user_profiles up ON up.user_id = u.id
       LEFT JOIN business_profiles bp ON bp.user_id = u.id
       WHERE c.connected_user_id = ?
       ORDER BY u.full_name ASC`,
      [targetId]
    ),
    queryAll<any>(
      `SELECT u.id, u.full_name, u.username, u.user_code, up.avatar_url, up.designation, bp.business_name
       FROM connections c
       JOIN users u ON u.id = c.connected_user_id
       LEFT JOIN user_profiles up ON up.user_id = u.id
       LEFT JOIN business_profiles bp ON bp.user_id = u.id
       WHERE c.user_id = ?
       ORDER BY u.full_name ASC`,
      [targetId]
    ),
    queryAll<{ id: string; connected_user_id: string }>(
      `SELECT id, connected_user_id FROM connections WHERE user_id = ?`,
      [viewerId]
    ),
    queryAll<{ user_id: string }>(
      `SELECT user_id FROM connections WHERE connected_user_id = ?`,
      [viewerId]
    ),
    queryAll<{ recipient_id: string }>(
      `SELECT recipient_id FROM connection_requests WHERE sender_id = ? AND status = 'pending'`,
      [viewerId]
    ),
  ]);

  const connMap = new Map(viewerConns.map((c) => [c.connected_user_id, c.id]));
  const followerSet = new Set(viewerFollowers.map((f) => f.user_id));
  const pendingSet = new Set(viewerPending.map((p) => p.recipient_id));

  const enrich = (rows: any[]) =>
    rows.map((r) => ({
      ...r,
      isSelf: r.id === viewerId,
      isConnected: connMap.has(r.id),
      followsViewer: followerSet.has(r.id),
      connectionId: connMap.get(r.id) || null,
      hasPendingRequest: pendingSet.has(r.id),
    }));

  res.json({
    followers: enrich(followerRows),
    following: enrich(followingRows),
  });
});

// Connect Back / Follow Back (only marks as Following once clicked)
router.post('/follow-back', requireAuth, async (req: Request, res: Response) => {
  const viewerId = req.user!.id;
  const { targetUserId } = req.body as { targetUserId?: string };

  if (!targetUserId || targetUserId === viewerId) {
    res.status(400).json({ error: 'Valid targetUserId is required' });
    return;
  }

  const existing = await queryOne<{ id: string }>(
    `SELECT id FROM connections WHERE user_id = ? AND connected_user_id = ?`,
    [viewerId, targetUserId]
  );

  if (!existing) {
    await execute(
      `INSERT OR IGNORE INTO connections (id, user_id, connected_user_id) VALUES (?, ?, ?)`,
      [uuidv4(), viewerId, targetUserId]
    );
  }

  await execute(
    `UPDATE connection_requests SET status = 'accepted', responded_at = datetime('now')
     WHERE sender_id = ? AND recipient_id = ? AND status = 'pending'`,
    [targetUserId, viewerId]
  );

  await createNotification({
    userId: targetUserId,
    type: 'connection_accepted',
    title: 'Connected Back',
    message: `${req.user!.full_name} connected back with you on Lead Note`,
    link: '/network?tab=profile',
    metadata: { userId: viewerId },
  });

  emitToUser(viewerId, 'network:changed', { action: 'follow_back', targetUserId });
  emitToUser(targetUserId, 'network:changed', { action: 'follow_back', userId: viewerId });

  res.json({ message: 'Following', isConnected: true });
});

// Instagram-style user search & related users discovery
router.get('/search', requireAuth, async (req: Request, res: Response) => {
  const userId = req.user!.id;
  const rawQ = String(req.query.q || '').trim().toLowerCase().replace(/^@/, '');

  const [myConnections, myPending, myProfile, allUsers] = await Promise.all([
    queryAll<{ connected_user_id: string }>(`SELECT connected_user_id FROM connections WHERE user_id = ?`, [userId]),
    queryAll<{ recipient_id: string }>(`SELECT recipient_id FROM connection_requests WHERE sender_id = ? AND status = 'pending'`, [userId]),
    queryOne<{ city: string | null; business_category: string | null }>(
      `SELECT up.city, bp.business_category
       FROM users u
       LEFT JOIN user_profiles up ON up.user_id = u.id
       LEFT JOIN business_profiles bp ON bp.user_id = u.id
       WHERE u.id = ?`,
      [userId]
    ),
    queryAll<{
      id: string;
      full_name: string;
      username: string | null;
      user_code: string | null;
      designation: string | null;
      bio: string | null;
      avatar_url: string | null;
      city: string | null;
      business_name: string | null;
      business_category: string | null;
      services_offered: string | null;
    }>(
      `SELECT u.id, u.full_name, u.username, u.user_code,
              up.designation, up.bio, up.avatar_url, up.city,
              bp.business_name, bp.business_category, bp.services_offered
       FROM users u
       LEFT JOIN user_profiles up ON up.user_id = u.id
       LEFT JOIN business_profiles bp ON bp.user_id = u.id
       LEFT JOIN public_profiles pp ON pp.user_id = u.id
       WHERE u.id != ? AND u.is_verified = 1 AND u.is_suspended = 0 AND COALESCE(pp.is_public, 1) = 1
       ORDER BY u.created_at DESC LIMIT 100`,
      [userId]
    ),
  ]);

  const connectedSet = new Set(myConnections.map((c) => c.connected_user_id));
  const pendingSet = new Set(myPending.map((p) => p.recipient_id));

  const enrich = (u: (typeof allUsers)[number]) => ({
    ...u,
    isConnected: connectedSet.has(u.id),
    hasPendingRequest: pendingSet.has(u.id),
  });

  // Find 2nd-degree connections (connections of my connections)
  let related: Array<ReturnType<typeof enrich> & { mutualCount: number; mutualNames: string[] }> = [];
  if (myConnections.length > 0) {
    const secondDegreeRows = await queryAll<{
      suggested_id: string;
      mutual_id: string;
      mutual_name: string;
    }>(
      `SELECT c2.connected_user_id AS suggested_id, c1.connected_user_id AS mutual_id, u.full_name AS mutual_name
       FROM connections c1
       JOIN connections c2 ON c2.user_id = c1.connected_user_id
       JOIN users u ON u.id = c1.connected_user_id
       WHERE c1.user_id = ? AND c2.connected_user_id != ?`,
      [userId, userId]
    );

    const mutualMap = new Map<string, { count: number; names: string[] }>();
    for (const row of secondDegreeRows) {
      if (connectedSet.has(row.suggested_id)) continue;
      const entry = mutualMap.get(row.suggested_id) || { count: 0, names: [] };
      entry.count += 1;
      if (row.mutual_name && !entry.names.includes(row.mutual_name)) {
        entry.names.push(row.mutual_name);
      }
      mutualMap.set(row.suggested_id, entry);
    }

    const userById = new Map(allUsers.map((u) => [u.id, u]));
    related = Array.from(mutualMap.entries())
      .map(([uid, info]) => {
        const u = userById.get(uid);
        if (!u) return null;
        return {
          ...enrich(u),
          isConnected: false,
          mutualCount: info.count,
          mutualNames: info.names.slice(0, 2),
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null)
      .sort((a, b) => b.mutualCount - a.mutualCount)
      .slice(0, 20);
  }

  const matches = rawQ
    ? allUsers
        .filter((u) =>
          [u.username, u.user_code, u.id, u.full_name, u.business_name, u.designation, u.business_category, u.services_offered]
            .some((field) => String(field || '').toLowerCase().includes(rawQ))
        )
        .map(enrich)
    : [];

  res.json({ results: matches, related });
});

router.post('/requests', requireAuth, async (req: Request, res: Response) => {
  const senderId = req.user!.id;
  const { recipientId, eventId, eventName, message } = req.body as {
    recipientId: string;
    eventId?: string;
    eventName?: string;
    message?: string;
  };

  if (!recipientId || recipientId === senderId) {
    res.status(400).json({ error: 'Valid recipient is required' });
    return;
  }

  const existingConn = await queryOne(
    `SELECT id FROM connections WHERE user_id = ? AND connected_user_id = ?`,
    [senderId, recipientId]
  );
  if (existingConn) {
    res.status(409).json({ error: 'Already connected with this user' });
    return;
  }

  const existingReq = await queryOne(
    `SELECT id FROM connection_requests WHERE sender_id = ? AND recipient_id = ? AND status = 'pending'`,
    [senderId, recipientId]
  );
  if (existingReq) {
    res.status(409).json({ error: 'Connection request already pending' });
    return;
  }

  let resolvedEventName = eventName || null;
  if (eventId) {
    const ev = await queryOne<{ name: string }>(`SELECT name FROM networking_events WHERE id = ? AND user_id = ?`, [eventId, senderId]);
    if (ev) resolvedEventName = ev.name;
  }

  const id = uuidv4();
  await execute(
    `INSERT INTO connection_requests (id, sender_id, recipient_id, event_id, event_name, message, status) VALUES (?, ?, ?, ?, ?, ?, 'pending')`,
    [id, senderId, recipientId, eventId || null, resolvedEventName, message || null]
  );

  await createNotification({
    userId: recipientId,
    type: 'connection_request',
    title: 'New Connection Request',
    message: `${req.user!.full_name} wants to connect with you on Lead Note`,
    link: '/network',
    metadata: { requestId: id, senderId },
  });

  emitToUser(recipientId, 'network:changed', { action: 'request_received', requestId: id });
  emitToUser(senderId, 'network:changed', { action: 'request_sent', requestId: id });

  res.status(201).json({ message: 'Connection request sent', requestId: id });
});

router.post('/requests/:id/respond', requireAuth, async (req: Request, res: Response) => {
  const userId = req.user!.id;
  const { decision } = req.body as { decision: 'accept' | 'reject' };
  if (decision !== 'accept' && decision !== 'reject') {
    res.status(400).json({ error: 'Decision must be accept or reject' });
    return;
  }

  const request = await queryOne<{
    id: string;
    sender_id: string;
    recipient_id: string;
    event_id: string | null;
    event_name: string | null;
    status: string;
  }>(`SELECT * FROM connection_requests WHERE id = ? AND recipient_id = ?`, [String(req.params.id), userId]);

  if (!request || request.status !== 'pending') {
    res.status(404).json({ error: 'Pending connection request not found' });
    return;
  }

  const nextStatus = decision === 'accept' ? 'accepted' : 'rejected';
  await execute(
    `UPDATE connection_requests SET status = ?, responded_at = datetime('now') WHERE id = ?`,
    [nextStatus, request.id]
  );

  if (decision === 'accept') {
    await execute(
      `INSERT OR IGNORE INTO connections (id, user_id, connected_user_id, event_id, event_name) VALUES (?, ?, ?, ?, ?)`,
      [uuidv4(), userId, request.sender_id, request.event_id, request.event_name]
    );
    await execute(
      `INSERT OR IGNORE INTO connections (id, user_id, connected_user_id, event_id, event_name) VALUES (?, ?, ?, ?, ?)`,
      [uuidv4(), request.sender_id, userId, null, request.event_name]
    );

    await createNotification({
      userId: request.sender_id,
      type: 'connection_request',
      title: 'Connection Accepted',
      message: `${req.user!.full_name} accepted your connection request`,
      link: '/network',
    });

    await logActivity({
      userId,
      entityType: 'connection',
      entityId: request.sender_id,
      action: 'accepted',
      description: `Connected with user via Lead Note Network`,
    });
  }

  emitToUser(userId, 'network:changed', { action: nextStatus });
  emitToUser(request.sender_id, 'network:changed', { action: nextStatus });

  res.json({ message: `Connection request ${nextStatus}` });
});

router.put('/connections/:id/notes', requireAuth, async (req: Request, res: Response) => {
  const { meeting_notes } = req.body as { meeting_notes: string };
  await execute(
    `UPDATE connections SET meeting_notes = ? WHERE id = ? AND user_id = ?`,
    [meeting_notes || '', String(req.params.id), req.user!.id]
  );
  res.json({ message: 'Connection notes updated' });
});

router.delete('/connections/:id', requireAuth, async (req: Request, res: Response) => {
  const conn = await queryOne<{ connected_user_id: string }>(
    `SELECT connected_user_id FROM connections WHERE id = ? AND user_id = ?`,
    [String(req.params.id), req.user!.id]
  );
  if (conn) {
    await execute(`DELETE FROM connections WHERE user_id = ? AND connected_user_id = ?`, [req.user!.id, conn.connected_user_id]);
    await execute(`DELETE FROM connections WHERE user_id = ? AND connected_user_id = ?`, [conn.connected_user_id, req.user!.id]);
  }
  emitToUser(req.user!.id, 'network:changed', { action: 'removed' });
  res.json({ message: 'Connection removed' });
});

// Connection Chat: Text, Voice & Photos
router.get('/messages/:otherUserId', requireAuth, async (req: Request, res: Response) => {
  const userId = req.user!.id;
  const otherId = String(req.params.otherUserId);
  await ensureMessageReadColumn();
  await ensurePresenceColumns();

  const conn = await queryOne(
    `SELECT id FROM connections WHERE user_id = ? AND connected_user_id = ?`,
    [userId, otherId]
  );
  if (!conn) {
    res.status(403).json({ error: 'You can only message accepted connections' });
    return;
  }

  const unreadCheck = await queryOne<{ cnt: number }>(
    `SELECT COUNT(*) as cnt FROM connection_messages WHERE sender_id = ? AND recipient_id = ? AND COALESCE(is_read, 0) = 0`,
    [otherId, userId]
  );

  if (Number(unreadCheck?.cnt ?? 0) > 0) {
    await execute(
      `UPDATE connection_messages SET is_read = 1 WHERE sender_id = ? AND recipient_id = ? AND COALESCE(is_read, 0) = 0`,
      [otherId, userId]
    );
    emitToUser(otherId, 'chat:seen', { viewerId: userId });
    emitToUser(userId, 'network:changed', { action: 'messages_seen', otherId });
  }

  const [rawMessages, peerRow] = await Promise.all([
    queryAll<any>(
      `SELECT * FROM connection_messages
       WHERE ((sender_id = ? AND recipient_id = ?) OR (sender_id = ? AND recipient_id = ?))
         AND NOT (sender_id = ? AND COALESCE(deleted_for_sender, 0) = 1)`,
      [userId, otherId, otherId, userId, userId]
    ),
    queryOne<{ is_online: number; last_seen_at: string | null }>(
      `SELECT is_online, last_seen_at FROM users WHERE id = ?`,
      [otherId]
    ),
  ]);

  const messages = [...rawMessages]
    .sort((a, b) => parseUtcMs(a.created_at) - parseUtcMs(b.created_at))
    .map((m) =>
      m.deleted_for_everyone
        ? { ...m, message_type: 'deleted', text_content: 'This message was deleted', media_url: null }
        : m
    );
  res.json({
    messages,
    peerPresence: {
      isOnline: computeIsOnline(peerRow?.is_online, peerRow?.last_seen_at),
      lastSeenAt: peerRow?.last_seen_at || null,
    },
  });
});

router.post('/messages/:otherUserId', requireAuth, chatUpload.single('media'), async (req: Request, res: Response) => {
  const userId = req.user!.id;
  const otherId = String(req.params.otherUserId);
  await ensureMessageReadColumn();

  const conn = await queryOne(
    `SELECT id FROM connections WHERE user_id = ? AND connected_user_id = ?`,
    [userId, otherId]
  );
  if (!conn) {
    res.status(403).json({ error: 'You can only message accepted connections' });
    return;
  }

  const messageType = (req.body.message_type as string) || (req.file ? (req.file.mimetype.startsWith('audio/') ? 'voice' : 'photo') : 'text');
  const textContent = String(req.body.text_content || '').trim() || null;
  const durationSeconds = req.body.duration_seconds ? Number(req.body.duration_seconds) : null;
  const replyToId = req.body.reply_to_id ? String(req.body.reply_to_id) : null;
  const replyToPreview = req.body.reply_to_preview ? String(req.body.reply_to_preview).slice(0, 140) : null;
  const replyToSender = req.body.reply_to_sender ? String(req.body.reply_to_sender).slice(0, 80) : null;
  const mediaDataUrl = typeof req.body.media_data_url === 'string' && req.body.media_data_url.startsWith('data:')
    ? req.body.media_data_url
    : null;
  const mediaUrl = mediaDataUrl || (req.file ? `data:${req.file.mimetype || 'application/octet-stream'};base64,${req.file.buffer.toString('base64')}` : null);

  if (messageType === 'text' && !textContent) {
    res.status(400).json({ error: 'Message text is required' });
    return;
  }
  if ((messageType === 'voice' || messageType === 'photo') && !mediaUrl) {
    res.status(400).json({ error: 'Media file is required for voice/photo messages' });
    return;
  }

  const id = uuidv4();
  const createdAt = new Date().toISOString();
  await execute(
    `INSERT INTO connection_messages (id, sender_id, recipient_id, message_type, text_content, media_url, duration_seconds, reply_to_id, reply_to_preview, reply_to_sender, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [id, userId, otherId, messageType, textContent, mediaUrl, durationSeconds, replyToId, replyToPreview, replyToSender, createdAt]
  );

  const msg = {
    id,
    sender_id: userId,
    recipient_id: otherId,
    message_type: messageType,
    text_content: textContent,
    media_url: mediaUrl,
    duration_seconds: durationSeconds,
    reply_to_id: replyToId,
    reply_to_preview: replyToPreview,
    reply_to_sender: replyToSender,
    is_read: 0,
    deleted_for_sender: 0,
    deleted_for_everyone: 0,
    created_at: createdAt,
  };
  emitToUser(otherId, 'chat:message', msg);
  emitToUser(userId, 'chat:message', msg);

  const preview =
    messageType === 'voice'
      ? 'Sent a voice message'
      : messageType === 'photo'
        ? 'Sent a photo'
        : textContent || 'Sent a message';
  await sendFcmToUser(otherId, {
    title: req.user?.full_name ? `Message from ${req.user.full_name}` : 'New Lead Note Message',
    body: preview.slice(0, 140),
    url: '/network?tab=messages',
    tag: `chat-${userId}-${id}`,
    data: { type: 'chat', senderId: userId, messageId: id },
  }).catch(() => {});

  res.status(201).json({ message: msg });
});

router.delete('/messages/:messageId', requireAuth, async (req: Request, res: Response) => {
  const userId = req.user!.id;
  const messageId = String(req.params.messageId);
  const mode = String(req.query.mode || 'me');
  await ensureMessageReadColumn();

  const msg = await queryOne<{ id: string; sender_id: string; recipient_id: string }>(
    `SELECT id, sender_id, recipient_id FROM connection_messages WHERE id = ?`,
    [messageId]
  );
  if (!msg || msg.sender_id !== userId) {
    res.status(404).json({ error: 'Message not found or not owned by you' });
    return;
  }

  if (mode === 'everyone') {
    await execute(
      `UPDATE connection_messages SET deleted_for_everyone = 1, text_content = NULL, media_url = NULL WHERE id = ?`,
      [messageId]
    );
    emitToUser(msg.recipient_id, 'chat:deleted', { messageId, mode: 'everyone' });
    emitToUser(userId, 'chat:deleted', { messageId, mode: 'everyone' });
  } else {
    await execute(
      `UPDATE connection_messages SET deleted_for_sender = 1 WHERE id = ?`,
      [messageId]
    );
  }

  res.json({ message: 'Message deleted', mode });
});

router.delete('/conversations/:otherUserId', requireAuth, async (req: Request, res: Response) => {
  const userId = req.user!.id;
  const otherId = String(req.params.otherUserId);
  await ensureMessageReadColumn();

  await execute(
    `UPDATE connection_messages SET deleted_for_sender = 1 WHERE sender_id = ? AND recipient_id = ?`,
    [userId, otherId]
  );
  await execute(
    `DELETE FROM connection_messages WHERE sender_id = ? AND recipient_id = ? AND deleted_for_sender = 1`,
    [userId, otherId]
  );
  await execute(
    `DELETE FROM connection_messages WHERE sender_id = ? AND recipient_id = ?`,
    [otherId, userId]
  );

  emitToUser(userId, 'network:changed', { action: 'conversation_deleted', otherId });
  res.json({ message: 'Messages deleted' });
});

let checkedCallTable = false;
async function ensureCallTable() {
  if (checkedCallTable) return;
  await execute(`
    CREATE TABLE IF NOT EXISTS call_sessions (
      id TEXT PRIMARY KEY,
      caller_id TEXT NOT NULL,
      callee_id TEXT NOT NULL,
      caller_name TEXT,
      caller_avatar TEXT,
      offer_sdp TEXT,
      answer_sdp TEXT,
      caller_candidates TEXT NOT NULL DEFAULT '[]',
      callee_candidates TEXT NOT NULL DEFAULT '[]',
      status TEXT NOT NULL DEFAULT 'ringing',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    )
  `);
  await execute(`
    CREATE TABLE IF NOT EXISTS call_candidates (
      id TEXT PRIMARY KEY,
      call_id TEXT NOT NULL,
      sender_id TEXT NOT NULL,
      candidate_json TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    )
  `);
  checkedCallTable = true;
}

router.post('/calls/start', requireAuth, async (req: Request, res: Response) => {
  const callerId = req.user!.id;
  const { calleeId, offerSdp } = req.body as { calleeId?: string; offerSdp?: string };
  if (!calleeId || !offerSdp) {
    res.status(400).json({ error: 'calleeId and offerSdp are required' });
    return;
  }
  await ensureCallTable();

  const conn = await queryOne(
    `SELECT id FROM connections WHERE user_id = ? AND connected_user_id = ?`,
    [callerId, calleeId]
  );
  if (!conn) {
    res.status(403).json({ error: 'You can only call connected users' });
    return;
  }

  await execute(
    `UPDATE call_sessions SET status = 'ended', updated_at = datetime('now') WHERE caller_id = ? AND status IN ('ringing', 'active')`,
    [callerId]
  );

  const callerProfile = await queryOne<{ avatar_url: string | null }>(
    `SELECT avatar_url FROM user_profiles WHERE user_id = ?`,
    [callerId]
  );

  const id = uuidv4();
  const nowIso = new Date().toISOString();
  await execute(
    `INSERT INTO call_sessions (id, caller_id, callee_id, caller_name, caller_avatar, offer_sdp, status, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, 'ringing', ?, ?)`,
    [id, callerId, calleeId, req.user!.full_name, callerProfile?.avatar_url || null, offerSdp, nowIso, nowIso]
  );

  const call = {
    id,
    caller_id: callerId,
    callee_id: calleeId,
    caller_name: req.user!.full_name,
    caller_avatar: callerProfile?.avatar_url || null,
    offer_sdp: offerSdp,
    answer_sdp: null,
    caller_candidates: '[]',
    callee_candidates: '[]',
    status: 'ringing',
    created_at: nowIso,
    updated_at: nowIso,
  };
  emitToUser(calleeId, 'call:incoming', call);
  await sendFcmToUser(calleeId, {
    title: `Incoming Call from ${req.user!.full_name}`,
    body: 'Tap to answer voice call on Lead Note',
    url: `/network?tab=messages&incomingCall=${id}`,
    tag: `linkwell-call-${id}`,
    data: { type: 'call', callId: id, callerId },
  }).catch(() => {});
  res.status(201).json({ call });
});

router.get('/calls/incoming', requireAuth, async (req: Request, res: Response) => {
  await ensureCallTable();
  const call = await queryOne(
    `SELECT * FROM call_sessions
     WHERE callee_id = ? AND status = 'ringing' AND created_at >= datetime('now', '-90 seconds')
     ORDER BY created_at DESC LIMIT 1`,
    [req.user!.id]
  );
  res.json({ call: call || null });
});

router.get('/calls/:callId', requireAuth, async (req: Request, res: Response) => {
  await ensureCallTable();
  const userId = req.user!.id;
  const call = await queryOne<any>(
    `SELECT * FROM call_sessions WHERE id = ? AND (caller_id = ? OR callee_id = ?)`,
    [String(req.params.callId), userId, userId]
  );
  if (!call) {
    res.status(404).json({ error: 'Call session not found' });
    return;
  }
  const candRows = await queryAll<{ sender_id: string; candidate_json: string }>(
    `SELECT sender_id, candidate_json FROM call_candidates WHERE call_id = ? ORDER BY created_at ASC`,
    [call.id]
  );
  const callerCandidates = candRows
    .filter((r) => r.sender_id === call.caller_id)
    .map((r) => JSON.parse(r.candidate_json));
  const calleeCandidates = candRows
    .filter((r) => r.sender_id === call.callee_id)
    .map((r) => JSON.parse(r.candidate_json));

  res.json({
    call: {
      ...call,
      callerCandidates,
      calleeCandidates,
    },
  });
});

router.post('/calls/:callId/answer', requireAuth, async (req: Request, res: Response) => {
  await ensureCallTable();
  const userId = req.user!.id;
  const { answerSdp } = req.body as { answerSdp?: string };
  if (!answerSdp) {
    res.status(400).json({ error: 'answerSdp is required' });
    return;
  }
  const call = await queryOne<any>(
    `SELECT * FROM call_sessions WHERE id = ? AND callee_id = ?`,
    [String(req.params.callId), userId]
  );
  if (!call) {
    res.status(404).json({ error: 'Call session not found' });
    return;
  }
  await execute(
    `UPDATE call_sessions SET answer_sdp = ?, status = 'active', updated_at = datetime('now') WHERE id = ?`,
    [answerSdp, call.id]
  );
  emitToUser(call.caller_id, 'call:answered', { callId: call.id, answerSdp });
  res.json({ message: 'Call answered' });
});

router.post('/calls/:callId/candidate', requireAuth, async (req: Request, res: Response) => {
  await ensureCallTable();
  const userId = req.user!.id;
  const { candidate } = req.body as { candidate?: any };
  if (!candidate) {
    res.status(400).json({ error: 'candidate is required' });
    return;
  }
  const call = await queryOne<any>(
    `SELECT id FROM call_sessions WHERE id = ? AND (caller_id = ? OR callee_id = ?)`,
    [String(req.params.callId), userId, userId]
  );
  if (!call) {
    res.status(404).json({ error: 'Call session not found' });
    return;
  }
  await execute(
    `INSERT INTO call_candidates (id, call_id, sender_id, candidate_json) VALUES (?, ?, ?, ?)`,
    [uuidv4(), call.id, userId, JSON.stringify(candidate)]
  );
  res.json({ ok: true });
});

router.post('/calls/:callId/end', requireAuth, async (req: Request, res: Response) => {
  await ensureCallTable();
  await ensureMessageReadColumn();
  const userId = req.user!.id;
  const { reason, durationSeconds } = (req.body || {}) as { reason?: 'ended' | 'rejected'; durationSeconds?: number };
  const call = await queryOne<any>(
    `SELECT * FROM call_sessions WHERE id = ? AND (caller_id = ? OR callee_id = ?)`,
    [String(req.params.callId), userId, userId]
  );
  if (!call) {
    res.status(404).json({ error: 'Call session not found' });
    return;
  }

  const nextStatus = reason === 'rejected' ? 'rejected' : 'ended';
  emitToUser(call.caller_id, 'call:ended', { callId: call.id, status: nextStatus });
  emitToUser(call.callee_id, 'call:ended', { callId: call.id, status: nextStatus });

  if (call.status !== 'ended' && call.status !== 'rejected') {
    await execute(
      `UPDATE call_sessions SET status = ?, updated_at = datetime('now') WHERE id = ?`,
      [nextStatus, call.id]
    );

    const dur = Math.max(0, Math.round(Number(durationSeconds || 0)));
    const mins = Math.floor(dur / 60).toString().padStart(2, '0');
    const secs = (dur % 60).toString().padStart(2, '0');
    const callText =
      call.status === 'active'
        ? `Voice Call â€¢ ${mins}:${secs}`
        : nextStatus === 'rejected'
        ? 'Declined Voice Call'
        : 'Missed Voice Call';

    const msgId = uuidv4();
    const callCreatedAt = new Date().toISOString();
    await execute(
      `INSERT INTO connection_messages (id, sender_id, recipient_id, message_type, text_content, duration_seconds, is_read, created_at)
       VALUES (?, ?, ?, 'call', ?, ?, 1, ?)`,
      [msgId, call.caller_id, call.callee_id, callText, dur, callCreatedAt]
    );
    const callMsg = await queryOne(`SELECT * FROM connection_messages WHERE id = ?`, [msgId]);
    emitToUser(call.caller_id, 'chat:message', callMsg);
    emitToUser(call.callee_id, 'chat:message', callMsg);
  }

  res.json({ message: 'Call ended' });
});

export default router;
