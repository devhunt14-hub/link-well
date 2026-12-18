import { FormEvent, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  CalendarPlus,
  Check,
  Image as ImageIcon,
  MessageSquare,
  Mic,
  Plus,
  Search,
  Send,
  Square,
  TrendingUp,
  UserMinus,
  UserPlus,
  X,
} from 'lucide-react';
import { api } from '../lib/api';
import { useAuthStore } from '../store/authStore';

function Avatar({ name, url, ring = false }: { name?: string; url?: string | null; ring?: boolean }) {
  const inner = (
    <div className="h-11 w-11 rounded-full bg-blue-100 text-blue-800 font-bold flex items-center justify-center shrink-0 overflow-hidden border-2 border-white">
      {url ? <img src={url} alt={name || 'User'} className="h-full w-full object-cover" /> : (name?.charAt(0)?.toUpperCase() || 'U')}
    </div>
  );
  return ring ? <div className="ig-ring shrink-0">{inner}</div> : inner;
}

export function NetworkPage() {
  const [tab, setTab] = useState<'connections' | 'discover' | 'invites' | 'requests'>('connections');
  const [searchQ, setSearchQ] = useState('');
  const [activeChat, setActiveChat] = useState<any>(null);
  const [inviteModalUser, setInviteModalUser] = useState<any>(null);
  const [selectedEventId, setSelectedEventId] = useState('');
  const [showQuickEvent, setShowQuickEvent] = useState(false);
  const [quickEvent, setQuickEvent] = useState({ name: '', event_date: new Date().toISOString().slice(0, 10), location: '' });

  const [textInput, setTextInput] = useState('');
  const [recording, setRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [chatError, setChatError] = useState('');
  const [sending, setSending] = useState(false);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  const user = useAuthStore((s) => s.user);
  const queryClient = useQueryClient();
  const navigate = useNavigate();

  const { data, isLoading } = useQuery({
    queryKey: ['network'],
    queryFn: () => api<{ connections: any[]; sentRequests: any[]; receivedRequests: any[]; rejectedRequests: any[] }>('/network'),
  });

  const { data: searchData } = useQuery({
    queryKey: ['user-search', searchQ],
    queryFn: () => api<{ results: any[]; related: any[] }>(`/network/search?q=${encodeURIComponent(searchQ)}`),
    enabled: tab === 'discover',
  });

  const { data: eventsData } = useQuery({
    queryKey: ['events'],
    queryFn: () => api<{ events: any[] }>('/events'),
  });

  const { data: receivedInvitesData } = useQuery({
    queryKey: ['event-invites-received'],
    queryFn: () => api<{ invites: any[] }>('/events/invites/received'),
  });

  const { data: sentInvitesData } = useQuery({
    queryKey: ['event-invites-sent'],
    queryFn: () => api<{ invites: any[] }>('/events/invites/sent'),
    enabled: tab === 'invites',
  });

  const { data: chatData } = useQuery({
    queryKey: ['chat-messages', activeChat?.connected_user_id],
    queryFn: () => api<{ messages: any[] }>(`/network/messages/${activeChat.connected_user_id}`),
    enabled: Boolean(activeChat?.connected_user_id),
  });

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [chatData?.messages?.length, activeChat?.connected_user_id]);

  const connectMut = useMutation({
    mutationFn: (recipientId: string) =>
      api('/network/requests', { method: 'POST', body: JSON.stringify({ recipientId }) }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['user-search'] });
      queryClient.invalidateQueries({ queryKey: ['network'] });
    },
  });

  const respondMut = useMutation({
    mutationFn: ({ id, decision }: { id: string; decision: 'accept' | 'reject' }) =>
      api(`/network/requests/${id}/respond`, { method: 'POST', body: JSON.stringify({ decision }) }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['network'] }),
  });

  const removeMut = useMutation({
    mutationFn: (id: string) => api(`/network/connections/${id}`, { method: 'DELETE' }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['network'] }),
  });

  const respondInviteMut = useMutation({
    mutationFn: ({ inviteId, decision }: { inviteId: string; decision: 'accept' | 'reject' }) =>
      api(`/events/invites/${inviteId}/respond`, { method: 'POST', body: JSON.stringify({ decision }) }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['event-invites-received'] });
      queryClient.invalidateQueries({ queryKey: ['event-invites-sent'] });
    },
  });

  const sendEventInviteMut = useMutation({
    mutationFn: ({ eventId, recipientIds }: { eventId: string; recipientIds: string[] }) =>
      api(`/events/${eventId}/invite`, { method: 'POST', body: JSON.stringify({ recipientIds }) }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['event-invites-sent'] });
      setInviteModalUser(null);
      setSelectedEventId('');
    },
  });

  const createQuickEventMut = useMutation({
    mutationFn: (payload: any) => api('/events', { method: 'POST', body: JSON.stringify(payload) }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['events'] });
      setShowQuickEvent(false);
      setQuickEvent({ name: '', event_date: new Date().toISOString().slice(0, 10), location: '' });
    },
  });

  const convertConnectionToLead = async (c: any) => {
    await api('/leads', {
      method: 'POST',
      body: JSON.stringify({
        lead_name: c.full_name,
        business_name: c.business_name,
        phone: c.phone,
        email: c.email,
        required_service: c.services_offered || 'Business Discussion',
        lead_source: 'QR Network',
      }),
    });
    navigate('/leads');
  };

  const sendTextMessage = async (e: FormEvent) => {
    e.preventDefault();
    if (!activeChat || !textInput.trim() || sending) return;
    setChatError('');
    setSending(true);
    try {
      await api(`/network/messages/${activeChat.connected_user_id}`, {
        method: 'POST',
        body: JSON.stringify({ message_type: 'text', text_content: textInput.trim() }),
      });
      setTextInput('');
      queryClient.invalidateQueries({ queryKey: ['chat-messages', activeChat.connected_user_id] });
    } catch (err: any) {
      setChatError(err.message || 'Failed to send message');
    } finally {
      setSending(false);
    }
  };

  const sendPhoto = async (file: File) => {
    if (!activeChat) return;
    setChatError('');
    setSending(true);
    try {
      const fd = new FormData();
      fd.append('message_type', 'photo');
      fd.append('media', file);
      await api(`/network/messages/${activeChat.connected_user_id}`, { method: 'POST', body: fd });
      queryClient.invalidateQueries({ queryKey: ['chat-messages', activeChat.connected_user_id] });
    } catch (err: any) {
      setChatError(err.message || 'Failed to send photo');
    } finally {
      setSending(false);
    }
  };

  const startVoiceRecording = async () => {
    setChatError('');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      audioChunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) audioChunksRef.current.push(ev.data);
      };
      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        if (timerRef.current) clearInterval(timerRef.current);
        const blob = new Blob(audioChunksRef.current, { type: 'audio/webm' });
        if (blob.size > 0 && activeChat) {
          setSending(true);
          try {
            const fd = new FormData();
            fd.append('message_type', 'voice');
            fd.append('duration_seconds', String(recordSeconds));
            fd.append('media', blob, 'voice-message.webm');
            await api(`/network/messages/${activeChat.connected_user_id}`, { method: 'POST', body: fd });
            queryClient.invalidateQueries({ queryKey: ['chat-messages', activeChat.connected_user_id] });
          } catch (err: any) {
            setChatError(err.message || 'Failed to send voice message');
          } finally {
            setSending(false);
          }
        }
        setRecordSeconds(0);
      };
      mediaRecorderRef.current = recorder;
      recorder.start();
      setRecording(true);
      setRecordSeconds(0);
      timerRef.current = window.setInterval(() => setRecordSeconds((s) => s + 1), 1000);
    } catch {
      setChatError('Microphone permission is required to send voice messages.');
    }
  };

  const stopVoiceRecording = () => {
    if (mediaRecorderRef.current && recording) {
      mediaRecorderRef.current.stop();
      setRecording(false);
    }
  };

  const connections = data?.connections || [];
  const received = data?.receivedRequests || [];
  const sent = data?.sentRequests || [];
  const rejected = data?.rejectedRequests || [];
  const receivedInvites = receivedInvitesData?.invites || [];
  const pendingInvitesCount = receivedInvites.filter((i) => i.status === 'pending').length;
  const messages = chatData?.messages || [];
  const events = eventsData?.events || [];

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">My Network</h1>
          <p className="text-sm text-slate-500">
            Your Handle: <strong className="text-blue-700">@{user?.username || 'member'}</strong> • ID: <strong className="text-slate-700">{user?.user_code}</strong>
          </p>
        </div>
      </div>

      {/* Navigation Tabs */}
      <div className="flex flex-wrap gap-2">
        {[
          { key: 'connections', label: `Connections (${connections.length})` },
          { key: 'discover', label: 'Find People' },
          { key: 'invites', label: `Event Invites${pendingInvitesCount > 0 ? ` (${pendingInvitesCount})` : ''}` },
          { key: 'requests', label: `Requests (${received.length})` },
        ].map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={() => setTab(t.key as any)}
            className={`px-4 py-2 rounded-xl text-xs font-semibold transition cursor-pointer ${
              tab === t.key ? 'bg-gradient-to-tr from-red-600 to-blue-700 text-white' : 'bg-white border border-slate-200 text-slate-700 hover:border-blue-300'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* TAB 1: MY CONNECTIONS */}
      {tab === 'connections' && (
        isLoading ? (
          <div className="card p-8 text-center text-sm text-slate-500">Loading connections...</div>
        ) : connections.length === 0 ? (
          <div className="card p-10 text-center space-y-3">
            <p className="text-sm text-slate-500">No connections yet. Search by @username or scan a QR code!</p>
            <button type="button" onClick={() => setTab('discover')} className="btn-primary px-5 py-2.5 text-xs cursor-pointer">
              Find People to Connect
            </button>
          </div>
        ) : (
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {connections.map((c) => (
              <div key={c.id} className="card p-5 space-y-3">
                <div className="flex items-start gap-3">
                  <Avatar name={c.full_name} url={c.avatar_url} ring />
                  <div className="min-w-0 flex-1">
                    <h3 className="font-bold text-base text-slate-900 truncate">{c.full_name}</h3>
                    {c.username && <p className="text-xs text-blue-700 font-semibold">@{c.username}</p>}
                    {c.designation && <p className="text-xs text-slate-600 truncate">{c.designation}{c.business_name ? ` • ${c.business_name}` : ''}</p>}
                  </div>
                </div>
                {c.bio && <p className="text-xs text-slate-500 line-clamp-2">{c.bio}</p>}
                <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => setActiveChat(c)}
                    className="btn-primary flex-1 py-2 text-xs flex items-center justify-center gap-1 cursor-pointer"
                  >
                    <MessageSquare className="h-3.5 w-3.5" /> Message
                  </button>
                  <button
                    type="button"
                    onClick={() => setInviteModalUser(c)}
                    className="px-2.5 py-2 rounded-xl bg-blue-50 hover:bg-blue-100 text-blue-800 text-xs font-semibold flex items-center gap-1 cursor-pointer"
                    title="Invite to Event"
                  >
                    <CalendarPlus className="h-3.5 w-3.5" /> Invite
                  </button>
                  <button
                    type="button"
                    onClick={() => convertConnectionToLead(c)}
                    className="px-2.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold flex items-center gap-1 cursor-pointer"
                    title="Convert to Lead"
                  >
                    <TrendingUp className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => removeMut.mutate(c.id)}
                    className="p-2 rounded-xl text-slate-400 hover:text-red-600 cursor-pointer"
                    title="Remove Connection"
                  >
                    <UserMinus className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )
      )}

      {/* TAB 2: INSTAGRAM-STYLE FIND PEOPLE */}
      {tab === 'discover' && (
        <div className="space-y-5">
          <div className="bg-white border border-slate-200 rounded-full px-4 py-2 flex items-center gap-2.5 shadow-xs">
            <Search className="h-4 w-4 text-slate-400 shrink-0" />
            <input
              value={searchQ}
              onChange={(e) => setSearchQ(e.target.value)}
              placeholder="Search by @username, User ID, name, or business..."
              className="w-full text-[13.5px] bg-transparent focus:outline-none text-slate-900 placeholder:text-slate-400"
            />
          </div>

          {searchQ.trim() && (
            <div className="space-y-3">
              <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500">Search Results</h2>
              {(searchData?.results || []).length === 0 ? (
                <div className="card p-6 text-center text-sm text-slate-500">No users matched "{searchQ}"</div>
              ) : (
                <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  {searchData!.results.map((u) => (
                    <UserDiscoveryCard key={u.id} u={u} onConnect={() => connectMut.mutate(u.id)} />
                  ))}
                </div>
              )}
            </div>
          )}

          <div className="space-y-3">
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500">
              {searchQ.trim() ? 'Related People' : 'Suggested & Related People'}
            </h2>
            {(searchData?.related || []).length === 0 ? (
              <div className="card p-6 text-center text-sm text-slate-500">No additional suggestions right now.</div>
            ) : (
              <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {searchData!.related.map((u) => (
                  <UserDiscoveryCard key={u.id} u={u} onConnect={() => connectMut.mutate(u.id)} />
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: EVENT INVITES */}
      {tab === 'invites' && (
        <div className="space-y-5">
          <div className="flex items-center justify-between">
            <h2 className="font-bold text-base text-slate-900">Event Invitations</h2>
            <button type="button" onClick={() => setShowQuickEvent(true)} className="btn-primary px-4 py-2 text-xs inline-flex items-center gap-1.5 cursor-pointer">
              <Plus className="h-4 w-4" /> New Event
            </button>
          </div>

          <div className="grid lg:grid-cols-2 gap-5">
            <div className="card p-5 space-y-3">
              <h3 className="text-xs font-bold uppercase text-slate-500">Invites Received</h3>
              {receivedInvites.length === 0 ? (
                <p className="text-sm text-slate-400 py-4 text-center">No event invites received yet.</p>
              ) : (
                receivedInvites.map((inv) => (
                  <div key={inv.id} className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-bold text-sm text-slate-900">{inv.event_name}</p>
                        <p className="text-xs text-slate-500">Invited by {inv.sender_name} (@{inv.sender_username}) • {inv.event_date}</p>
                        {inv.event_location && <p className="text-xs text-slate-500">📍 {inv.event_location}</p>}
                      </div>
                      <span className={`px-2 py-0.5 rounded-full text-[11px] font-bold uppercase ${
                        inv.status === 'accepted' ? 'bg-emerald-100 text-emerald-800' : inv.status === 'rejected' ? 'bg-red-100 text-red-700' : 'bg-amber-100 text-amber-800'
                      }`}>
                        {inv.status}
                      </span>
                    </div>
                    {inv.status === 'pending' && (
                      <div className="flex gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => respondInviteMut.mutate({ inviteId: inv.id, decision: 'accept' })}
                          className="btn-primary flex-1 py-2 text-xs flex items-center justify-center gap-1 cursor-pointer"
                        >
                          <Check className="h-3.5 w-3.5" /> Accept Invite
                        </button>
                        <button
                          type="button"
                          onClick={() => respondInviteMut.mutate({ inviteId: inv.id, decision: 'reject' })}
                          className="flex-1 py-2 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-slate-700 flex items-center justify-center gap-1 cursor-pointer"
                        >
                          <X className="h-3.5 w-3.5" /> Reject
                        </button>
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>

            <div className="card p-5 space-y-3">
              <h3 className="text-xs font-bold uppercase text-slate-500">Invites Sent</h3>
              {(sentInvitesData?.invites || []).length === 0 ? (
                <p className="text-sm text-slate-400 py-4 text-center">No invites sent yet. Click "Invite" on any connection!</p>
              ) : (
                sentInvitesData!.invites.map((inv) => (
                  <div key={inv.id} className="p-3 rounded-xl bg-slate-50 flex items-center justify-between text-xs">
                    <div>
                      <p className="font-bold text-slate-900">{inv.recipient_name}</p>
                      <p className="text-slate-500">{inv.event_name} • {inv.event_date}</p>
                    </div>
                    <span className={`px-2 py-0.5 rounded-full font-bold uppercase ${
                      inv.status === 'accepted' ? 'bg-emerald-100 text-emerald-800' : inv.status === 'rejected' ? 'bg-red-100 text-red-700' : 'bg-amber-100 text-amber-800'
                    }`}>
                      {inv.status}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: CONNECTION REQUESTS */}
      {tab === 'requests' && (
        <div className="grid lg:grid-cols-3 gap-5">
          <div className="card p-5 space-y-3">
            <h3 className="text-xs font-bold uppercase text-slate-500">Received ({received.length})</h3>
            {received.length === 0 ? (
              <p className="text-xs text-slate-400">No pending requests</p>
            ) : (
              received.map((r) => (
                <div key={r.id} className="p-3 rounded-xl bg-slate-50 space-y-2">
                  <p className="font-bold text-sm">{r.sender_name}</p>
                  <p className="text-xs text-slate-500">{r.sender_business || r.sender_designation}</p>
                  <div className="flex gap-2">
                    <button type="button" onClick={() => respondMut.mutate({ id: r.id, decision: 'accept' })} className="btn-primary flex-1 py-1.5 text-xs cursor-pointer">Accept</button>
                    <button type="button" onClick={() => respondMut.mutate({ id: r.id, decision: 'reject' })} className="flex-1 py-1.5 rounded-xl border text-xs font-semibold cursor-pointer">Reject</button>
                  </div>
                </div>
              ))
            )}
          </div>
          <div className="card p-5 space-y-3">
            <h3 className="text-xs font-bold uppercase text-slate-500">Sent ({sent.length})</h3>
            {sent.length === 0 ? <p className="text-xs text-slate-400">No sent requests</p> : sent.map((r) => (
              <div key={r.id} className="p-3 rounded-xl bg-slate-50 flex justify-between text-xs">
                <span className="font-semibold">{r.recipient_name}</span>
                <span className="text-amber-700 font-semibold">Pending</span>
              </div>
            ))}
          </div>
          <div className="card p-5 space-y-3">
            <h3 className="text-xs font-bold uppercase text-slate-500">Rejected ({rejected.length})</h3>
            {rejected.length === 0 ? <p className="text-xs text-slate-400">None</p> : rejected.map((r) => (
              <div key={r.id} className="p-3 rounded-xl bg-slate-50 flex justify-between text-xs">
                <span className="font-semibold">{r.other_name}</span>
                <span className="text-red-600 font-semibold">Rejected</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Invite Connection to Event Modal */}
      {inviteModalUser && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white rounded-2xl p-6 space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <h2 className="font-bold text-lg">Invite {inviteModalUser.full_name} to Event</h2>
              <button type="button" onClick={() => setInviteModalUser(null)} className="p-1.5 rounded-lg bg-slate-100"><X className="h-4 w-4" /></button>
            </div>
            {events.length === 0 ? (
              <div className="space-y-3 text-sm text-slate-600">
                <p>You haven't created any events yet.</p>
                <button
                  type="button"
                  onClick={() => {
                    setInviteModalUser(null);
                    setTab('invites');
                    setShowQuickEvent(true);
                  }}
                  className="btn-primary w-full py-2.5 text-xs cursor-pointer"
                >
                  Create an Event First
                </button>
              </div>
            ) : (
              <div className="space-y-3">
                <select value={selectedEventId} onChange={(e) => setSelectedEventId(e.target.value)} className="input-field">
                  <option value="">Select an Event...</option>
                  {events.map((ev) => (
                    <option key={ev.id} value={ev.id}>{ev.name} ({ev.event_date})</option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={!selectedEventId || sendEventInviteMut.isPending}
                  onClick={() => sendEventInviteMut.mutate({ eventId: selectedEventId, recipientIds: [inviteModalUser.connected_user_id] })}
                  className="btn-primary w-full py-2.5 text-sm cursor-pointer disabled:opacity-50"
                >
                  Send Event Invite
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Quick Create Event Modal */}
      {showQuickEvent && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white rounded-2xl p-6 space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <h2 className="font-bold text-lg">Create Event</h2>
              <button type="button" onClick={() => setShowQuickEvent(false)} className="p-1.5 rounded-lg bg-slate-100"><X className="h-4 w-4" /></button>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                createQuickEventMut.mutate(quickEvent);
              }}
              className="space-y-3"
            >
              <input required value={quickEvent.name} onChange={(e) => setQuickEvent({ ...quickEvent, name: e.target.value })} className="input-field" placeholder="Event Name *" />
              <input type="date" required value={quickEvent.event_date} onChange={(e) => setQuickEvent({ ...quickEvent, event_date: e.target.value })} className="input-field" />
              <input value={quickEvent.location} onChange={(e) => setQuickEvent({ ...quickEvent, location: e.target.value })} className="input-field" placeholder="Location" />
              <button type="submit" className="btn-primary w-full py-2.5 text-sm cursor-pointer">Save Event</button>
            </form>
          </div>
        </div>
      )}

      {/* Connection Chat Drawer (Text, Voice & Photos) */}
      {activeChat && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex justify-end">
          <div className="w-full max-w-md bg-white h-full flex flex-col shadow-2xl">
            <div className="px-5 py-4 bg-gradient-to-tr from-red-600 to-blue-700 text-white flex items-center justify-between">
              <div className="flex items-center gap-3">
                <Avatar name={activeChat.full_name} url={activeChat.avatar_url} />
                <div>
                  <h3 className="font-bold text-base leading-tight">{activeChat.full_name}</h3>
                  <p className="text-xs text-blue-200">@{activeChat.username || 'member'}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  if (recording) stopVoiceRecording();
                  setActiveChat(null);
                }}
                className="p-2 rounded-xl bg-white/15 hover:bg-white/25"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-slate-50">
              {messages.length === 0 ? (
                <div className="text-center text-xs text-slate-400 py-12">
                  Say hello to {activeChat.full_name}! Send a text, voice note, or photo.
                </div>
              ) : (
                messages.map((m) => {
                  const isMine = m.sender_id === user?.id;
                  return (
                    <div key={m.id} className={`flex ${isMine ? 'justify-end' : 'justify-start'}`}>
                      <div
                        className={`max-w-[80%] rounded-2xl px-3.5 py-2.5 text-sm shadow-sm ${
                          isMine ? 'bg-gradient-to-tr from-red-600 to-blue-700 text-white rounded-br-sm' : 'bg-white text-slate-800 border border-slate-200 rounded-bl-sm'
                        }`}
                      >
                        {m.message_type === 'text' && <p className="whitespace-pre-wrap">{m.text_content}</p>}
                        {m.message_type === 'photo' && m.media_url && (
                          <a href={m.media_url} target="_blank" rel="noreferrer">
                            <img src={m.media_url} alt="Shared" className="rounded-xl max-h-56 object-cover" />
                          </a>
                        )}
                        {m.message_type === 'voice' && m.media_url && (
                          <audio controls src={m.media_url} className="max-w-[230px] h-9" />
                        )}
                        <p className={`text-[10px] mt-1 ${isMine ? 'text-blue-200 text-right' : 'text-slate-400'}`}>
                          {new Date(m.created_at + 'Z').toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                        </p>
                      </div>
                    </div>
                  );
                })
              )}
              <div ref={messagesEndRef} />
            </div>

            {chatError && <p className="px-4 py-2 text-xs text-red-600 bg-red-50">{chatError}</p>}

            <form onSubmit={sendTextMessage} className="p-3 bg-white border-t border-slate-200 flex items-center gap-2">
              <label className="p-2.5 rounded-xl bg-slate-100 hover:bg-blue-50 text-slate-700 hover:text-blue-700 cursor-pointer shrink-0" title="Send Photo">
                <ImageIcon className="h-5 w-5" />
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void sendPhoto(f);
                    e.target.value = '';
                  }}
                />
              </label>

              {!recording ? (
                <button
                  type="button"
                  onClick={startVoiceRecording}
                  className="p-2.5 rounded-xl bg-slate-100 hover:bg-blue-50 text-slate-700 hover:text-blue-700 cursor-pointer shrink-0"
                  title="Record Voice Message"
                >
                  <Mic className="h-5 w-5" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={stopVoiceRecording}
                  className="px-3 py-2 rounded-xl bg-red-600 text-white text-xs font-bold flex items-center gap-1.5 animate-pulse cursor-pointer shrink-0"
                >
                  <Square className="h-3.5 w-3.5 fill-current" /> {recordSeconds}s Send
                </button>
              )}

              <input
                value={textInput}
                onChange={(e) => setTextInput(e.target.value)}
                placeholder="Type a message..."
                className="input-field flex-1"
                disabled={recording || sending}
              />

              <button
                type="submit"
                disabled={!textInput.trim() || sending || recording}
                className="btn-primary p-2.5 shrink-0 cursor-pointer disabled:opacity-50"
                title="Send"
              >
                <Send className="h-5 w-5" />
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

function UserDiscoveryCard({ u, onConnect }: { u: any; onConnect: () => void }) {
  return (
    <div className="card p-5 flex flex-col justify-between gap-3">
      <div className="space-y-2">
        <div className="flex items-center gap-3">
          <Avatar name={u.full_name} url={u.avatar_url} ring />
          <div className="min-w-0">
            <h3 className="font-bold text-sm text-slate-900 truncate">{u.full_name}</h3>
            {u.username && <p className="text-xs text-blue-700 font-semibold truncate">@{u.username}</p>}
            {u.user_code && <p className="text-[11px] text-slate-400">ID: {u.user_code}</p>}
          </div>
        </div>
        {(u.designation || u.business_name) && (
          <p className="text-xs text-slate-600">{u.designation}{u.business_name ? ` • ${u.business_name}` : ''}</p>
        )}
        {u.bio && <p className="text-xs text-slate-500 line-clamp-2">{u.bio}</p>}
      </div>

      {u.isConnected ? (
        <span className="py-2 rounded-xl bg-emerald-50 text-emerald-700 text-xs font-semibold text-center">Connected</span>
      ) : u.hasPendingRequest ? (
        <span className="py-2 rounded-xl bg-amber-50 text-amber-700 text-xs font-semibold text-center">Request Sent</span>
      ) : (
        <button type="button" onClick={onConnect} className="btn-primary w-full py-2 text-xs flex items-center justify-center gap-1.5 cursor-pointer">
          <UserPlus className="h-3.5 w-3.5" /> Connect
        </button>
      )}
    </div>
  );
}
