import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bell, MessageSquare, X } from 'lucide-react';
import { playNotificationPopSound } from '../lib/alarmAudio';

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

export function HeadsUpNotification() {
  const navigate = useNavigate();
  const [items, setItems] = useState<ActiveHeadsUp[]>([]);
  const recentTagsRef = useRef<Map<string, number>>(new Map());
  const touchStartYRef = useRef<number | null>(null);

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
        onHeadsUp(new CustomEvent('linkwell:headsup', { detail: ev.data.payload }));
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

  return (
    <div className="fixed top-4 inset-x-3 sm:left-auto sm:right-4 sm:w-[370px] z-[200] flex flex-col gap-2 pointer-events-none">
      {items.map((item) => {
        const isMessage = item.url?.includes('messages') || item.type === 'chat' || item.title?.toLowerCase().includes('message');
        return (
          <div
            key={item.uid}
            onClick={() => {
              dismiss(item.uid);
              if (item.url) navigate(item.url);
            }}
            onTouchStart={(e) => {
              touchStartYRef.current = e.touches[0]?.clientY ?? null;
            }}
            onTouchEnd={(e) => {
              const startY = touchStartYRef.current;
              const endY = e.changedTouches[0]?.clientY ?? null;
              if (startY !== null && endY !== null && startY - endY > 28) {
                dismiss(item.uid);
              }
              touchStartYRef.current = null;
            }}
            className="pointer-events-auto cursor-pointer rounded-2xl bg-slate-900 text-white border border-slate-700/80 shadow-2xl px-4 py-3.5 flex items-start gap-3 hover:bg-slate-800 transition-all duration-200"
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
