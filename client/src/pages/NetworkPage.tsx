import { FormEvent, useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  CalendarPlus,
  Check,
  Clock,
  Image as ImageIcon,
  MessageCircle,
  MessageSquare,
  Mic,
  Plus,
  QrCode,
  Search,
  Send,
  Settings as SettingsIcon,
  Square,
  TrendingUp,
  UserMinus,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { api } from '../lib/api';
import { useAuthStore } from '../store/authStore';

type NetworkTab = 'search' | 'messages' | 'profile' | 'invites';

function Avatar({
  name,
  url,
  ring = false,
  size = 'md',
}: {
  name?: string;
  url?: string | null;
  ring?: boolean;
  size?: 'sm' | 'md' | 'lg';
}) {
  const sizeClass =
    size === 'lg' ? 'h-20 w-20 text-2xl' : size === 'sm' ? 'h-9 w-9 text-xs' : 'h-11 w-11 text-sm';
  const inner = (
    <div
      className={`${sizeClass} rounded-full bg-blue-100 text-blue-800 font-bold flex items-center justify-center shrink-0 overflow-hidden border-2 border-white`}
    >
      {url ? (
        <img src={url} alt={name || 'User'} className="h-full w-full object-cover" />
      ) : (
        name?.charAt(0)?.toUpperCase() || 'U'
      )}
    </div>
  );
  return ring ? <div className="ig-ring shrink-0">{inner}</div> : inner;
}

export function NetworkPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const rawTab = searchParams.get('tab');
  const tab: NetworkTab =
    rawTab === 'messages' || rawTab === 'profile' || rawTab === 'invites' || rawTab === 'search'
      ? rawTab
      : 'search';

  const setTab = (next: NetworkTab) => {
    setSearchParams({ tab: next }, { replace: true });
  };

  const user = useAuthStore((s) => s.user);
  const queryClient = useQueryClient();
  const navigate = useNavigate();

  const [searchQ, setSearchQ] = useState('');
  const [recentSearches, setRecentSearches] = useState<any[]>([]);
  const [confirmRemove, setConfirmRemove] = useState<{
    connectionId: string;
    username?: string;
    fullName?: string;
  } | null>(null);
  const [viewingProfileId, setViewingProfileId] = useState<string | null>(null);

  const [activeChat, setActiveChat] = useState<any>(null);
  const [inviteModalUser, setInviteModalUser] = useState<any>(null);
  const [selectedEventId, setSelectedEventId] = useState('');
  const [showQuickEvent, setShowQuickEvent] = useState(false);
  const [quickEvent, setQuickEvent] = useState({
    name: '',
    event_date: new Date().toISOString().slice(0, 10),
    location: '',
  });

  const [textInput, setTextInput] = useState('');
  const [recording, setRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [chatError, setChatError] = useState('');
  const [sending, setSending] = useState(false);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  // Load recent searches per user
  useEffect(() => {
    if (!user?.id) return;
    try {
      const saved = localStorage.getItem(`lw_recent_searches_${user.id}`);
      if (saved) setRecentSearches(JSON.parse(saved));
    } catch {
      setRecentSearches([]);
    }
  }, [user?.id]);

  const saveRecentSearch = (profile: any) => {
    if (!user?.id || !profile?.id) return;
    setRecentSearches((prev) => {
      const next = [profile, ...prev.filter((p) => p.id !== profile.id)].slice(0, 12);
      try {
        localStorage.setItem(`lw_recent_searches_${user.id}`, JSON.stringify(next));
      } catch {
        // ignore storage quota errors
      }
      return next;
    });
  };

  const removeRecentSearch = (id: string) => {
    if (!user?.id) return;
    setRecentSearches((prev) => {
      const next = prev.filter((p) => p.id !== id);
      try {
        localStorage.setItem(`lw_recent_searches_${user.id}`, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  };

  const clearRecentSearches = () => {
    if (!user?.id) return;
    setRecentSearches([]);
    localStorage.removeItem(`lw_recent_searches_${user.id}`);
  };

  const { data } = useQuery({
    queryKey: ['network'],
    queryFn: () =>
      api<{ connections: any[]; sentRequests: any[]; receivedRequests: any[]; rejectedRequests: any[] }>('/network'),
  });

  const { data: searchData, isFetching: searching } = useQuery({
    queryKey: ['user-search', searchQ],
    queryFn: () => api<{ results: any[]; related: any[] }>(`/network/search?q=${encodeURIComponent(searchQ)}`),
    enabled: tab === 'search' && searchQ.trim().length > 0,
  });

  const { data: convData, isLoading: loadingConv } = useQuery({
    queryKey: ['network-conversations'],
    queryFn: () => api<{ recentConversations: any[]; suggestions: any[] }>('/network/conversations'),
    enabled: tab === 'messages',
  });

  const { data: myProfileData, isLoading: loadingMyProfile } = useQuery({
    queryKey: ['network-profile', 'me'],
    queryFn: () => api<{ profile: any }>('/network/profile/me'),
    enabled: tab === 'profile',
  });

  const { data: viewedProfileData, isLoading: loadingViewedProfile } = useQuery({
    queryKey: ['network-profile', viewingProfileId],
    queryFn: () => api<{ profile: any }>(`/network/profile/${viewingProfileId}`),
    enabled: Boolean(viewingProfileId),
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
      queryClient.invalidateQueries({ queryKey: ['network-profile'] });
    },
  });

  const removeMut = useMutation({
    mutationFn: (id: string) => api(`/network/connections/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      setConfirmRemove(null);
      setViewingProfileId(null);
      queryClient.invalidateQueries({ queryKey: ['network'] });
      queryClient.invalidateQueries({ queryKey: ['user-search'] });
      queryClient.invalidateQueries({ queryKey: ['network-conversations'] });
      queryClient.invalidateQueries({ queryKey: ['network-profile'] });
    },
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

  const openChatWith = (person: {
    connected_user_id: string;
    full_name: string;
    username?: string;
    avatar_url?: string | null;
    designation?: string;
  }) => {
    setActiveChat(person);
    setChatError('');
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
      queryClient.invalidateQueries({ queryKey: ['network-conversations'] });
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
      queryClient.invalidateQueries({ queryKey: ['network-conversations'] });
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
            queryClient.invalidateQueries({ queryKey: ['network-conversations'] });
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
  const receivedInvites = receivedInvitesData?.invites || [];
  const pendingInvitesCount = receivedInvites.filter((i) => i.status === 'pending').length;
  const messages = chatData?.messages || [];
  const events = eventsData?.events || [];

  const getConnectionForUser = (userId: string) =>
    connections.find((c) => c.connected_user_id === userId);

  return (
    <div className="space-y-5 max-w-4xl mx-auto">
      {/* Desktop/Tablet Section Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-2">
          {[
            { key: 'search', label: 'Connection', icon: Search },
            { key: 'messages', label: 'Message', icon: MessageCircle },
            { key: 'profile', label: 'Profile', icon: Users },
            {
              key: 'invites',
              label: `Event Invites${pendingInvitesCount > 0 ? ` (${pendingInvitesCount})` : ''}`,
              icon: CalendarPlus,
            },
          ].map((t) => {
            const Icon = t.icon;
            const active = tab === t.key;
            return (
              <button
                key={t.key}
                type="button"
                onClick={() => setTab(t.key as NetworkTab)}
                className={`px-4 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer ${
                  active
                    ? 'bg-blue-700 text-white shadow-sm'
                    : 'bg-white border border-slate-200 text-slate-700 hover:border-blue-300'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {t.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* TAB 1: CONNECTION (Instagram-style Search + Recent Searches) */}
      {tab === 'search' && (
        <div className="space-y-4">
          {/* Search Input Only */}
          <div className="relative">
            <Search className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              value={searchQ}
              onChange={(e) => setSearchQ(e.target.value)}
              placeholder="Search people by name, @username, or ID..."
              className="input-field pl-10 pr-10 bg-white"
              autoFocus
            />
            {searchQ && (
              <button
                type="button"
                onClick={() => setSearchQ('')}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                aria-label="Clear search"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>

          {/* Empty search -> Recent Searches */}
          {searchQ.trim() === '' ? (
            <div className="card p-4 sm:p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold text-slate-900">Recent Searches</h2>
                {recentSearches.length > 0 && (
                  <button
                    type="button"
                    onClick={clearRecentSearches}
                    className="text-xs font-semibold text-blue-700 hover:text-blue-800 cursor-pointer"
                  >
                    Clear all
                  </button>
                )}
              </div>

              {recentSearches.length === 0 ? (
                <div className="py-10 text-center space-y-1.5">
                  <Search className="h-8 w-8 text-slate-300 mx-auto" />
                  <p className="text-sm font-semibold text-slate-700">No recent searches</p>
                  <p className="text-xs text-slate-500">
                    Search for people by their name, @username, or LinkWell ID to connect.
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-slate-100">
                  {recentSearches.map((u) => {
                    const existingConn = getConnectionForUser(u.id);
                    return (
                      <div key={u.id} className="py-3 flex items-center justify-between gap-3">
                        <button
                          type="button"
                          onClick={() => setViewingProfileId(u.id)}
                          className="flex items-center gap-3 min-w-0 text-left cursor-pointer flex-1"
                        >
                          <Avatar name={u.full_name} url={u.avatar_url} ring />
                          <div className="min-w-0">
                            <p className="text-sm font-bold text-slate-900 truncate">{u.full_name}</p>
                            <p className="text-xs text-blue-700 font-semibold truncate">
                              @{u.username || 'member'} {u.user_code ? `• ${u.user_code}` : ''}
                            </p>
                          </div>
                        </button>

                        <div className="flex items-center gap-2 shrink-0">
                          {existingConn ? (
                            <button
                              type="button"
                              onClick={() =>
                                setConfirmRemove({
                                  connectionId: existingConn.id,
                                  username: u.username,
                                  fullName: u.full_name,
                                })
                              }
                              className="px-3 py-1.5 rounded-xl bg-red-50 text-red-600 hover:bg-red-100 text-xs font-semibold cursor-pointer"
                            >
                              Remove
                            </button>
                          ) : u.hasPendingRequest ? (
                            <span className="px-3 py-1.5 rounded-xl bg-slate-100 text-slate-600 text-xs font-semibold">
                              Requested
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => connectMut.mutate(u.id)}
                              className="btn-primary px-3 py-1.5 text-xs flex items-center gap-1 cursor-pointer"
                            >
                              <UserPlus className="h-3.5 w-3.5" /> Connect
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => removeRecentSearch(u.id)}
                            className="p-1.5 text-slate-400 hover:text-slate-600 cursor-pointer"
                            aria-label="Remove from recent"
                          >
                            <X className="h-4 w-4" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          ) : (
            /* Live Search Results */
            <div className="card p-4 sm:p-5 space-y-3">
              <h2 className="text-sm font-bold text-slate-900">
                {searching ? 'Searching...' : 'Search Results'}
              </h2>
              {(searchData?.results || []).length === 0 && !searching ? (
                <p className="text-xs text-slate-500 py-6 text-center">
                  No users found matching "{searchQ}".
                </p>
              ) : (
                <div className="divide-y divide-slate-100">
                  {(searchData?.results || []).map((u) => {
                    const existingConn = getConnectionForUser(u.id);
                    return (
                      <div key={u.id} className="py-3 flex items-center justify-between gap-3">
                        <button
                          type="button"
                          onClick={() => {
                            saveRecentSearch(u);
                            setViewingProfileId(u.id);
                          }}
                          className="flex items-center gap-3 min-w-0 text-left cursor-pointer flex-1"
                        >
                          <Avatar name={u.full_name} url={u.avatar_url} ring />
                          <div className="min-w-0">
                            <p className="text-sm font-bold text-slate-900 truncate">{u.full_name}</p>
                            <p className="text-xs text-blue-700 font-semibold truncate">
                              @{u.username || 'member'} {u.user_code ? `• ${u.user_code}` : ''}
                            </p>
                            {(u.designation || u.business_name) && (
                              <p className="text-xs text-slate-500 truncate">
                                {u.designation}
                                {u.business_name ? ` • ${u.business_name}` : ''}
                              </p>
                            )}
                          </div>
                        </button>

                        <div className="shrink-0">
                          {existingConn || u.isConnected ? (
                            <button
                              type="button"
                              onClick={() => {
                                saveRecentSearch(u);
                                if (existingConn) {
                                  setConfirmRemove({
                                    connectionId: existingConn.id,
                                    username: u.username,
                                    fullName: u.full_name,
                                  });
                                }
                              }}
                              className="px-3 py-1.5 rounded-xl bg-red-50 text-red-600 hover:bg-red-100 text-xs font-semibold cursor-pointer"
                            >
                              Remove
                            </button>
                          ) : u.hasPendingRequest ? (
                            <span className="px-3 py-1.5 rounded-xl bg-slate-100 text-slate-600 text-xs font-semibold">
                              Requested
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => {
                                saveRecentSearch(u);
                                connectMut.mutate(u.id);
                              }}
                              className="btn-primary px-3 py-1.5 text-xs flex items-center gap-1 cursor-pointer"
                            >
                              <UserPlus className="h-3.5 w-3.5" /> Connect
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: MESSAGE (Instagram DM style: Recent Messages + Suggestions) */}
      {tab === 'messages' && (
        <div className="space-y-5">
          <div className="card p-4 sm:p-5 space-y-3">
            <h2 className="text-sm font-bold text-slate-900">Recent Messages</h2>
            {loadingConv ? (
              <p className="text-xs text-slate-500 py-4">Loading conversations...</p>
            ) : (convData?.recentConversations || []).length === 0 ? (
              <div className="py-8 text-center space-y-1">
                <MessageSquare className="h-7 w-7 text-slate-300 mx-auto" />
                <p className="text-sm font-semibold text-slate-700">No messages yet</p>
                <p className="text-xs text-slate-500">
                  Start a conversation with one of your connected people below.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {(convData?.recentConversations || []).map((c) => {
                  const last = c.lastMessage;
                  const preview =
                    last?.message_type === 'photo'
                      ? 'Sent a photo'
                      : last?.message_type === 'voice'
                      ? 'Sent a voice message'
                      : last?.text_content || '';
                  return (
                    <div key={c.connected_user_id} className="py-3 flex items-center justify-between gap-3">
                      <button
                        type="button"
                        onClick={() => openChatWith(c)}
                        className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer"
                      >
                        <Avatar name={c.full_name} url={c.avatar_url} ring />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2">
                            <p className="text-sm font-bold text-slate-900 truncate">{c.full_name}</p>
                            {last?.created_at && (
                              <span className="text-[11px] text-slate-400 shrink-0">
                                {new Date(last.created_at + 'Z').toLocaleTimeString([], {
                                  hour: '2-digit',
                                  minute: '2-digit',
                                })}
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-slate-500 truncate">{preview}</p>
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => setViewingProfileId(c.connected_user_id)}
                        className="px-2.5 py-1.5 rounded-xl border border-slate-200 hover:border-blue-300 text-xs font-semibold text-slate-700 shrink-0 cursor-pointer"
                      >
                        Profile
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Suggestions: Try messaging connected people */}
          <div className="card p-4 sm:p-5 space-y-3">
            <div>
              <h2 className="text-sm font-bold text-slate-900">Suggestions</h2>
              <p className="text-xs text-slate-500">Try messaging your connected people</p>
            </div>
            {(convData?.suggestions || []).length === 0 ? (
              <p className="text-xs text-slate-500 py-4">
                Connect with people in the Connection tab to message them here.
              </p>
            ) : (
              <div className="divide-y divide-slate-100">
                {(convData?.suggestions || []).map((c) => (
                  <div key={c.connected_user_id} className="py-3 flex items-center justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => setViewingProfileId(c.connected_user_id)}
                      className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer"
                    >
                      <Avatar name={c.full_name} url={c.avatar_url} />
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-slate-900 truncate">{c.full_name}</p>
                        <p className="text-xs text-blue-700 font-semibold truncate">
                          @{c.username || 'member'} {c.business_name ? `• ${c.business_name}` : ''}
                        </p>
                      </div>
                    </button>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => setViewingProfileId(c.connected_user_id)}
                        className="px-3 py-1.5 rounded-xl border border-slate-200 hover:border-blue-300 text-xs font-semibold text-slate-700 cursor-pointer"
                      >
                        View Profile
                      </button>
                      <button
                        type="button"
                        onClick={() => openChatWith(c)}
                        className="btn-primary px-3 py-1.5 text-xs cursor-pointer"
                      >
                        Message
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: PROFILE (Instagram-style Profile: Name, ID, Bio, Followers/Connections, Following) */}
      {tab === 'profile' && (
        <div className="space-y-5">
          {loadingMyProfile ? (
            <div className="card p-6 text-sm text-slate-500">Loading profile...</div>
          ) : (
            <div className="card p-5 sm:p-6 space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center gap-5">
                <Avatar
                  name={myProfileData?.profile?.full_name || user?.full_name}
                  url={myProfileData?.profile?.avatar_url}
                  ring
                  size="lg"
                />

                <div className="flex-1 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h1 className="text-xl font-bold text-slate-900">
                        {myProfileData?.profile?.full_name || user?.full_name}
                      </h1>
                      <p className="text-xs font-semibold text-blue-700">
                        @{myProfileData?.profile?.username || user?.username || 'member'} • ID:{' '}
                        <span className="text-slate-700">{myProfileData?.profile?.user_code || user?.user_code}</span>
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => navigate('/settings')}
                        className="px-3 py-1.5 rounded-xl border border-slate-200 hover:border-blue-300 text-xs font-semibold text-slate-700 flex items-center gap-1.5 cursor-pointer"
                      >
                        <SettingsIcon className="h-3.5 w-3.5" /> Edit Profile
                      </button>
                      <button
                        type="button"
                        onClick={() => navigate('/my-qr')}
                        className="btn-primary px-3 py-1.5 text-xs flex items-center gap-1.5 cursor-pointer"
                      >
                        <QrCode className="h-3.5 w-3.5" /> My QR
                      </button>
                    </div>
                  </div>

                  {/* Instagram-style stats: Connections (Followers) & Following */}
                  <div className="flex items-center gap-6 pt-1">
                    <div>
                      <p className="text-lg font-extrabold text-slate-900">
                        {myProfileData?.profile?.followersCount ?? connections.length}
                      </p>
                      <p className="text-xs text-slate-500">Connections (Followers)</p>
                    </div>
                    <div>
                      <p className="text-lg font-extrabold text-slate-900">
                        {myProfileData?.profile?.followingCount ?? 0}
                      </p>
                      <p className="text-xs text-slate-500">Following</p>
                    </div>
                  </div>

                  {/* Bio & Business Details */}
                  <div className="space-y-1 text-xs text-slate-700">
                    {(myProfileData?.profile?.designation || myProfileData?.profile?.business_name) && (
                      <p className="font-semibold text-slate-800">
                        {myProfileData?.profile?.designation}
                        {myProfileData?.profile?.business_name ? ` at ${myProfileData.profile.business_name}` : ''}
                      </p>
                    )}
                    <p className="text-slate-600">
                      {myProfileData?.profile?.bio || 'Add a bio in Edit Profile to tell people about your work.'}
                    </p>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Connected People List */}
          <div className="card p-5 space-y-3">
            <h2 className="text-sm font-bold text-slate-900">Connections ({connections.length})</h2>
            {connections.length === 0 ? (
              <p className="text-xs text-slate-500 py-4">
                No connections yet. Search people in Connection or scan their QR code!
              </p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {connections.map((c) => (
                  <div key={c.id} className="p-4 rounded-2xl border border-slate-200 bg-white space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => setViewingProfileId(c.connected_user_id)}
                        className="flex items-center gap-3 min-w-0 text-left cursor-pointer"
                      >
                        <Avatar name={c.full_name} url={c.avatar_url} ring />
                        <div className="min-w-0">
                          <h3 className="font-bold text-sm text-slate-900 truncate">{c.full_name}</h3>
                          <p className="text-xs text-blue-700 font-semibold truncate">@{c.username || 'member'}</p>
                          <p className="text-[11px] text-slate-500 truncate">{c.business_name || c.designation}</p>
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setConfirmRemove({
                            connectionId: c.id,
                            username: c.username,
                            fullName: c.full_name,
                          })
                        }
                        className="p-1.5 text-slate-400 hover:text-red-600 cursor-pointer"
                        title="Remove connection"
                      >
                        <UserMinus className="h-4 w-4" />
                      </button>
                    </div>

                    <div className="grid grid-cols-3 gap-2">
                      <button
                        type="button"
                        onClick={() => openChatWith(c)}
                        className="btn-primary py-2 text-xs flex items-center justify-center gap-1 cursor-pointer"
                      >
                        <MessageSquare className="h-3.5 w-3.5" /> Message
                      </button>
                      <button
                        type="button"
                        onClick={() => setInviteModalUser(c)}
                        className="py-2 rounded-xl border border-blue-200 bg-blue-50 text-blue-700 hover:bg-blue-100 text-xs font-semibold flex items-center justify-center gap-1 cursor-pointer"
                      >
                        <CalendarPlus className="h-3.5 w-3.5" /> Invite
                      </button>
                      <button
                        type="button"
                        onClick={() => convertConnectionToLead(c)}
                        className="py-2 rounded-xl border border-slate-200 hover:border-blue-300 text-xs font-semibold text-slate-700 flex items-center justify-center gap-1 cursor-pointer"
                      >
                        <TrendingUp className="h-3.5 w-3.5 text-red-600" /> To Lead
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 4: EVENT INVITES */}
      {tab === 'invites' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div className="card p-5 space-y-3">
            <h2 className="font-bold text-slate-900">Received Event Invites</h2>
            {receivedInvites.length === 0 ? (
              <p className="text-sm text-slate-500">No event invitations received yet.</p>
            ) : (
              receivedInvites.map((inv) => (
                <div key={inv.id} className="p-4 rounded-xl border border-slate-200 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-bold text-sm text-slate-900">{inv.event_name}</p>
                      <p className="text-xs text-slate-500">
                        Invited by <strong className="text-blue-700">{inv.sender_name}</strong> (@{inv.sender_username})
                      </p>
                      <p className="text-xs text-slate-500 mt-1 flex items-center gap-1">
                        <Clock className="h-3.5 w-3.5" /> {inv.event_date} {inv.location ? `• ${inv.location}` : ''}
                      </p>
                    </div>
                    <span
                      className={`text-[11px] font-bold px-2.5 py-1 rounded-full capitalize ${
                        inv.status === 'accepted'
                          ? 'bg-emerald-50 text-emerald-700'
                          : inv.status === 'rejected'
                          ? 'bg-red-50 text-red-700'
                          : 'bg-amber-50 text-amber-700'
                      }`}
                    >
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
                        className="flex-1 py-2 rounded-xl border border-red-200 text-red-600 text-xs font-semibold flex items-center justify-center gap-1 cursor-pointer"
                      >
                        <X className="h-3.5 w-3.5" /> Decline
                      </button>
                    </div>
                  )}
                </div>
              ))
            )}
          </div>

          <div className="card p-5 space-y-3">
            <h2 className="font-bold text-slate-900">Sent Event Invites</h2>
            {(sentInvitesData?.invites || []).length === 0 ? (
              <p className="text-sm text-slate-500">
                You have not invited any connections to an event yet. Go to Profile → Connections → Invite.
              </p>
            ) : (
              (sentInvitesData?.invites || []).map((inv) => (
                <div key={inv.id} className="p-3.5 rounded-xl border border-slate-200 flex items-center justify-between">
                  <div>
                    <p className="font-semibold text-sm text-slate-900">{inv.event_name}</p>
                    <p className="text-xs text-slate-500">
                      To {inv.recipient_name} (@{inv.recipient_username}) • {inv.event_date}
                    </p>
                  </div>
                  <span
                    className={`text-[11px] font-bold px-2.5 py-1 rounded-full capitalize ${
                      inv.status === 'accepted'
                        ? 'bg-emerald-50 text-emerald-700'
                        : inv.status === 'rejected'
                        ? 'bg-red-50 text-red-700'
                        : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    {inv.status}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* REMOVE CONNECTION CONFIRMATION MODAL */}
      {confirmRemove && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="card w-full max-w-sm p-6 space-y-4 animate-fade-up">
            <div className="space-y-1.5">
              <h3 className="text-base font-bold text-slate-900">Remove Connection</h3>
              <p className="text-sm text-slate-600">
                Are you sure you want to remove{' '}
                <strong className="text-slate-900">
                  {confirmRemove.username ? `@${confirmRemove.username}` : confirmRemove.fullName}
                </strong>
                ?
              </p>
            </div>
            <div className="flex gap-2.5">
              <button
                type="button"
                onClick={() => setConfirmRemove(null)}
                className="flex-1 py-2.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => removeMut.mutate(confirmRemove.connectionId)}
                disabled={removeMut.isPending}
                className="flex-1 py-2.5 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                {removeMut.isPending ? 'Removing...' : 'Remove'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* VIEW PROFILE MODAL (Instagram-style Profile) */}
      {viewingProfileId && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="card w-full max-w-md p-6 space-y-4 animate-fade-up relative">
            <button
              type="button"
              onClick={() => setViewingProfileId(null)}
              className="absolute right-4 top-4 p-1.5 rounded-xl hover:bg-slate-100 text-slate-500 cursor-pointer"
              aria-label="Close profile"
            >
              <X className="h-5 w-5" />
            </button>

            {loadingViewedProfile || !viewedProfileData?.profile ? (
              <div className="py-10 text-center text-sm text-slate-500">Loading profile...</div>
            ) : (
              (() => {
                const p = viewedProfileData.profile;
                return (
                  <div className="space-y-4">
                    <div className="flex items-center gap-4">
                      <Avatar name={p.full_name} url={p.avatar_url} ring size="lg" />
                      <div className="min-w-0">
                        <h3 className="text-lg font-bold text-slate-900 truncate">{p.full_name}</h3>
                        <p className="text-xs font-semibold text-blue-700">
                          @{p.username || 'member'} • ID: <span className="text-slate-700">{p.user_code}</span>
                        </p>
                        {(p.designation || p.business_name) && (
                          <p className="text-xs text-slate-600 mt-0.5">
                            {p.designation}
                            {p.business_name ? ` • ${p.business_name}` : ''}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-3 p-3 rounded-2xl bg-slate-50 border border-slate-200 text-center">
                      <div>
                        <p className="text-base font-extrabold text-slate-900">{p.followersCount ?? 0}</p>
                        <p className="text-[11px] text-slate-500">Connections (Followers)</p>
                      </div>
                      <div>
                        <p className="text-base font-extrabold text-slate-900">{p.followingCount ?? 0}</p>
                        <p className="text-[11px] text-slate-500">Following</p>
                      </div>
                    </div>

                    {p.bio && <p className="text-xs text-slate-600 leading-relaxed">{p.bio}</p>}

                    {p.id !== user?.id && (
                      <div className="flex gap-2.5 pt-1">
                        {p.isConnected ? (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                setViewingProfileId(null);
                                openChatWith({
                                  connected_user_id: p.id,
                                  full_name: p.full_name,
                                  username: p.username,
                                  avatar_url: p.avatar_url,
                                  designation: p.designation,
                                });
                              }}
                              className="btn-primary flex-1 py-2.5 text-xs flex items-center justify-center gap-1.5 cursor-pointer"
                            >
                              <MessageSquare className="h-4 w-4" /> Message
                            </button>
                            {p.connectionId && (
                              <button
                                type="button"
                                onClick={() =>
                                  setConfirmRemove({
                                    connectionId: p.connectionId,
                                    username: p.username,
                                    fullName: p.full_name,
                                  })
                                }
                                className="px-4 py-2.5 rounded-xl bg-red-50 text-red-600 hover:bg-red-100 text-xs font-semibold cursor-pointer"
                              >
                                Remove
                              </button>
                            )}
                          </>
                        ) : p.hasPendingRequest ? (
                          <div className="w-full py-2.5 rounded-xl bg-slate-100 text-slate-600 text-xs font-semibold text-center">
                            Connection Request Sent
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => connectMut.mutate(p.id)}
                            disabled={connectMut.isPending}
                            className="btn-primary w-full py-2.5 text-xs flex items-center justify-center gap-1.5 cursor-pointer"
                          >
                            <UserPlus className="h-4 w-4" /> Connect
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                );
              })()
            )}
          </div>
        </div>
      )}

      {/* INVITE TO EVENT MODAL */}
      {inviteModalUser && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="card w-full max-w-md p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-slate-900">Invite {inviteModalUser.full_name} to an Event</h3>
              <button
                type="button"
                onClick={() => setInviteModalUser(null)}
                className="p-1 text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {!showQuickEvent ? (
              <div className="space-y-3">
                <select
                  value={selectedEventId}
                  onChange={(e) => setSelectedEventId(e.target.value)}
                  className="input-field"
                >
                  <option value="">Select an event...</option>
                  {events.map((ev) => (
                    <option key={ev.id} value={ev.id}>
                      {ev.name} ({ev.event_date})
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => setShowQuickEvent(true)}
                  className="text-xs font-semibold text-blue-700 flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" /> Or create a new event
                </button>
                <button
                  type="button"
                  disabled={!selectedEventId || sendEventInviteMut.isPending}
                  onClick={() =>
                    sendEventInviteMut.mutate({
                      eventId: selectedEventId,
                      recipientIds: [inviteModalUser.connected_user_id],
                    })
                  }
                  className="btn-primary w-full py-2.5 text-xs cursor-pointer disabled:opacity-50"
                >
                  Send Event Invite
                </button>
              </div>
            ) : (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  createQuickEventMut.mutate(quickEvent);
                }}
                className="space-y-3"
              >
                <input
                  required
                  placeholder="Event Name"
                  value={quickEvent.name}
                  onChange={(e) => setQuickEvent({ ...quickEvent, name: e.target.value })}
                  className="input-field"
                />
                <input
                  type="date"
                  required
                  value={quickEvent.event_date}
                  onChange={(e) => setQuickEvent({ ...quickEvent, event_date: e.target.value })}
                  className="input-field"
                />
                <input
                  placeholder="Location"
                  value={quickEvent.location}
                  onChange={(e) => setQuickEvent({ ...quickEvent, location: e.target.value })}
                  className="input-field"
                />
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setShowQuickEvent(false)}
                    className="flex-1 py-2 rounded-xl border border-slate-200 text-xs font-semibold cursor-pointer"
                  >
                    Back
                  </button>
                  <button type="submit" className="btn-primary flex-1 py-2 text-xs cursor-pointer">
                    Create Event
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {/* INSTAGRAM-STYLE DM CHAT DRAWER (Text + Voice + Photo) */}
      {activeChat && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-end sm:items-center justify-center sm:p-4">
          <div className="bg-white w-full sm:max-w-lg h-[85vh] sm:h-[620px] sm:rounded-3xl rounded-t-3xl flex flex-col overflow-hidden shadow-2xl border border-slate-200">
            <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between bg-white">
              <div className="flex items-center gap-3 min-w-0">
                <Avatar name={activeChat.full_name} url={activeChat.avatar_url} ring />
                <div className="min-w-0">
                  <p className="font-bold text-sm text-slate-900 truncate">{activeChat.full_name}</p>
                  <p className="text-xs text-blue-700 font-semibold truncate">
                    @{activeChat.username || 'member'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setActiveChat(null)}
                className="p-2 rounded-xl hover:bg-slate-100 text-slate-500 cursor-pointer"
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
                          isMine
                            ? 'bg-blue-700 text-white rounded-br-sm'
                            : 'bg-white text-slate-800 border border-slate-200 rounded-bl-sm'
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
                          {new Date(m.created_at + 'Z').toLocaleTimeString([], {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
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
              <label
                className="p-2.5 rounded-xl bg-slate-100 hover:bg-blue-50 text-slate-700 hover:text-blue-700 cursor-pointer shrink-0"
                title="Send Photo"
              >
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
