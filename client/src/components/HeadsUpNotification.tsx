import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bell, MessageSquare, X } from 'lucide-react';
import { playNotificationPopSound, startAlarmSound, startCallRingtone } from '../lib/alarmAudio';
import { api } from '../lib/api';
import { useAuthStore } from '../store/authStore';

export interface HeadsUpPayload {
  id?: string;
  title: string;
  body: string;
  url?: string;
  tag?: string;
  type?: string;
}

export function showHeadsUpNotification(payload: HeadsUpPayload) {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent('linkwell:headsup', { detail: payload }));
}

interface ActiveHeadsUp extends HeadsUpPayload {
  uid: string;
}

interface DragState {
  uid: string;
  startX: number;
  startY: number;
  dx: number;
  dy: number;
}

export function HeadsUpNotification() {
  const navigate = useNavigate();
  const [items, setItems] = useState<ActiveHeadsUp[]>([]);
  const [drag, setDrag] = useState<DragState | null>(null);
  const recentTagsRef = useRef<Map<string, number>>(new Map());
  const suppressClickRef = useRef(false);

  useEffect(() => {
    const onHeadsUp = (ev: Event) => {
      const detail = (ev as CustomEvent<HeadsUpPayload>).detail;
      if (!detail || (!detail.title && !detail.body)) return;

      const dedupKey = detail.tag || `${detail.title}:${detail.body}`;
      const now = Date.now();
      const prevTime = recentTagsRef.current.get(dedupKey);
      if (prevTime && now - prevTime < 4000) return;
      recentTagsRef.current.set(dedupKey, now);

      // Prune old dedup entries
      if (recentTagsRef.current.size > 30) {
        for (const [k, t] of recentTagsRef.current.entries()) {
          if (now - t > 15000) recentTagsRef.current.delete(k);
        }
      }

      const uid = `${now}-${Math.random().toString(36).slice(2, 7)}`;
      setItems((prev) => [{ ...detail, uid }, ...prev].slice(0, 3));
      void playNotificationPopSound();

      window.setTimeout(() => {
        setItems((prev) => prev.filter((item) => item.uid !== uid));
      }, 5500);
    };

    window.addEventListener('linkwell:headsup', onHeadsUp);
    const onSwMsg = (ev: MessageEvent) => {
      if (ev.data?.type === 'linkwell:push' && ev.data.payload) {
        const p = ev.data.payload;
        if (p.type === 'call') {
          startCallRingtone();
          if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
            navigator.vibrate([1000, 300, 1000, 300, 1000, 300, 1000]);
          }
          window.dispatchEvent(new CustomEvent('linkwell:incoming-call-push', { detail: p }));
        } else if (p.type === 'alarm') {
          startAlarmSound();
          if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
            navigator.vibrate([1000, 300, 1000, 300, 1000, 300, 1000]);
          }
          void api<{ alarms: any[] }>('/alarms/active')
            .then((res) => {
              if (res?.alarms) useAuthStore.getState().setAlarms(res.alarms);
            })
            .catch(() => {});
        }
        onHeadsUp(new CustomEvent('linkwell:headsup', { detail: p }));
      }
    };
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.addEventListener('message', onSwMsg);
    }
    return () => {
      window.removeEventListener('linkwell:headsup', onHeadsUp);
      if ('serviceWorker' in navigator) {
        navigator.serviceWorker.removeEventListener('message', onSwMsg);
      }
    };
  }, []);

  if (items.length === 0) return null;

  const dismiss = (uid: string) => {
    setItems((prev) => prev.filter((item) => item.uid !== uid));
  };

  const openNotification = (item: ActiveHeadsUp, isMessage: boolean) => {
    dismiss(item.uid);
    const targetUrl = item.url || (isMessage ? '/network?tab=messages' : '/dashboard');
    if (targetUrl.startsWith('http://') || targetUrl.startsWith('https://')) {
      window.location.href = targetUrl;
    } else {
      navigate(targetUrl);
    }
  };

  return (
    <div className="fixed top-4 inset-x-3 sm:left-auto sm:right-4 sm:w-[370px] z-[200] flex flex-col gap-2 pointer-events-none">
      {items.map((item) => {
        const isMessage = Boolean(
          item.url?.includes('messages') || item.type === 'chat' || item.title?.toLowerCase().includes('message')
        );
        const isDragging = drag?.uid === item.uid;
        const dx = isDragging ? drag.dx : 0;
        const dy = isDragging ? drag.dy : 0;
        const dismissProgress = isDragging
          ? Math.abs(dx) >= Math.abs(dy)
            ? Math.min(1, Math.abs(dx) / 140)
            : dy < 0
              ? Math.min(1, Math.abs(dy) / 100)
              : 0
          : 0;

        return (
          <div
            key={item.uid}
            onClick={() => {
              if (suppressClickRef.current) {
                suppressClickRef.current = false;
                return;
              }
              openNotification(item, isMessage);
            }}
            onPointerDown={(e) => {
              if (e.button !== 0) return;
              if ((e.target as HTMLElement).closest('button')) return;
              suppressClickRef.current = false;
              e.currentTarget.setPointerCapture(e.pointerId);
              setDrag({
                uid: item.uid,
                startX: e.clientX,
                startY: e.clientY,
                dx: 0,
                dy: 0,
              });
            }}
            onPointerMove={(e) => {
              if (!isDragging) return;
              const nextDx = e.clientX - drag.startX;
              const nextDy = e.clientY - drag.startY;
              if (Math.abs(nextDx) > 8 || Math.abs(nextDy) > 8) {
                suppressClickRef.current = true;
              }
              setDrag((prev) => (prev && prev.uid === item.uid ? { ...prev, dx: nextDx, dy: nextDy } : prev));
            }}
            onPointerUp={(e) => {
              if (!isDragging) return;
              if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                e.currentTarget.releasePointerCapture(e.pointerId);
              }
              const finalDx = e.clientX - drag.startX;
              const finalDy = e.clientY - drag.startY;
              setDrag(null);

              if (Math.abs(finalDx) >= Math.abs(finalDy)) {
                if (Math.abs(finalDx) > 45) {
                  dismiss(item.uid);
                  return;
                }
              } else {
                if (finalDy < -28) {
                  dismiss(item.uid);
                  return;
                }
                if (finalDy > 32) {
                  openNotification(item, isMessage);
                  return;
                }
              }
            }}
            onPointerCancel={() => {
              if (isDragging) setDrag(null);
            }}
            style={
              isDragging
                ? {
                    transform: `translate3d(${dx}px, ${dy}px, 0)`,
                    opacity: Math.max(0.25, 1 - dismissProgress * 0.75),
                  }
                : undefined
            }
            className={`pointer-events-auto cursor-pointer touch-none select-none rounded-2xl bg-slate-900 text-white border border-slate-700/80 shadow-2xl px-4 py-3.5 flex items-start gap-3 hover:bg-slate-800 ${
              isDragging ? 'transition-none' : 'transition-all duration-200'
            }`}
          >
            <div
              className={`h-10 w-10 rounded-full flex items-center justify-center shrink-0 text-white shadow-sm ${
                isMessage ? 'bg-emerald-600' : 'bg-blue-600'
              }`}
            >
              {isMessage ? <MessageSquare className="h-5 w-5" /> : <Bell className="h-5 w-5" />}
            </div>

            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-white truncate">{item.title}</span>
                <span className="text-[10px] font-semibold text-emerald-400 shrink-0">now</span>
              </div>
              {item.body && (
                <p className="text-xs text-slate-200 line-clamp-2 mt-0.5 leading-snug">{item.body}</p>
              )}
            </div>

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                dismiss(item.uid);
              }}
              className="p-1 rounded-full text-slate-400 hover:text-white hover:bg-slate-700 shrink-0 cursor-pointer"
              title="Dismiss"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
