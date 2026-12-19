import { v4 as uuidv4 } from 'uuid';
import { execute } from '../db/client.js';
import { emitToUser } from './realtime.js';
import { sendFcmToUser } from './fcm.js';

export async function logActivity(params: {
  userId: string;
  entityType: string;
  entityId?: string;
  action: string;
  description: string;
  metadata?: Record<string, unknown>;
}) {
  const id = uuidv4();
  await execute(
    `INSERT INTO activity_logs (id, user_id, entity_type, entity_id, action, description, metadata) VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      params.userId,
      params.entityType,
      params.entityId ?? null,
      params.action,
      params.description,
      params.metadata ? JSON.stringify(params.metadata) : null,
    ]
  );
  emitToUser(params.userId, 'activity:new', {
    id,
    entity_type: params.entityType,
    entity_id: params.entityId,
    action: params.action,
    description: params.description,
    created_at: new Date().toISOString(),
  });
}

export async function createNotification(params: {
  userId: string;
  type: string;
  title: string;
  message: string;
  link?: string;
  metadata?: Record<string, unknown>;
}) {
  const id = uuidv4();
  await execute(
    `INSERT INTO notifications (id, user_id, type, title, message, link, metadata) VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      params.userId,
      params.type,
      params.title,
      params.message,
      params.link ?? null,
      params.metadata ? JSON.stringify(params.metadata) : null,
    ]
  );
  const payload = {
    id,
    user_id: params.userId,
    type: params.type,
    title: params.title,
    message: params.message,
    link: params.link ?? null,
    is_read: 0,
    created_at: new Date().toISOString(),
  };
  emitToUser(params.userId, 'notification:new', payload);
  await sendFcmToUser(params.userId, {
    title: params.title,
    body: params.message,
    url: params.link || '/dashboard',
    tag: `notif-${id}`,
    data: { notificationId: id, type: params.type },
  }).catch(() => {});
  return payload;
}
