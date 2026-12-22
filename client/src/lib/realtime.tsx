import { useEffect } from 'react';
import { io, Socket } from 'socket.io-client';
import { useQueryClient } from '@tanstack/react-query';
import { useAuthStore, AlarmPayload } from '../store/authStore';
import { api } from './api';
import { subscribeForegroundMessages } from './firebaseMessaging';
import { showOsNotification, syncFcmTokenIfGranted } from './pushNotifications';

export function RealtimeBridge() {
  const token = useAuthStore((s) => s.token);
  const user = useAuthStore((s) => s.user);
  const setConnected = useAuthStore((s) => s.setConnected);
  const pushAlarm = useAuthStore((s) => s.pushAlarm);
  const removeAlarm = useAuthStore((s) => s.removeAlarm);
  const setAlarms = useAuthStore((s) => s.setAlarms);
  const queryClient = useQueryClient();

  useEffect(() => {
    if (!token || !user) return;

    void syncFcmTokenIfGranted();

    let unsubFcm: (() => void) | null = null;
    void subscribeForegroundMessages((payload) => {
      const data = payload.data || {};
      const title = payload.notification?.title || data.title || 'Lead Note';
      const body = payload.notification?.body || data.body || '';
      const url = data.url || '/dashboard';
      const tag = data.tag || data.notificationId;

      queryClient.invalidateQueries({ queryKey: ['notifications'] });
      queryClient.invalidateQueries({ queryKey: ['chat-messages'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });

      if (title || body) {
        void showOsNotification(title, body, url, { tag });
      }
    }).then((unsub) => {
      unsubFcm = unsub;
    });

    // Fetch & poll active ringing alarms + schedule exact timeout for next due reminder (non-admin only)
    let exactAlarmTimer: number | null = null;
    const isAdmin = user.role === 'admin';
    const fetchActiveAlarms = () => {
      if (isAdmin) {
        setAlarms([]);
        return;
      }
      api<{ alarms: AlarmPayload[]; nextTriggerAt?: string | null }>('/alarms/active')
        .then((res) => {
          setAlarms(res.alarms || []);
          if (exactAlarmTimer !== null) {
            window.clearTimeout(exactAlarmTimer);
            exactAlarmTimer = null;
          }
          if (res.nextTriggerAt) {
            const delay = new Date(res.nextTriggerAt).getTime() - Date.now() + 50;
            if (delay > 0 && delay <= 3_600_000) {
              exactAlarmTimer = window.setTimeout(fetchActiveAlarms, delay);
            }
          }
        })
        .catch(() => {});
    };
    fetchActiveAlarms();
    const alarmPollId = window.setInterval(fetchActiveAlarms, 5_000);

    // Presence heartbeat (WhatsApp-style online / last seen across serverless & Socket.IO)
    const pingOnline = () => {
      if (document.visibilityState === 'hidden') return;
      api('/network/presence/ping', { method: 'POST' }).catch(() => {});
    };
    const markOffline = () => {
      try {
        void fetch('/api/network/presence/offline', {
          method: 'POST',
          keepalive: true,
          headers: { Authorization: `Bearer ${token}` },
        });
      } catch {
        // ignore
      }
    };
    pingOnline();
    const presencePollId = window.setInterval(pingOnline, 25000);
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        pingOnline();
        queryClient.invalidateQueries({ queryKey: ['network-conversations'] });
      } else {
        markOffline();
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('pagehide', markOffline);

    const socket: Socket = io('/', {
      auth: { token },
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 1500,
    });

    const bc = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('linkwell-sync') : null;
    if (bc) {
      bc.onmessage = (ev) => {
        if (ev.data?.type === 'invalidate' && ev.data.key) {
          queryClient.invalidateQueries({ queryKey: [ev.data.key] });
        }
        if (ev.data?.type === 'alarm:resolved' && ev.data.alarmId) {
          removeAlarm(ev.data.alarmId);
        }
      };
    }

    const invalidateAndBroadcast = (keys: string[]) => {
      keys.forEach((k) => {
        queryClient.invalidateQueries({ queryKey: [k] });
        bc?.postMessage({ type: 'invalidate', key: k });
      });
    };

    socket.on('connect', () => {
      setConnected(true);
      invalidateAndBroadcast(['dashboard']);
    });

    socket.on('disconnect', () => {
      setConnected(false);
    });

    socket.on('contacts:changed', () => invalidateAndBroadcast(['contacts', 'dashboard', 'events', 'analytics']));
    socket.on('events:changed', () => invalidateAndBroadcast(['events', 'event-invites-received', 'event-invites-sent', 'dashboard', 'analytics']));
    socket.on('network:changed', () => invalidateAndBroadcast(['network', 'user-search', 'dashboard', 'notifications']));
    socket.on('meetings:changed', () => {
      invalidateAndBroadcast(['meetings', 'dashboard', 'analytics']);
      fetchActiveAlarms();
    });
    socket.on('followups:changed', () => invalidateAndBroadcast(['followups', 'dashboard']));
    socket.on('leads:changed', () => invalidateAndBroadcast(['leads', 'dashboard', 'analytics']));
    socket.on('customers:changed', () => invalidateAndBroadcast(['customers', 'dashboard', 'analytics']));
    socket.on('tasks:changed', () => invalidateAndBroadcast(['tasks', 'dashboard']));
    socket.on('quotations:changed', () => invalidateAndBroadcast(['quotations', 'quotation', 'dashboard', 'analytics']));
    socket.on('invoices:changed', () => invalidateAndBroadcast(['invoices', 'invoice', 'dashboard', 'analytics']));
    socket.on('notifications:changed', () => invalidateAndBroadcast(['notifications']));
    socket.on('notification:new', (notif: any) => {
      invalidateAndBroadcast(['notifications', 'dashboard']);
      if (notif?.title || notif?.message) {
        void showOsNotification(notif.title || 'Lead Note', notif.message || '', notif.link || '/dashboard', {
          tag: notif.id ? `notif-${notif.id}` : undefined,
          type: notif.type,
        });
      }
    });
    socket.on('activity:new', () => invalidateAndBroadcast(['dashboard']));
    socket.on('chat:message', (msg: any) => {
      if (msg && msg.sender_id && msg.recipient_id) {
        const partnerId = msg.sender_id === user.id ? msg.recipient_id : msg.sender_id;
        queryClient.setQueryData<{ messages: any[]; peerPresence?: any }>(['chat-messages', partnerId], (old) => {
          if (!old) return old;
          const filtered = old.messages.filter(
            (m) => m.id !== msg.id && !(typeof m.id === 'string' && m.id.startsWith('temp-') && m.sender_id === msg.sender_id && m.text_content === msg.text_content)
          );
          return { ...old, messages: [...filtered, msg] };
        });
      }
      invalidateAndBroadcast(['network-conversations', 'notifications']);
      if (msg && msg.sender_id !== user.id) {
        const preview =
          msg.message_type === 'voice'
            ? 'Sent a voice message'
            : msg.message_type === 'photo'
              ? 'Sent a photo'
              : msg.text_content || 'Sent a message';
        void showOsNotification('New Message on Lead Note', preview, '/network?tab=messages', {
          tag: msg.id ? `chat-${msg.id}` : 'linkwell-new-message',
          type: 'chat',
        });
      }
    });

    socket.on('call:incoming', (call: any) => {
      if (call) {
        window.dispatchEvent(new CustomEvent('linkwell:incoming-call', { detail: call }));
      }
    });
    socket.on('call:ended', (data: any) => {
      window.dispatchEvent(new CustomEvent('linkwell:call-ended', { detail: data || {} }));
    });
    socket.on('site-config:changed', () => invalidateAndBroadcast(['site-config']));

    socket.on('alarm:ring', (payload: AlarmPayload) => {
      if (user.role === 'admin') return;
      pushAlarm(payload);
      invalidateAndBroadcast(['dashboard', 'notifications', 'meetings']);
      if ('Notification' in window && Notification.permission === 'granted') {
        try {
          new Notification(`UPCOMING MEETING: ${payload.contactName}`, {
            body: `${payload.purpose} at ${payload.meetingTime} | ${payload.location}`,
            icon: '/icon.svg',
            requireInteraction: true,
          });
        } catch {
          // ignore
        }
      }
    });

    socket.on('alarm:resolved', (data: { alarmId: string }) => {
      removeAlarm(data.alarmId);
      bc?.postMessage({ type: 'alarm:resolved', alarmId: data.alarmId });
      invalidateAndBroadcast(['meetings', 'dashboard']);
    });

    return () => {
      unsubFcm?.();
      if (exactAlarmTimer !== null) window.clearTimeout(exactAlarmTimer);
      window.clearInterval(alarmPollId);
      window.clearInterval(presencePollId);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('pagehide', markOffline);
      markOffline();
      socket.disconnect();
      bc?.close();
    };
  }, [token, user, queryClient, setConnected, pushAlarm, removeAlarm, setAlarms]);

  return null;
}
