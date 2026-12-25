import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Search, Send, Users, X } from 'lucide-react';
import { api } from '../lib/api';

interface SendToConnectionModalProps {
  open: boolean;
  title: string;
  subtitle?: string;
  sending?: boolean;
  onClose: () => void;
  onSend: (recipientUserId: string, recipientName: string) => void;
}

export function SendToConnectionModal({
  open,
  title,
  subtitle,
  sending = false,
  onClose,
  onSend,
}: SendToConnectionModalProps) {
  const [search, setSearch] = useState('');

  const { data, isLoading } = useQuery({
    queryKey: ['network'],
    queryFn: () => api<{ connections: any[] }>('/network'),
    enabled: open,
  });

  if (!open) return null;

  const connections = (data?.connections || []).filter((c) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return [c.full_name, c.username, c.business_name, c.designation, c.user_code]
      .some((v) => String(v || '').toLowerCase().includes(q));
  });

  return (
    <div
      className="fixed inset-0 z-[95] bg-slate-900/60 flex items-start sm:items-center justify-center ios-modal-overlay p-3"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md bg-white rounded-2xl my-auto p-4 sm:p-6 ios-modal-card space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-2 pb-2 border-b border-slate-100">
          <div className="min-w-0">
            <h2 className="font-bold text-base text-slate-900">{title}</h2>
            {subtitle && <p className="text-xs text-slate-500 truncate mt-0.5">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg bg-slate-100 cursor-pointer shrink-0"
            aria-label="Close"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="relative">
          <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search connected members..."
            className="input-field pl-9 text-xs"
          />
        </div>

        <div className="max-h-72 overflow-y-auto space-y-2 pr-0.5">
          {isLoading ? (
            <p className="text-xs text-slate-500 text-center py-6">Loading connected members...</p>
          ) : connections.length === 0 ? (
            <div className="text-center py-6 space-y-2">
              <Users className="h-7 w-7 text-slate-300 mx-auto" />
              <p className="text-xs text-slate-500">
                {search.trim()
                  ? 'No connected members match your search.'
                  : 'No connected members yet. Connect with people in Network first.'}
              </p>
              {!search.trim() && (
                <Link
                  to="/network"
                  onClick={onClose}
                  className="inline-block text-xs font-semibold text-blue-700 hover:underline"
                >
                  Open Network
                </Link>
              )}
            </div>
          ) : (
            connections.map((c) => (
              <div
                key={c.id}
                className="flex items-center justify-between gap-3 p-2.5 rounded-xl border border-slate-100 bg-slate-50/60 hover:bg-slate-50"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="h-9 w-9 rounded-full bg-blue-700 text-white text-xs font-bold flex items-center justify-center shrink-0 overflow-hidden">
                    {c.avatar_url ? (
                      <img src={c.avatar_url} alt={c.full_name} className="h-full w-full object-cover" />
                    ) : (
                      c.full_name?.charAt(0)?.toUpperCase() || '?'
                    )}
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-slate-900 truncate">{c.full_name}</p>
                    <p className="text-[11px] text-slate-500 truncate">
                      {c.business_name || c.designation || (c.username ? `@${c.username}` : c.user_code || 'Member')}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={sending}
                  onClick={() => onSend(c.connected_user_id, c.full_name)}
                  className="btn-primary px-3 py-1.5 text-xs inline-flex items-center gap-1 shrink-0 cursor-pointer disabled:opacity-60"
                >
                  <Send className="h-3 w-3" /> Send
                </button>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
