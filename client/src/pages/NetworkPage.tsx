import { FormEvent, useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  Briefcase,
  CalendarPlus,
  Camera,
  Check,
  Clock,
  Copy,
  Download,
  Grid3X3,
  Image as ImageIcon,
  Lock,
  Maximize2,
  MessageCircle,
  MessageSquare,
  Mic,
  Phone,
  Plus,
  QrCode,
  Search,
  Send,
  Settings as SettingsIcon,
  Share2,
  Square,
  Trash2,
  TrendingUp,
  UserCheck,
  UserMinus,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import QRCode from 'qrcode';
import { api } from '../lib/api';
import { useAuthStore } from '../store/authStore';
import { fileToCompressedDataUrl } from '../lib/pushNotifications';
import { startInAppCall } from '../components/CallOverlay';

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
  const [profileSubTab, setProfileSubTab] = useState<'connections' | 'following' | 'business'>('connections');
  const [followsModal, setFollowsModal] = useState<{ targetId: string; title: string; tab: 'connections' | 'following' } | null>(null);
  const [followsSearch, setFollowsSearch] = useState('');
  const [inlineToast, setInlineToast] = useState('');
  const [editProfileOpen, setEditProfileOpen] = useState(false);
  const [editForm, setEditForm] = useState({
    full_name: '',
    username: '',
    designation: '',
    bio: '',
    avatar_url: '',
    business_name: '',
    business_category: '',
    website: '',
    services_offered: '',
  });
  const [editError, setEditError] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);
  const [myQrOpen, setMyQrOpen] = useState(false);
  const [myQrDataUrl, setMyQrDataUrl] = useState('');
  const [myQrShareUrl, setMyQrShareUrl] = useState('');
  const [fullDetailsOpen, setFullDetailsOpen] = useState(false);
  const [leadMovedModal, setLeadMovedModal] = useState<string | null>(null);
  const [movedLeadIds, setMovedLeadIds] = useState<string[]>([]);
  const [viewerPhotoUrl, setViewerPhotoUrl] = useState<string | null>(null);
  const [deleteMsgModal, setDeleteMsgModal] = useState<{ id: string } | null>(null);
  const [recentMsgActionUser, setRecentMsgActionUser] = useState<any>(null);
  const [longPressUser, setLongPressUser] = useState<any>(null);
  const longPressTimerRef = useRef<number | null>(null);

  const longPressProps = (onTrigger: () => void) => ({
    onTouchStart: () => {
      if (longPressTimerRef.current) window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = window.setTimeout(() => onTrigger(), 450);
    },
    onTouchEnd: () => {
      if (longPressTimerRef.current) window.clearTimeout(longPressTimerRef.current);
    },
    onTouchMove: () => {
      if (longPressTimerRef.current) window.clearTimeout(longPressTimerRef.current);
    },
    onMouseDown: () => {
      if (longPressTimerRef.current) window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = window.setTimeout(() => onTrigger(), 450);
    },
    onMouseUp: () => {
      if (longPressTimerRef.current) window.clearTimeout(longPressTimerRef.current);
    },
    onMouseLeave: () => {
      if (longPressTimerRef.current) window.clearTimeout(longPressTimerRef.current);
    },
    onContextMenu: (e: React.MouseEvent) => {
      e.preventDefault();
      onTrigger();
    },
  });

  const showToast = (message: string) => {
    setInlineToast(message);
    window.setTimeout(() => setInlineToast(''), 3200);
  };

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
    refetchInterval: tab === 'messages' ? 3500 : false,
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

  const { data: myFollowsData, isLoading: loadingMyFollows } = useQuery({
    queryKey: ['network-follows', 'me'],
    queryFn: () => api<{ followers: any[]; following: any[] }>('/network/profile/me/follows'),
    enabled: tab === 'profile',
  });

  const { data: modalFollowsData, isLoading: loadingModalFollows } = useQuery({
    queryKey: ['network-follows', followsModal?.targetId],
    queryFn: () => api<{ followers: any[]; following: any[] }>(`/network/profile/${followsModal!.targetId}/follows`),
    enabled: Boolean(followsModal?.targetId),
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
    refetchInterval: activeChat?.connected_user_id ? 1500 : false,
  });

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    if (activeChat?.connected_user_id) {
      queryClient.invalidateQueries({ queryKey: ['network'] });
      queryClient.invalidateQueries({ queryKey: ['network-conversations'] });
    }
  }, [chatData?.messages?.length, activeChat?.connected_user_id, queryClient]);

  const connectMut = useMutation({
    mutationFn: (recipientId: string) =>
      api('/network/requests', { method: 'POST', body: JSON.stringify({ recipientId }) }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['user-search'] });
      queryClient.invalidateQueries({ queryKey: ['network'] });
      queryClient.invalidateQueries({ queryKey: ['network-profile'] });
      queryClient.invalidateQueries({ queryKey: ['network-follows'] });
      showToast('Connection request sent!');
    },
  });

  const followBackMut = useMutation({
    mutationFn: (targetUserId: string) =>
      api('/network/follow-back', { method: 'POST', body: JSON.stringify({ targetUserId }) }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['user-search'] });
      queryClient.invalidateQueries({ queryKey: ['network'] });
      queryClient.invalidateQueries({ queryKey: ['network-profile'] });
      queryClient.invalidateQueries({ queryKey: ['network-follows'] });
      showToast('Following!');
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
      queryClient.invalidateQueries({ queryKey: ['network-follows'] });
    },
  });

  const deleteConversationMut = useMutation({
    mutationFn: (otherUserId: string) =>
      api(`/network/conversations/${otherUserId}`, { method: 'DELETE' }),
    onSuccess: () => {
      setRecentMsgActionUser(null);
      queryClient.invalidateQueries({ queryKey: ['network-conversations'] });
      queryClient.invalidateQueries({ queryKey: ['chat-messages'] });
      queryClient.invalidateQueries({ queryKey: ['network'] });
      showToast('Messages deleted');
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
    queryClient.invalidateQueries({ queryKey: ['leads'] });
    queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    queryClient.invalidateQueries({ queryKey: ['network'] });
    setMovedLeadIds((prev) => (prev.includes(c.connected_user_id) ? prev : [...prev, c.connected_user_id]));
    setLeadMovedModal(c.full_name || 'Connection');
  };

  const openEditProfileModal = () => {
    const p = myProfileData?.profile || {};
    setEditForm({
      full_name: p.full_name || user?.full_name || '',
      username: p.username || user?.username || '',
      designation: p.designation || '',
      bio: p.bio || '',
      avatar_url: p.avatar_url || '',
      business_name: p.business_name || '',
      business_category: p.business_category || '',
      website: p.website || '',
      services_offered: p.services_offered || '',
    });
    setEditError('');
    setEditProfileOpen(true);
  };

  const saveEditProfile = async (e: FormEvent) => {
    e.preventDefault();
    setEditError('');
    setSavingProfile(true);
    try {
      await api('/settings/account', {
        method: 'PUT',
        body: JSON.stringify({
          full_name: editForm.full_name,
          username: editForm.username,
          designation: editForm.designation,
          bio: editForm.bio,
          avatar_url: editForm.avatar_url,
        }),
      });
      await api('/settings/business', {
        method: 'PUT',
        body: JSON.stringify({
          business_name: editForm.business_name,
          business_category: editForm.business_category,
          website: editForm.website,
          services_offered: editForm.services_offered,
        }),
      });
      queryClient.invalidateQueries({ queryKey: ['network-profile'] });
      queryClient.invalidateQueries({ queryKey: ['settings'] });
      setEditProfileOpen(false);
      showToast('Profile updated!');
    } catch (err: any) {
      setEditError(err.message || 'Could not update profile');
    } finally {
      setSavingProfile(false);
    }
  };

  const openMyQrModal = async () => {
    setMyQrOpen(true);
    try {
      const res = await api<{ qrDataUrl: string; profileUrl: string }>('/qr/my-code');
      setMyQrShareUrl(res.profileUrl);
      if (res.qrDataUrl) {
        setMyQrDataUrl(res.qrDataUrl);
      } else if (res.profileUrl) {
        const dataUrl = await QRCode.toDataURL(res.profileUrl, {
          width: 260,
          margin: 2,
          color: { dark: '#1d4ed8', light: '#ffffff' },
        });
        setMyQrDataUrl(dataUrl);
      }
    } catch {
      showToast('Could not load QR code');
    }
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
    const textToSend = textInput.trim();
    const otherId = activeChat.connected_user_id;
    const tempId = `temp-${Date.now()}`;
    const optimisticMsg = {
      id: tempId,
      sender_id: user?.id,
      recipient_id: otherId,
      message_type: 'text',
      text_content: textToSend,
      created_at: new Date().toISOString().replace('T', ' ').slice(0, 19),
    };

    setChatError('');
    setTextInput('');
    setSending(true);

    const prevData = queryClient.getQueryData<{ messages: any[] }>(['chat-messages', otherId]);
    queryClient.setQueryData<{ messages: any[] }>(['chat-messages', otherId], (old) => ({
      messages: [...(old?.messages || []), optimisticMsg],
    }));

    try {
      await api(`/network/messages/${otherId}`, {
        method: 'POST',
        body: JSON.stringify({ message_type: 'text', text_content: textToSend }),
      });
      queryClient.invalidateQueries({ queryKey: ['chat-messages', otherId] });
      queryClient.invalidateQueries({ queryKey: ['network-conversations'] });
    } catch (err: any) {
      if (prevData) {
        queryClient.setQueryData(['chat-messages', otherId], prevData);
      }
      setTextInput(textToSend);
      setChatError(err.message || 'Failed to send message');
    } finally {
      setSending(false);
    }
  };

  const sendPhoto = async (file: File) => {
    if (!activeChat) return;
    setChatError('');
    setSending(true);
    const otherId = activeChat.connected_user_id;
    try {
      const dataUrl = await fileToCompressedDataUrl(file, 720);
      const tempId = `temp-photo-${Date.now()}`;
      const optimisticPhoto = {
        id: tempId,
        sender_id: user?.id,
        recipient_id: otherId,
        message_type: 'photo',
        media_url: dataUrl,
        created_at: new Date().toISOString().replace('T', ' ').slice(0, 19),
      };
      queryClient.setQueryData<{ messages: any[] }>(['chat-messages', otherId], (old) => ({
        messages: [...(old?.messages || []), optimisticPhoto],
      }));

      await api(`/network/messages/${otherId}`, {
        method: 'POST',
        body: JSON.stringify({ message_type: 'photo', media_data_url: dataUrl }),
      });
      queryClient.invalidateQueries({ queryKey: ['chat-messages', otherId] });
      queryClient.invalidateQueries({ queryKey: ['network-conversations'] });
    } catch (err: any) {
      setChatError(err.message || 'Failed to send photo');
    } finally {
      setSending(false);
    }
  };

  const deleteMessage = async (messageId: string, mode: 'me' | 'everyone') => {
    if (!activeChat) return;
    try {
      await api(`/network/messages/${messageId}?mode=${mode}`, { method: 'DELETE' });
      setDeleteMsgModal(null);
      queryClient.invalidateQueries({ queryKey: ['chat-messages', activeChat.connected_user_id] });
      queryClient.invalidateQueries({ queryKey: ['network-conversations'] });
    } catch (err: any) {
      setChatError(err.message || 'Could not delete message');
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
      {inlineToast && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold animate-fade-up">
          {inlineToast}
        </div>
      )}

      {/* Desktop/Tablet Section Switcher with Back Icon */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => navigate(-1)}
            className="p-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 cursor-pointer"
            aria-label="Go back"
            title="Back"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>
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
                      <div
                        key={u.id}
                        {...longPressProps(() =>
                          setLongPressUser({
                            ...u,
                            isConnected: Boolean(existingConn || u.isConnected),
                            connectionId: existingConn?.id || u.connectionId,
                          })
                        )}
                        className="py-3 flex items-center justify-between gap-3 select-none"
                      >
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
                      <div
                        key={u.id}
                        {...longPressProps(() =>
                          setLongPressUser({
                            ...u,
                            isConnected: Boolean(existingConn || u.isConnected),
                            connectionId: existingConn?.id || u.connectionId,
                          })
                        )}
                        className="py-3 flex items-center justify-between gap-3 select-none"
                      >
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
                    <div
                      key={c.connected_user_id}
                      {...longPressProps(() => setRecentMsgActionUser(c))}
                      className="py-3 flex items-center justify-between gap-3 select-none"
                    >
                      <button
                        type="button"
                        onClick={() => openChatWith(c)}
                        className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer"
                      >
                        <Avatar name={c.full_name} url={c.avatar_url} ring />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2">
                            <p className="text-sm font-bold text-slate-900 truncate flex items-center gap-2">
                              {c.full_name}
                              {Number(c.unreadCount || 0) > 0 && (
                                <span className="h-4 min-w-4 px-1 rounded-full bg-red-600 text-white text-[9px] font-bold inline-flex items-center justify-center">
                                  {c.unreadCount}
                                </span>
                              )}
                            </p>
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

      {/* TAB 3: PROFILE (Instagram-style Profile Layout) */}
      {tab === 'profile' && (
        <div className="space-y-4">
          {loadingMyProfile ? (
            <div className="card p-6 text-sm text-slate-500">Loading profile...</div>
          ) : (
            (() => {
              const p = myProfileData?.profile || {};
              const displayName = p.full_name || user?.full_name || 'Member';
              const displayUsername = p.username || user?.username || 'member';
              const displayCode = p.user_code || user?.user_code || '';
              const followersList = myFollowsData?.followers || [];
              const followingList = myFollowsData?.following || [];

              return (
                <div className="card overflow-hidden">
                  {/* Top Instagram-style Username Bar */}
                  <div className="px-4 sm:px-6 py-3 border-b border-slate-100 flex items-center justify-between">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <Lock className="h-3.5 w-3.5 text-slate-500 shrink-0" />
                      <span className="font-extrabold text-base text-slate-900 truncate">{displayUsername}</span>
                      <span className="h-2 w-2 rounded-full bg-red-600 shrink-0" />
                      {displayCode && (
                        <span className="ml-1.5 text-[11px] font-semibold px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200 shrink-0">
                          {displayCode}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={openMyQrModal}
                        className="p-2 rounded-xl hover:bg-slate-100 text-slate-700 cursor-pointer"
                        title="Share QR Profile"
                      >
                        <QrCode className="h-5 w-5 text-blue-700" />
                      </button>
                      <button
                        type="button"
                        onClick={openEditProfileModal}
                        className="p-2 rounded-xl hover:bg-slate-100 text-slate-700 cursor-pointer"
                        title="Edit Profile"
                      >
                        <SettingsIcon className="h-5 w-5" />
                      </button>
                    </div>
                  </div>

                  {/* Profile Header: Avatar + Name + 3-column Stats */}
                  <div className="p-4 sm:p-6 space-y-4">
                    <div className="flex items-center gap-4 sm:gap-7">
                      <div className="relative shrink-0">
                        <Avatar name={displayName} url={p.avatar_url} ring size="lg" />
                        <button
                          type="button"
                          onClick={openEditProfileModal}
                          className="absolute -bottom-0.5 -right-0.5 h-6 w-6 rounded-full bg-blue-700 text-white border-2 border-white flex items-center justify-center shadow-sm cursor-pointer"
                          title="Update profile photo"
                        >
                          <Plus className="h-3.5 w-3.5" />
                        </button>
                      </div>

                      <div className="flex-1 min-w-0 space-y-2.5">
                        <h1 className="text-base sm:text-lg font-bold text-slate-900 truncate">{displayName}</h1>
                        <div className="grid grid-cols-2 gap-4 text-left max-w-xs">
                          <button
                            type="button"
                            onClick={() => {
                              setFollowsSearch('');
                              setFollowsModal({ targetId: 'me', title: displayUsername, tab: 'connections' });
                            }}
                            className="cursor-pointer group"
                          >
                            <p className="text-base sm:text-lg font-extrabold text-slate-900 group-hover:text-blue-700">
                              {connections.length}
                            </p>
                            <p className="text-[11px] sm:text-xs text-slate-500">connections</p>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setFollowsSearch('');
                              setFollowsModal({ targetId: 'me', title: displayUsername, tab: 'following' });
                            }}
                            className="cursor-pointer group"
                          >
                            <p className="text-base sm:text-lg font-extrabold text-slate-900 group-hover:text-blue-700">
                              {p.followingCount ?? followingList.length}
                            </p>
                            <p className="text-[11px] sm:text-xs text-slate-500">following</p>
                          </button>
                        </div>
                      </div>
                    </div>

                    {/* Bio & Pills */}
                    <div className="space-y-2">
                      <p className="text-xs sm:text-sm text-slate-700 leading-relaxed">
                        {p.bio || 'Add a bio in Edit profile to share what you do.'}
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-slate-100 text-slate-800 text-[11px] font-semibold">
                          @{displayUsername}
                        </span>
                        {(p.designation || p.business_name) && (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-blue-50 text-blue-800 text-[11px] font-semibold">
                            {p.designation}
                            {p.business_name ? ` • ${p.business_name}` : ''}
                          </span>
                        )}
                        {p.city && (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-red-50 text-red-700 text-[11px] font-semibold">
                            {p.city}
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Profile Setup Percentage (hidden automatically at 100%) */}
                    {(() => {
                      const fields = [
                        p.full_name,
                        p.username,
                        p.avatar_url,
                        p.designation,
                        p.bio,
                        p.business_name,
                        p.business_category,
                        p.services_offered,
                        p.website,
                        p.city,
                      ];
                      const filled = fields.filter((v) => Boolean(String(v || '').trim())).length;
                      const pct = Math.round((filled / fields.length) * 100);
                      if (pct >= 100) return null;
                      return (
                        <div className="rounded-2xl bg-blue-50 border border-blue-200 p-3 space-y-2">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-bold text-slate-900">
                              Profile Setup: {pct}% Completed
                            </span>
                            <button
                              type="button"
                              onClick={openEditProfileModal}
                              className="text-[11px] font-bold text-blue-700 hover:underline cursor-pointer"
                            >
                              Complete Profile
                            </button>
                          </div>
                          <div className="h-2 w-full rounded-full bg-white overflow-hidden border border-blue-100">
                            <div
                              className="h-full bg-blue-700 rounded-full transition-all duration-300"
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </div>
                      );
                    })()}

                    {/* Instagram 3-Button Action Row (all on same page) */}
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={openEditProfileModal}
                        className="flex-1 py-2 px-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-900 text-xs font-bold cursor-pointer transition"
                      >
                        Edit profile
                      </button>
                      <button
                        type="button"
                        onClick={openMyQrModal}
                        className="flex-1 py-2 px-3 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition"
                      >
                        <Share2 className="h-3.5 w-3.5" /> Share profile
                      </button>
                      <button
                        type="button"
                        onClick={() => setTab('search')}
                        className="p-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-900 cursor-pointer transition"
                        title="Discover people"
                      >
                        <UserPlus className="h-4 w-4" />
                      </button>
                    </div>

                    {/* Story Highlights / Quick Shortcuts Row */}
                    <div className="flex items-center gap-4 overflow-x-auto pb-1 pt-1">
                      {[
                        { label: 'Search', icon: Search, action: () => setTab('search'), active: false },
                        { label: 'My QR', icon: QrCode, action: openMyQrModal, active: true },
                        { label: 'Edit', icon: SettingsIcon, action: openEditProfileModal, active: true },
                        { label: 'Messages', icon: MessageSquare, action: () => setTab('messages'), active: true },
                        { label: 'Events', icon: CalendarPlus, action: () => setTab('invites'), active: true },
                      ].map((item) => {
                        const Icon = item.icon;
                        return (
                          <button
                            key={item.label}
                            type="button"
                            onClick={item.action}
                            className="flex flex-col items-center gap-1.5 shrink-0 cursor-pointer group"
                          >
                            <div
                              className={`h-14 w-14 rounded-full flex items-center justify-center transition ${
                                item.active
                                  ? 'border-2 border-red-600 bg-blue-50 text-blue-700 group-hover:bg-blue-100'
                                  : 'border-2 border-slate-300 bg-white text-slate-700 group-hover:border-blue-600'
                              }`}
                            >
                              <Icon className="h-5 w-5" />
                            </div>
                            <span className="text-[11px] font-medium text-slate-700">{item.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Instagram Icon Tab Bar (Connections, Following, Business) */}
                  <div className="grid grid-cols-3 border-t border-slate-200">
                    {[
                      { key: 'connections', icon: Grid3X3, label: 'Connections' },
                      { key: 'following', icon: UserCheck, label: 'Following' },
                      { key: 'business', icon: Briefcase, label: 'Business' },
                    ].map((t) => {
                      const Icon = t.icon;
                      const active = profileSubTab === t.key;
                      return (
                        <button
                          key={t.key}
                          type="button"
                          onClick={() => setProfileSubTab(t.key as any)}
                          className={`py-3 flex flex-col items-center justify-center gap-1 border-b-2 transition cursor-pointer ${
                            active
                              ? 'border-blue-700 text-blue-700 bg-blue-50/40'
                              : 'border-transparent text-slate-400 hover:text-slate-700'
                          }`}
                          title={t.label}
                        >
                          <Icon className="h-4 w-4" />
                          <span className="text-[10px] font-semibold">{t.label}</span>
                        </button>
                      );
                    })}
                  </div>

                  {/* Sub-Tab Content */}
                  <div className="p-4 sm:p-5 bg-slate-50/60">
                    {profileSubTab === 'connections' && (
                      connections.length === 0 ? (
                        <div className="py-8 text-center space-y-2">
                          <Users className="h-8 w-8 text-slate-300 mx-auto" />
                          <p className="text-sm font-semibold text-slate-700">No connections yet</p>
                          <p className="text-xs text-slate-500">
                            Search people in Connection or scan a QR code to build your network.
                          </p>
                        </div>
                      ) : (
                        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
                          {connections.map((c) => (
                            <div
                              key={c.id}
                              {...longPressProps(() =>
                                setLongPressUser({
                                  id: c.connected_user_id,
                                  full_name: c.full_name,
                                  username: c.username,
                                  user_code: c.user_code,
                                  avatar_url: c.avatar_url,
                                  isConnected: true,
                                  connectionId: c.id,
                                })
                              )}
                              className="p-3.5 rounded-2xl border border-slate-200 bg-white space-y-3 select-none"
                            >
                              <div className="flex items-start justify-between gap-2">
                                <button
                                  type="button"
                                  onClick={() => setViewingProfileId(c.connected_user_id)}
                                  className="flex items-center gap-2.5 min-w-0 text-left cursor-pointer"
                                >
                                  <Avatar name={c.full_name} url={c.avatar_url} ring size="sm" />
                                  <div className="min-w-0">
                                    <h3 className="font-bold text-xs text-slate-900 truncate">{c.full_name}</h3>
                                    <p className="text-[11px] text-blue-700 font-semibold truncate">
                                      @{c.username || 'member'}
                                    </p>
                                    <p className="text-[10px] text-slate-500 truncate">
                                      {c.business_name || c.designation}
                                    </p>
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
                                  className="p-1 text-slate-400 hover:text-red-600 cursor-pointer"
                                  title="Remove connection"
                                >
                                  <UserMinus className="h-3.5 w-3.5" />
                                </button>
                              </div>

                              <div className={`grid ${c.isLeadMoved || movedLeadIds.includes(c.connected_user_id) ? 'grid-cols-2' : 'grid-cols-3'} gap-1.5`}>
                                <button
                                  type="button"
                                  onClick={() => openChatWith(c)}
                                  className="btn-primary py-1.5 text-[11px] flex items-center justify-center gap-1 cursor-pointer"
                                >
                                  <MessageSquare className="h-3 w-3" /> Chat
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setInviteModalUser(c)}
                                  className="py-1.5 rounded-xl border border-blue-200 bg-blue-50 text-blue-700 hover:bg-blue-100 text-[11px] font-semibold flex items-center justify-center gap-1 cursor-pointer"
                                >
                                  <CalendarPlus className="h-3 w-3" /> Invite
                                </button>
                                {!c.isLeadMoved && !movedLeadIds.includes(c.connected_user_id) && (
                                  <button
                                    type="button"
                                    onClick={() => convertConnectionToLead(c)}
                                    className="py-1.5 rounded-xl border border-slate-200 hover:border-blue-300 text-[11px] font-semibold text-slate-700 flex items-center justify-center gap-1 cursor-pointer"
                                  >
                                    <TrendingUp className="h-3 w-3 text-red-600" /> Lead
                                  </button>
                                )}
                              </div>
                            </div>
                          ))}
                        </div>
                      )
                    )}

                    {profileSubTab === 'following' && (
                      loadingMyFollows ? (
                        <p className="text-xs text-slate-500 py-6 text-center">Loading following...</p>
                      ) : followingList.length === 0 ? (
                        <p className="text-xs text-slate-500 py-6 text-center">You are not following anyone yet.</p>
                      ) : (
                        <div className="bg-white rounded-2xl border border-slate-200 divide-y divide-slate-100">
                          {followingList.map((f) => (
                            <div
                              key={f.id}
                              {...longPressProps(() => setLongPressUser(f))}
                              className="p-3 flex items-center justify-between gap-3 select-none"
                            >
                              <button
                                type="button"
                                onClick={() => setViewingProfileId(f.id)}
                                className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer"
                              >
                                <Avatar name={f.full_name} url={f.avatar_url} ring size="sm" />
                                <div className="min-w-0">
                                  <p className="text-xs font-bold text-slate-900 truncate">{f.full_name}</p>
                                  <p className="text-[11px] text-blue-700 font-semibold truncate">
                                    @{f.username || 'member'} {f.user_code ? `• ${f.user_code}` : ''}
                                  </p>
                                </div>
                              </button>
                              <div className="flex items-center gap-2 shrink-0">
                                <button
                                  type="button"
                                  onClick={() =>
                                    openChatWith({
                                      connected_user_id: f.id,
                                      full_name: f.full_name,
                                      username: f.username,
                                      avatar_url: f.avatar_url,
                                      designation: f.designation,
                                    })
                                  }
                                  className="px-3 py-1.5 rounded-xl bg-blue-50 text-blue-700 text-xs font-semibold cursor-pointer"
                                >
                                  Message
                                </button>
                                {f.connectionId && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setConfirmRemove({
                                        connectionId: f.connectionId,
                                        username: f.username,
                                        fullName: f.full_name,
                                      })
                                    }
                                    className="px-3 py-1.5 rounded-xl bg-red-50 text-red-600 text-xs font-semibold cursor-pointer"
                                  >
                                    Remove
                                  </button>
                                )}
                              </div>
                            </div>
                          ))}
                        </div>
                      )
                    )}

                    {profileSubTab === 'business' && (
                      <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-2.5 text-xs">
                        <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                          <span className="font-bold text-sm text-slate-900">Business Details</span>
                          <button
                            type="button"
                            onClick={() => setFullDetailsOpen(true)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-blue-50 hover:bg-blue-100 text-blue-700 text-xs font-semibold cursor-pointer"
                            title="View Full User & Business Details"
                          >
                            <Maximize2 className="h-3.5 w-3.5" /> View Full
                          </button>
                        </div>
                        <div>
                          <span className="font-semibold text-slate-500">Business Name: </span>
                          <span className="font-bold text-slate-900">{p.business_name || 'Not set'}</span>
                        </div>
                        <div>
                          <span className="font-semibold text-slate-500">Category: </span>
                          <span className="text-slate-800">{p.business_category || 'Not set'}</span>
                        </div>
                        <div>
                          <span className="font-semibold text-slate-500">Services Offered: </span>
                          <span className="text-slate-800">{p.services_offered || 'Not set'}</span>
                        </div>
                        <div>
                          <span className="font-semibold text-slate-500">Website: </span>
                          {p.website ? (
                            <a href={p.website} target="_blank" rel="noreferrer" className="text-blue-700 underline">
                              {p.website}
                            </a>
                          ) : (
                            <span className="text-slate-500">Not set</span>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              );
            })()
          )}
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
                      <button
                        type="button"
                        onClick={() => {
                          setFollowsSearch('');
                          setFollowsModal({
                            targetId: p.id,
                            title: p.username || p.full_name,
                            tab: 'connections',
                          });
                        }}
                        className="cursor-pointer hover:bg-white rounded-xl py-1 transition"
                      >
                        <p className="text-base font-extrabold text-slate-900">{p.followersCount ?? 0}</p>
                        <p className="text-[11px] text-slate-500">connections</p>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setFollowsSearch('');
                          setFollowsModal({
                            targetId: p.id,
                            title: p.username || p.full_name,
                            tab: 'following',
                          });
                        }}
                        className="cursor-pointer hover:bg-white rounded-xl py-1 transition"
                      >
                        <p className="text-base font-extrabold text-slate-900">{p.followingCount ?? 0}</p>
                        <p className="text-[11px] text-slate-500">following</p>
                      </button>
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
                        ) : p.followsViewer ? (
                          <button
                            type="button"
                            onClick={() => followBackMut.mutate(p.id)}
                            disabled={followBackMut.isPending}
                            className="btn-primary w-full py-2.5 text-xs flex items-center justify-center gap-1.5 cursor-pointer"
                          >
                            <UserPlus className="h-4 w-4" /> Connect Back
                          </button>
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

      {/* FOLLOWERS / FOLLOWING LIST MODAL */}
      {followsModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-end sm:items-center justify-center sm:p-4">
          <div className="bg-white w-full sm:max-w-md h-[78vh] sm:h-[560px] sm:rounded-3xl rounded-t-3xl flex flex-col overflow-hidden shadow-2xl border border-slate-200 animate-fade-up">
            <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
              <span className="font-bold text-sm text-slate-900">@{followsModal.title}</span>
              <button
                type="button"
                onClick={() => setFollowsModal(null)}
                className="p-1.5 rounded-xl hover:bg-slate-100 text-slate-500 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="grid grid-cols-2 border-b border-slate-200">
              <button
                type="button"
                onClick={() => setFollowsModal({ ...followsModal, tab: 'connections' })}
                className={`py-2.5 text-xs font-bold border-b-2 cursor-pointer ${
                  followsModal.tab === 'connections'
                    ? 'border-blue-700 text-blue-700'
                    : 'border-transparent text-slate-500'
                }`}
              >
                Connections ({modalFollowsData?.followers?.length ?? 0})
              </button>
              <button
                type="button"
                onClick={() => setFollowsModal({ ...followsModal, tab: 'following' })}
                className={`py-2.5 text-xs font-bold border-b-2 cursor-pointer ${
                  followsModal.tab === 'following'
                    ? 'border-blue-700 text-blue-700'
                    : 'border-transparent text-slate-500'
                }`}
              >
                Following ({modalFollowsData?.following?.length ?? 0})
              </button>
            </div>

            <div className="p-3 border-b border-slate-100">
              <div className="relative">
                <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  value={followsSearch}
                  onChange={(e) => setFollowsSearch(e.target.value)}
                  placeholder="Search"
                  className="input-field pl-8 py-2 text-xs"
                />
              </div>
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-slate-100 px-4">
              {loadingModalFollows ? (
                <p className="text-xs text-slate-500 py-8 text-center">Loading...</p>
              ) : (
                (() => {
                  const rawList =
                    followsModal.tab === 'connections'
                      ? modalFollowsData?.followers || []
                      : modalFollowsData?.following || [];
                  const q = followsSearch.trim().toLowerCase().replace(/^@/, '');
                  const filtered = q
                    ? rawList.filter(
                        (u) =>
                          u.full_name?.toLowerCase().includes(q) ||
                          u.username?.toLowerCase().includes(q) ||
                          u.user_code?.toLowerCase().includes(q)
                      )
                    : rawList;

                  if (filtered.length === 0) {
                    return (
                      <p className="text-xs text-slate-500 py-10 text-center">
                        No users in {followsModal.tab}.
                      </p>
                    );
                  }

                  return filtered.map((u) => (
                    <div key={u.id} className="py-3 flex items-center justify-between gap-3">
                      <button
                        type="button"
                        onClick={() => {
                          setFollowsModal(null);
                          setViewingProfileId(u.id);
                        }}
                        className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer"
                      >
                        <Avatar name={u.full_name} url={u.avatar_url} ring size="sm" />
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-slate-900 truncate">{u.full_name}</p>
                          <p className="text-[11px] text-blue-700 font-semibold truncate">
                            @{u.username || 'member'} {u.user_code ? `• ${u.user_code}` : ''}
                          </p>
                        </div>
                      </button>

                      {!u.isSelf && (
                        u.isConnected ? (
                          <div className="flex items-center gap-1.5 shrink-0">
                            <span className="px-2.5 py-1.5 rounded-xl bg-slate-100 text-slate-700 text-xs font-semibold">
                              Following
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                setFollowsModal(null);
                                openChatWith({
                                  connected_user_id: u.id,
                                  full_name: u.full_name,
                                  username: u.username,
                                  avatar_url: u.avatar_url,
                                  designation: u.designation,
                                });
                              }}
                              className="px-3 py-1.5 rounded-xl bg-blue-50 text-blue-700 text-xs font-semibold cursor-pointer"
                            >
                              Message
                            </button>
                          </div>
                        ) : u.followsViewer || followsModal.tab === 'connections' ? (
                          <button
                            type="button"
                            onClick={() => followBackMut.mutate(u.id)}
                            disabled={followBackMut.isPending}
                            className="btn-primary px-3 py-1.5 text-xs cursor-pointer shrink-0"
                          >
                            Connect Back
                          </button>
                        ) : u.hasPendingRequest ? (
                          <span className="px-3 py-1.5 rounded-xl bg-slate-100 text-slate-600 text-xs font-semibold shrink-0">
                            Requested
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => connectMut.mutate(u.id)}
                            className="btn-primary px-3 py-1.5 text-xs cursor-pointer shrink-0"
                          >
                            Connect
                          </button>
                        )
                      )}
                    </div>
                  ));
                })()
              )}
            </div>
          </div>
        </div>
      )}

      {/* ON-PAGE EDIT PROFILE MODAL (with instant photo preview before save) */}
      {editProfileOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4 overflow-y-auto">
          <div className="card w-full max-w-lg p-5 sm:p-6 space-y-4 max-h-[90vh] overflow-y-auto animate-fade-up">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <h3 className="font-bold text-base text-slate-900">Edit Profile</h3>
              <button type="button" onClick={() => setEditProfileOpen(false)} className="p-1.5 rounded-xl bg-slate-100 cursor-pointer">
                <X className="h-4 w-4" />
              </button>
            </div>

            {editError && <p className="text-xs text-red-600 bg-red-50 p-2.5 rounded-xl">{editError}</p>}

            <form onSubmit={saveEditProfile} className="space-y-3.5">
              <div className="flex items-center gap-4">
                <Avatar name={editForm.full_name} url={editForm.avatar_url} ring size="lg" />
                <label className="px-3.5 py-2 rounded-xl bg-blue-50 hover:bg-blue-100 text-blue-800 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer">
                  <Camera className="h-4 w-4" /> Choose Photo
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      if (!file) return;
                      const previewUrl = await fileToCompressedDataUrl(file, 420);
                      setEditForm((prev) => ({ ...prev, avatar_url: previewUrl }));
                    }}
                  />
                </label>
              </div>

              <div className="grid sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold mb-1">Full Name</label>
                  <input required value={editForm.full_name} onChange={(e) => setEditForm({ ...editForm, full_name: e.target.value })} className="input-field" />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Username</label>
                  <input value={editForm.username} onChange={(e) => setEditForm({ ...editForm, username: e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, '') })} className="input-field" />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Designation</label>
                  <input value={editForm.designation} onChange={(e) => setEditForm({ ...editForm, designation: e.target.value })} className="input-field" />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Business Name</label>
                  <input value={editForm.business_name} onChange={(e) => setEditForm({ ...editForm, business_name: e.target.value })} className="input-field" />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Category</label>
                  <input value={editForm.business_category} onChange={(e) => setEditForm({ ...editForm, business_category: e.target.value })} className="input-field" />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Website</label>
                  <input value={editForm.website} onChange={(e) => setEditForm({ ...editForm, website: e.target.value })} className="input-field" />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Bio</label>
                <textarea rows={2} value={editForm.bio} onChange={(e) => setEditForm({ ...editForm, bio: e.target.value })} className="input-field" />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Services Offered</label>
                <input value={editForm.services_offered} onChange={(e) => setEditForm({ ...editForm, services_offered: e.target.value })} className="input-field" />
              </div>
              <button type="submit" disabled={savingProfile} className="btn-primary w-full py-2.5 text-xs cursor-pointer disabled:opacity-50">
                {savingProfile ? 'Saving...' : 'Save Profile'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* ON-PAGE MY QR SHARE MODAL */}
      {myQrOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="card w-full max-w-sm p-6 space-y-4 text-center animate-fade-up relative">
            <button type="button" onClick={() => setMyQrOpen(false)} className="absolute right-4 top-4 p-1.5 rounded-xl bg-slate-100 cursor-pointer">
              <X className="h-4 w-4" />
            </button>
            <h3 className="font-bold text-base text-slate-900">Share Profile QR</h3>
            {myQrDataUrl ? (
              <img src={myQrDataUrl} alt="My LinkWell QR" className="mx-auto rounded-2xl border-4 border-blue-100" />
            ) : (
              <div className="py-16 text-xs text-slate-500">Generating QR code...</div>
            )}
            {myQrShareUrl && (
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard.writeText(myQrShareUrl);
                  showToast('Profile link copied!');
                }}
                className="btn-primary w-full py-2.5 text-xs flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Copy className="h-3.5 w-3.5" /> Copy Profile Link
              </button>
            )}
          </div>
        </div>
      )}

      {/* ON-PAGE VIEW FULL USER & BUSINESS DETAILS MODAL */}
      {fullDetailsOpen && myProfileData?.profile && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4 overflow-y-auto">
          <div className="card w-full max-w-md p-6 space-y-4 max-h-[90vh] overflow-y-auto animate-fade-up relative">
            <button type="button" onClick={() => setFullDetailsOpen(false)} className="absolute right-4 top-4 p-1.5 rounded-xl bg-slate-100 cursor-pointer">
              <X className="h-4 w-4" />
            </button>
            <div className="flex items-center gap-3.5">
              <Avatar name={myProfileData.profile.full_name} url={myProfileData.profile.avatar_url} ring size="md" />
              <div>
                <h3 className="font-bold text-base text-slate-900">{myProfileData.profile.full_name}</h3>
                <p className="text-xs font-semibold text-blue-700">
                  @{myProfileData.profile.username} • {myProfileData.profile.user_code}
                </p>
              </div>
            </div>
            <div className="space-y-2 text-xs bg-slate-50 rounded-2xl p-4 border border-slate-200">
              <p><span className="font-semibold text-slate-500">Designation:</span> {myProfileData.profile.designation || 'Not set'}</p>
              <p><span className="font-semibold text-slate-500">Bio:</span> {myProfileData.profile.bio || 'Not set'}</p>
              <p><span className="font-semibold text-slate-500">Mobile:</span> {myProfileData.profile.mobile || 'Not set'}</p>
              <p><span className="font-semibold text-slate-500">City:</span> {myProfileData.profile.city || 'Not set'}</p>
              <p><span className="font-semibold text-slate-500">Business Name:</span> {myProfileData.profile.business_name || 'Not set'}</p>
              <p><span className="font-semibold text-slate-500">Category:</span> {myProfileData.profile.business_category || 'Not set'}</p>
              <p><span className="font-semibold text-slate-500">Services Offered:</span> {myProfileData.profile.services_offered || 'Not set'}</p>
              <p><span className="font-semibold text-slate-500">Website:</span> {myProfileData.profile.website || 'Not set'}</p>
              <p><span className="font-semibold text-slate-500">Address:</span> {myProfileData.profile.address || 'Not set'}</p>
              <p><span className="font-semibold text-slate-500">GSTIN:</span> {myProfileData.profile.gstin || 'Not set'}</p>
              <p><span className="font-semibold text-slate-500">Connections:</span> {myProfileData.profile.followersCount ?? 0} • <span className="font-semibold text-slate-500">Following:</span> {myProfileData.profile.followingCount ?? 0}</p>
            </div>
          </div>
        </div>
      )}

      {/* CONNECTION MOVED TO LEAD POPUP */}
      {leadMovedModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="card w-full max-w-sm p-6 text-center space-y-4 animate-fade-up">
            <div className="h-12 w-12 rounded-full bg-emerald-50 text-emerald-700 mx-auto flex items-center justify-center">
              <Check className="h-6 w-6" />
            </div>
            <div className="space-y-1">
              <h3 className="text-base font-bold text-slate-900">Connection Moved to Lead</h3>
              <p className="text-xs text-slate-600">
                <strong>{leadMovedModal}</strong> has been moved to your Leads pipeline.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setLeadMovedModal(null)}
              className="btn-primary w-full py-2.5 text-xs cursor-pointer"
            >
              OK
            </button>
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
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() =>
                    startInAppCall({
                      calleeId: activeChat.connected_user_id,
                      fullName: activeChat.full_name,
                      avatarUrl: activeChat.avatar_url,
                    })
                  }
                  className="p-2 rounded-xl bg-blue-50 hover:bg-blue-100 text-blue-700 cursor-pointer"
                  title="Voice Call"
                >
                  <Phone className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setActiveChat(null)}
                  className="p-2 rounded-xl hover:bg-slate-100 text-slate-500 cursor-pointer"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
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
                        {m.message_type === 'deleted' || m.deleted_for_everyone ? (
                          <p className={`italic text-xs ${isMine ? 'text-blue-200' : 'text-slate-400'}`}>
                            This message was deleted
                          </p>
                        ) : (
                          <>
                            {m.message_type === 'text' && <p className="whitespace-pre-wrap">{m.text_content}</p>}
                            {m.message_type === 'call' && (
                              <div className="flex items-center gap-2 text-xs font-semibold">
                                <Phone className="h-3.5 w-3.5 shrink-0" />
                                <span>{m.text_content || 'Voice Call'}</span>
                              </div>
                            )}
                            {m.message_type === 'photo' && m.media_url && (
                              <div className="space-y-1.5">
                                <button
                                  type="button"
                                  onClick={() => setViewerPhotoUrl(m.media_url)}
                                  className="block cursor-pointer w-52 sm:w-60"
                                >
                                  <img
                                    src={m.media_url}
                                    alt="Shared"
                                    className="w-full h-auto max-h-60 rounded-xl object-cover bg-slate-100 block"
                                  />
                                </button>
                                <a
                                  href={m.media_url}
                                  download={`linkwell-photo-${m.id}.jpg`}
                                  className={`inline-flex items-center gap-1 text-[11px] font-semibold underline ${
                                    isMine ? 'text-blue-100' : 'text-blue-700'
                                  }`}
                                >
                                  <Download className="h-3 w-3" /> Save Image
                                </a>
                              </div>
                            )}
                            {m.message_type === 'voice' && m.media_url && (
                              <audio controls src={m.media_url} className="max-w-[230px] h-9" />
                            )}
                          </>
                        )}
                        <div className={`flex items-center gap-2 mt-1 ${isMine ? 'justify-end' : 'justify-start'}`}>
                          <p className={`text-[10px] ${isMine ? 'text-blue-200' : 'text-slate-400'}`}>
                            {new Date(m.created_at + 'Z').toLocaleTimeString([], {
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                            {isMine && Boolean(m.is_read) && ' • Seen'}
                          </p>
                          {isMine && !m.deleted_for_everyone && m.message_type !== 'deleted' && !String(m.id).startsWith('temp-') && (
                            <button
                              type="button"
                              onClick={() => setDeleteMsgModal({ id: m.id })}
                              className="text-blue-200 hover:text-white cursor-pointer"
                              title="Delete message"
                            >
                              <Trash2 className="h-3 w-3" />
                            </button>
                          )}
                        </div>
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
      {/* PHOTO VIEWER + SAVE IMAGE MODAL */}
      {viewerPhotoUrl && (
        <div className="fixed inset-0 z-[60] bg-slate-900/90 flex flex-col items-center justify-center p-4" onClick={() => setViewerPhotoUrl(null)}>
          <div className="w-full max-w-2xl flex items-center justify-between mb-3" onClick={(e) => e.stopPropagation()}>
            <a
              href={viewerPhotoUrl}
              download={`linkwell-photo-${Date.now()}.jpg`}
              className="px-4 py-2 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-xs font-bold inline-flex items-center gap-1.5"
            >
              <Download className="h-4 w-4" /> Save Image
            </a>
            <button
              type="button"
              onClick={() => setViewerPhotoUrl(null)}
              className="p-2 rounded-xl bg-white/15 text-white hover:bg-white/25 cursor-pointer"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
          <img
            src={viewerPhotoUrl}
            alt="Full preview"
            className="max-h-[80vh] max-w-full rounded-2xl object-contain shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          />
        </div>
      )}

      {/* LONG-PRESS RECENT MESSAGE OPTIONS MODAL */}
      {recentMsgActionUser && (
        <div className="fixed inset-0 z-[60] bg-slate-900/50 flex items-center justify-center p-4" onClick={() => setRecentMsgActionUser(null)}>
          <div className="card w-full max-w-xs p-5 space-y-2.5 animate-fade-up" onClick={(e) => e.stopPropagation()}>
            <h3 className="font-bold text-sm text-slate-900 pb-1 truncate">{recentMsgActionUser.full_name}</h3>
            <button
              type="button"
              onClick={() => {
                const targetId = recentMsgActionUser.connected_user_id;
                setRecentMsgActionUser(null);
                setViewingProfileId(targetId);
              }}
              className="w-full py-2.5 px-3 rounded-xl bg-blue-50 hover:bg-blue-100 text-blue-700 text-xs font-bold cursor-pointer"
            >
              View Profile
            </button>
            <button
              type="button"
              onClick={() => deleteConversationMut.mutate(recentMsgActionUser.connected_user_id)}
              disabled={deleteConversationMut.isPending}
              className="w-full py-2.5 px-3 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
            >
              {deleteConversationMut.isPending ? 'Deleting...' : 'Delete Messages'}
            </button>
            <button
              type="button"
              onClick={() => setRecentMsgActionUser(null)}
              className="w-full py-2 px-3 rounded-xl border border-slate-200 text-slate-600 text-xs font-semibold cursor-pointer"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {/* LONG-PRESS USER PROFILE OPTIONS MODAL */}
      {longPressUser && (
        <div className="fixed inset-0 z-[60] bg-slate-900/50 flex items-center justify-center p-4" onClick={() => setLongPressUser(null)}>
          <div className="card w-full max-w-xs p-5 space-y-2.5 animate-fade-up" onClick={(e) => e.stopPropagation()}>
            <div className="pb-1">
              <h3 className="font-bold text-sm text-slate-900 truncate">{longPressUser.full_name}</h3>
              {longPressUser.username && (
                <p className="text-[11px] font-semibold text-blue-700 truncate">@{longPressUser.username}</p>
              )}
            </div>
            <button
              type="button"
              onClick={() => {
                const targetId = longPressUser.id;
                setLongPressUser(null);
                setViewingProfileId(targetId);
              }}
              className="w-full py-2.5 px-3 rounded-xl bg-blue-50 hover:bg-blue-100 text-blue-700 text-xs font-bold cursor-pointer"
            >
              View Profile
            </button>
            {longPressUser.isConnected ? (
              <>
                {longPressUser.connectionId && (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        const target = longPressUser;
                        setLongPressUser(null);
                        setConfirmRemove({
                          connectionId: target.connectionId,
                          username: target.username,
                          fullName: target.full_name,
                        });
                      }}
                      className="w-full py-2.5 px-3 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold cursor-pointer"
                    >
                      Remove Connection
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const connId = longPressUser.connectionId;
                        setLongPressUser(null);
                        removeMut.mutate(connId);
                      }}
                      className="w-full py-2.5 px-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold cursor-pointer"
                    >
                      Unfollow
                    </button>
                  </>
                )}
              </>
            ) : longPressUser.hasPendingRequest ? (
              <div className="w-full py-2.5 px-3 rounded-xl bg-slate-100 text-slate-500 text-xs font-semibold text-center">
                Request Sent
              </div>
            ) : (
              <button
                type="button"
                onClick={() => {
                  const targetId = longPressUser.id;
                  setLongPressUser(null);
                  connectMut.mutate(targetId);
                }}
                className="btn-primary w-full py-2.5 px-3 text-xs font-bold cursor-pointer"
              >
                Send Connection Request
              </button>
            )}
            <button
              type="button"
              onClick={() => setLongPressUser(null)}
              className="w-full py-2 px-3 rounded-xl border border-slate-200 text-slate-600 text-xs font-semibold cursor-pointer"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {/* WHATSAPP-STYLE DELETE MESSAGE MODAL */}
      {deleteMsgModal && (
        <div className="fixed inset-0 z-[60] bg-slate-900/50 flex items-center justify-center p-4">
          <div className="card w-full max-w-xs p-5 space-y-2.5 animate-fade-up">
            <h3 className="font-bold text-sm text-slate-900 pb-1">Delete message?</h3>
            <button
              type="button"
              onClick={() => deleteMessage(deleteMsgModal.id, 'everyone')}
              className="w-full py-2.5 px-3 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold cursor-pointer"
            >
              Delete for everyone
            </button>
            <button
              type="button"
              onClick={() => deleteMessage(deleteMsgModal.id, 'me')}
              className="w-full py-2.5 px-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-900 text-xs font-bold cursor-pointer"
            >
              Delete for me
            </button>
            <button
              type="button"
              onClick={() => setDeleteMsgModal(null)}
              className="w-full py-2 px-3 rounded-xl border border-slate-200 text-slate-600 text-xs font-semibold cursor-pointer"
            >
              Cancel
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
