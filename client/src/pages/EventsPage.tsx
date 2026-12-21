import { FormEvent, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarDays, Check, Clock, Download, ExternalLink, ImagePlus, MapPin, MessageCircle, Plus, Send, Trash2, UserPlus, Users, X } from 'lucide-react';
import { api } from '../lib/api';
import { getCurrentTimeStr, getTodayDateStr } from '../lib/countryCodes';
import { fileToCompressedDataUrl } from '../lib/pushNotifications';
import { buildEventWhatsAppUrl, normalizeExternalUrl } from '../lib/share';
import { ConfirmDeleteModal } from '../components/ConfirmDeleteModal';

export function EventsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const queryClient = useQueryClient();
  const [activeTab, setActiveTab] = useState<'events' | 'invites'>(
    searchParams.get('tab') === 'invites' ? 'invites' : 'events'
  );
  const [showModal, setShowModal] = useState(searchParams.get('create') === '1');
  const [selectedEventId, setSelectedEventId] = useState<string | null>(null);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [selectedConnIds, setSelectedConnIds] = useState<string[]>([]);
  const [createInviteIds, setCreateInviteIds] = useState<string[]>([]);
  const [confirmDeleteEvent, setConfirmDeleteEvent] = useState<{ id: string; name: string } | null>(null);
  const [shareEventPrompt, setShareEventPrompt] = useState<any | null>(null);
  const [formError, setFormError] = useState('');
  const [toastMsg, setToastMsg] = useState('');

  useEffect(() => {
    if (searchParams.get('create') === '1') {
      setShowModal(true);
      setActiveTab('events');
    }
    const eventParam = searchParams.get('event');
    if (eventParam) {
      setSelectedEventId(eventParam);
      setActiveTab('events');
    }
  }, [searchParams]);
  const [form, setForm] = useState({
    name: '',
    event_type: '',
    event_date: getTodayDateStr(),
    event_time: '',
    end_date: getTodayDateStr(),
    end_time: '',
    location: '',
    organizer: '',
    description: '',
    notes: '',
    poster_url: '',
    ticket_link: '',
  });

  const { data } = useQuery({
    queryKey: ['events'],
    queryFn: () => api<{ events: any[] }>('/events'),
  });

  const { data: detailData } = useQuery({
    queryKey: ['event-detail', selectedEventId],
    queryFn: () => api<any>(`/events/${selectedEventId}`),
    enabled: Boolean(selectedEventId),
  });

  const { data: netData } = useQuery({
    queryKey: ['network'],
    queryFn: () => api<{ connections: any[] }>('/network'),
  });

  const { data: receivedInvitesData } = useQuery({
    queryKey: ['event-invites-received'],
    queryFn: () => api<{ invites: any[] }>('/events/invites/received'),
  });

  const { data: sentInvitesData } = useQuery({
    queryKey: ['event-invites-sent'],
    queryFn: () => api<{ invites: any[] }>('/events/invites/sent'),
  });

  const createMut = useMutation({
    mutationFn: async (payload: any) => {
      const res = await api<{ event: any }>('/events', { method: 'POST', body: JSON.stringify(payload) });
      if (res?.event?.id && createInviteIds.length > 0) {
        await api(`/events/${res.event.id}/invite`, {
          method: 'POST',
          body: JSON.stringify({ recipientIds: createInviteIds }),
        });
      }
      return res;
    },
    onSuccess: (res: any) => {
      setConfirmDeleteEvent(null);
      queryClient.invalidateQueries({ queryKey: ['events'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      queryClient.invalidateQueries({ queryKey: ['event-invites-sent'] });
      setShowModal(false);
      if (searchParams.get('create')) setSearchParams({}, { replace: true });
      if (res?.event) {
        setShareEventPrompt(res.event);
      }
      setToastMsg(createInviteIds.length > 0 ? 'Event created & invites sent!' : 'Event created!');
      window.setTimeout(() => setToastMsg(''), 3500);
      setCreateInviteIds([]);
      setFormError('');
      setForm({
        name: '',
        event_type: 'Conference',
        event_date: getTodayDateStr(),
        event_time: '',
        end_date: getTodayDateStr(),
        end_time: '',
        location: '',
        organizer: '',
        description: '',
        notes: '',
        poster_url: '',
        ticket_link: '',
      });
    },
  });

  const respondInviteMut = useMutation({
    mutationFn: ({ inviteId, decision }: { inviteId: string; decision: 'accepted' | 'declined' }) =>
      api(`/events/invites/${inviteId}/respond`, { method: 'POST', body: JSON.stringify({ decision }) }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['event-invites-received'] });
      queryClient.invalidateQueries({ queryKey: ['event-invites-sent'] });
      queryClient.invalidateQueries({ queryKey: ['events'] });
    },
  });

  const inviteMut = useMutation({
    mutationFn: ({ eventId, recipientIds }: { eventId: string; recipientIds: string[] }) =>
      api(`/events/${eventId}/invite`, { method: 'POST', body: JSON.stringify({ recipientIds }) }),
    onSuccess: (res: any) => {
      queryClient.invalidateQueries({ queryKey: ['event-invites-sent'] });
      setInviteOpen(false);
      setSelectedConnIds([]);
      setToastMsg(res?.message || 'Invites sent!');
      window.setTimeout(() => setToastMsg(''), 3500);
    },
  });

  const deleteMut = useMutation({
    mutationFn: (id: string) => api(`/events/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      setConfirmDeleteEvent(null);
      queryClient.invalidateQueries({ queryKey: ['events'] });
      queryClient.invalidateQueries({ queryKey: ['event-invites-sent'] });
      queryClient.invalidateQueries({ queryKey: ['event-invites-received'] });
      if (selectedEventId) setSelectedEventId(null);
      setToastMsg('Event deleted and invited connections notified.');
      window.setTimeout(() => setToastMsg(''), 3500);
    },
  });

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    setFormError('');
    const todayStr = getTodayDateStr();
    const nowStr = getCurrentTimeStr();
    if (!form.event_date || form.event_date < todayStr) {
      setFormError('Start date cannot be in the past.');
      return;
    }
    if (form.event_date === todayStr && form.event_time && form.event_time < nowStr) {
      setFormError('Start time cannot be in the past.');
      return;
    }
    if (form.end_date && form.end_date < form.event_date) {
      setFormError('End date cannot be earlier than start date.');
      return;
    }
    createMut.mutate(form);
  };

  const events = data?.events || [];
  const connections = netData?.connections || [];
  const receivedInvites = receivedInvitesData?.invites || [];
  const sentInvites = sentInvitesData?.invites || [];
  const pendingInvitesCount = receivedInvites.filter((i: any) => i.status === 'pending').length;

  const toggleConn = (uid: string) => {
    setSelectedConnIds((prev) => (prev.includes(uid) ? prev.filter((id) => id !== uid) : [...prev, uid]));
  };

  const toggleCreateInvite = (uid: string) => {
    setCreateInviteIds((prev) => (prev.includes(uid) ? prev.filter((id) => id !== uid) : [...prev, uid]));
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Networking Events</h1>
          <p className="text-sm text-slate-500">Create events, invite connections & manage event invites</p>
        </div>
        <button type="button" onClick={() => setShowModal(true)} className="btn-primary px-4 py-2.5 text-xs inline-flex items-center gap-1.5 cursor-pointer shrink-0 self-start sm:self-auto">
          <Plus className="h-4 w-4" /> Create Event
        </button>
      </div>

      {/* Events / Event Invites Switcher */}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setActiveTab('events')}
          className={`px-4 py-2 rounded-xl text-xs font-semibold cursor-pointer transition ${
            activeTab === 'events' ? 'bg-blue-700 text-white' : 'bg-white border border-slate-200 text-slate-700'
          }`}
        >
          My Events ({events.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('invites')}
          className={`px-4 py-2 rounded-xl text-xs font-semibold cursor-pointer transition inline-flex items-center gap-1.5 ${
            activeTab === 'invites' ? 'bg-blue-700 text-white' : 'bg-white border border-slate-200 text-slate-700'
          }`}
        >
          Event Invites
          {pendingInvitesCount > 0 && (
            <span className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold ${activeTab === 'invites' ? 'bg-white text-blue-700' : 'bg-red-600 text-white'}`}>
              {pendingInvitesCount}
            </span>
          )}
        </button>
      </div>

      {toastMsg && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm font-semibold">
          {toastMsg}
        </div>
      )}

      {activeTab === 'invites' ? (
        <div className="grid lg:grid-cols-2 gap-5">
          <div className="card p-5 space-y-3">
            <h2 className="font-bold text-base text-slate-900">Received Invites ({receivedInvites.length})</h2>
            {receivedInvites.length === 0 ? (
              <p className="text-xs text-slate-500 py-6 text-center">No event invites received yet.</p>
            ) : (
              <div className="space-y-3">
                {receivedInvites.map((inv: any) => (
                  <div key={inv.id} className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/50 space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-bold text-sm text-slate-900 truncate">{inv.event_name}</p>
                        <p className="text-xs text-slate-600">
                          Invited by <span className="font-semibold">{inv.sender_name || inv.sender_username}</span>
                        </p>
                        <p className="text-[11px] text-slate-500 mt-0.5">
                          {inv.event_date} {inv.event_time ? `â€¢ ${inv.event_time}` : ''} {inv.location ? `â€¢ ${inv.location}` : ''}
                        </p>
                      </div>
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase shrink-0 ${
                        inv.status === 'accepted' ? 'bg-emerald-100 text-emerald-800' : inv.status === 'declined' ? 'bg-red-100 text-red-700' : 'bg-amber-100 text-amber-800'
                      }`}>
                        {inv.status}
                      </span>
                    </div>
                    {inv.status === 'pending' && (
                      <div className="flex items-center gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => respondInviteMut.mutate({ inviteId: inv.id, decision: 'accepted' })}
                          className="btn-primary px-3 py-1.5 text-xs inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Check className="h-3.5 w-3.5" /> Accept
                        </button>
                        <button
                          type="button"
                          onClick={() => respondInviteMut.mutate({ inviteId: inv.id, decision: 'declined' })}
                          className="px-3 py-1.5 rounded-xl border border-red-200 text-red-600 hover:bg-red-50 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <X className="h-3.5 w-3.5" /> Decline
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="card p-5 space-y-3">
            <h2 className="font-bold text-base text-slate-900">Sent Invites ({sentInvites.length})</h2>
            {sentInvites.length === 0 ? (
              <p className="text-xs text-slate-500 py-6 text-center">No event invites sent yet. Select an event or create one to invite connections.</p>
            ) : (
              <div className="space-y-3">
                {sentInvites.map((inv: any) => (
                  <div key={inv.id} className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/50 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-bold text-sm text-slate-900 truncate">{inv.event_name}</p>
                      <p className="text-xs text-slate-600 truncate">To: {inv.recipient_name || inv.recipient_username}</p>
                      <p className="text-[11px] text-slate-500">{inv.event_date}</p>
                    </div>
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase shrink-0 ${
                      inv.status === 'accepted' ? 'bg-emerald-100 text-emerald-800' : inv.status === 'declined' ? 'bg-red-100 text-red-700' : 'bg-blue-100 text-blue-800'
                    }`}>
                      {inv.status}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      ) : (
      <div className="grid lg:grid-cols-3 gap-5">
        <div className="lg:col-span-2 grid sm:grid-cols-2 gap-4">
          {events.length === 0 ? (
            <div className="sm:col-span-2 card p-10 text-center text-sm text-slate-500">No events yet. Create your first networking event!</div>
          ) : (
            events.map((ev) => (
              <div
                key={ev.id}
                onClick={() => setSelectedEventId(ev.id)}
                className={`card overflow-hidden cursor-pointer transition ${selectedEventId === ev.id ? 'border-2 border-blue-700' : 'hover:border-blue-300'}`}
              >
                {ev.poster_url && (
                  <div className="w-full h-36 bg-slate-100 overflow-hidden">
                    <img src={ev.poster_url} alt={ev.name} className="w-full h-full object-cover" />
                  </div>
                )}
                <div className="p-4 sm:p-5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <span className="text-[11px] font-bold uppercase px-2 py-0.5 rounded-full bg-blue-100 text-blue-800">{ev.event_type}</span>
                      <h3 className="font-bold text-base text-slate-900 mt-2 break-words">{ev.name}</h3>
                    </div>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setConfirmDeleteEvent({ id: ev.id, name: ev.name });
                      }}
                      className="p-1 text-slate-400 hover:text-red-600 shrink-0 cursor-pointer"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                  <div className="mt-3 space-y-1 text-xs text-slate-600">
                    <p className="flex flex-wrap items-center gap-1.5">
                      <CalendarDays className="h-3.5 w-3.5 text-blue-700 shrink-0" />
                      <span>Start: {ev.event_date}</span>
                      {ev.event_time && (
                        <span className="inline-flex items-center gap-1 text-slate-600">
                          â€¢ <Clock className="h-3 w-3 text-blue-700" /> {ev.event_time}
                        </span>
                      )}
                    </p>
                    {(ev.end_date || ev.end_time) && (
                      <p className="flex flex-wrap items-center gap-1.5 pl-5 text-slate-500">
                        <span>End: {ev.end_date || ev.event_date}</span>
                        {ev.end_time && <span>â€¢ {ev.end_time}</span>}
                      </p>
                    )}
                    {ev.location && <p className="flex items-center gap-1.5"><MapPin className="h-3.5 w-3.5 text-blue-700 shrink-0" /> <span className="truncate">{ev.location}</span></p>}
                  </div>
                  <div className="mt-4 pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs font-semibold">
                    <span className="flex items-center gap-1 text-slate-700"><Users className="h-3.5 w-3.5 text-blue-700" /> {ev.contacts_count || 0} Contacts</span>
                    <div className="flex items-center gap-2">
                      {ev.ticket_link && (
                        <a
                          href={normalizeExternalUrl(ev.ticket_link)}
                          target="_blank"
                          rel="noreferrer"
                          onClick={(e) => e.stopPropagation()}
                          className="px-2 py-1 rounded-lg bg-blue-50 text-blue-700 inline-flex items-center gap-1"
                        >
                          <ExternalLink className="h-3 w-3" /> Tickets
                        </a>
                      )}
                      <a
                        href={buildEventWhatsAppUrl(ev)}
                        target="_blank"
                        rel="noreferrer"
                        onClick={(e) => e.stopPropagation()}
                        className="px-2 py-1 rounded-lg bg-emerald-50 text-emerald-700 inline-flex items-center gap-1"
                        title="Share Event on WhatsApp"
                      >
                        <MessageCircle className="h-3 w-3" /> Share
                      </a>
                    </div>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>

        {/* Event Detail Panel */}
        <div className="card p-5 space-y-4">
          {!selectedEventId || !detailData ? (
            <p className="text-sm text-slate-500 py-8 text-center">Select an event to view contacts, leads & performance</p>
          ) : (
            <>
              {detailData.event.poster_url && (
                <div className="w-full rounded-xl overflow-hidden border border-slate-200 bg-slate-100">
                  <img src={detailData.event.poster_url} alt={detailData.event.name} className="w-full max-h-56 object-cover" />
                </div>
              )}
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <h2 className="font-bold text-lg text-slate-900 break-words">{detailData.event.name}</h2>
                  <p className="text-xs text-slate-500">
                    Start: {detailData.event.event_date}
                    {detailData.event.event_time ? ` â€¢ ${detailData.event.event_time}` : ''}
                  </p>
                  {(detailData.event.end_date || detailData.event.end_time) && (
                    <p className="text-xs text-slate-500">
                      End: {detailData.event.end_date || detailData.event.event_date}
                      {detailData.event.end_time ? ` â€¢ ${detailData.event.end_time}` : ''}
                    </p>
                  )}
                  {detailData.event.location && <p className="text-xs text-slate-500">{detailData.event.location}</p>}
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => { setSelectedConnIds([]); setInviteOpen(true); }}
                    className="px-2.5 py-2 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                    title="Invite Connections"
                  >
                    <UserPlus className="h-3.5 w-3.5" /> Invite
                  </button>
                  <a href={`/api/events/${selectedEventId}/export`} className="p-2 rounded-xl bg-blue-50 text-blue-700" title="Export Event Contacts">
                    <Download className="h-4 w-4" />
                  </a>
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                {detailData.event.ticket_link && (
                  <a
                    href={normalizeExternalUrl(detailData.event.ticket_link)}
                    target="_blank"
                    rel="noreferrer"
                    className="btn-primary flex-1 py-2 px-3 text-xs gap-1.5"
                  >
                    <ExternalLink className="h-3.5 w-3.5" /> Get Tickets
                  </a>
                )}
                <a
                  href={buildEventWhatsAppUrl(detailData.event)}
                  target="_blank"
                  rel="noreferrer"
                  className="flex-1 py-2 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5"
                >
                  <MessageCircle className="h-3.5 w-3.5" /> Share on WhatsApp
                </a>
              </div>

              <div className="grid grid-cols-2 gap-2.5 text-center">
                <div className="p-3 rounded-xl bg-slate-50">
                  <p className="text-lg font-bold text-slate-900">{detailData.performance.totalContacts}</p>
                  <p className="text-[11px] text-slate-500">Contacts</p>
                </div>
                <div className="p-3 rounded-xl bg-slate-50">
                  <p className="text-lg font-bold text-blue-700">{detailData.performance.totalLeads}</p>
                  <p className="text-[11px] text-slate-500">Leads</p>
                </div>
              </div>

              <div>
                <h3 className="text-xs font-bold uppercase text-slate-500 mb-2">Event Contacts</h3>
                <div className="space-y-2 max-h-60 overflow-y-auto">
                  {detailData.contacts.length === 0 ? (
                    <p className="text-xs text-slate-400">No contacts linked to this event yet.</p>
                  ) : (
                    detailData.contacts.map((c: any) => (
                      <div key={c.id} className="p-2.5 rounded-xl bg-slate-50 text-xs">
                        <p className="font-semibold text-slate-900">{c.full_name}</p>
                        <p className="text-slate-500">{c.business_name || c.phone || c.email}</p>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </>
          )}
        </div>
      </div>
      )}

      {shareEventPrompt && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center ios-modal-overlay">
          <div className="card w-full max-w-sm p-5 space-y-4 animate-fade-up">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-base font-bold text-slate-900">Event Created!</h3>
                <p className="text-xs text-slate-600 mt-0.5">
                  Share <strong>{shareEventPrompt.name}</strong> on WhatsApp? Recipients without an account will be invited to sign up on Lead Note.
                </p>
              </div>
              <button type="button" onClick={() => setShareEventPrompt(null)} className="p-1.5 rounded-lg bg-slate-100 cursor-pointer">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex gap-2.5">
              <button type="button" onClick={() => setShareEventPrompt(null)} className="flex-1 py-2.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 cursor-pointer">
                Done
              </button>
              <a
                href={buildEventWhatsAppUrl(shareEventPrompt)}
                target="_blank"
                rel="noreferrer"
                onClick={() => setShareEventPrompt(null)}
                className="flex-1 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5"
              >
                <MessageCircle className="h-4 w-4" /> Share WhatsApp
              </a>
            </div>
          </div>
        </div>
      )}

      {showModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-start sm:items-center justify-center ios-modal-overlay overflow-y-auto">
          <div className="w-full max-w-lg bg-white rounded-2xl my-auto p-4 sm:p-6 ios-modal-card space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <h2 className="font-bold text-lg">Create Networking Event</h2>
              <button type="button" onClick={() => setShowModal(false)} className="p-1.5 rounded-lg bg-slate-100 cursor-pointer"><X className="h-4 w-4" /></button>
            </div>
            {formError && <p className="text-xs text-red-600 bg-red-50 p-2.5 rounded-xl font-semibold">{formError}</p>}
            <form onSubmit={handleSubmit} className="space-y-3.5">
              <div>
                <label className="block text-xs font-semibold mb-1">Event Name *</label>
                <input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="input-field" placeholder="Global Founders Summit 2026" />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Event Poster (Optional)</label>
                <div className="flex items-center gap-3">
                  {form.poster_url ? (
                    <div className="relative h-20 w-32 rounded-xl overflow-hidden border border-slate-200 shrink-0">
                      <img src={form.poster_url} alt="Poster preview" className="h-full w-full object-cover" />
                      <button
                        type="button"
                        onClick={() => setForm({ ...form, poster_url: '' })}
                        className="absolute top-1 right-1 p-1 rounded-full bg-slate-900/70 text-white cursor-pointer"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </div>
                  ) : null}
                  <label className="flex-1 py-2.5 px-3 rounded-xl border border-dashed border-slate-300 bg-slate-50 hover:bg-blue-50 text-xs font-semibold text-slate-700 flex items-center justify-center gap-1.5 cursor-pointer">
                    <ImagePlus className="h-4 w-4 text-blue-700" />
                    {form.poster_url ? 'Change Event Poster' : 'Upload Event Poster'}
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={async (e) => {
                        const f = e.target.files?.[0];
                        if (!f) return;
                        try {
                          const dataUrl = await fileToCompressedDataUrl(f, 960);
                          setForm((prev) => ({ ...prev, poster_url: dataUrl }));
                        } catch {
                          setFormError('Could not read poster image.');
                        }
                        e.target.value = '';
                      }}
                    />
                  </label>
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Event Type *</label>
                <input
                  required
                  value={form.event_type}
                  onChange={(e) => setForm({ ...form, event_type: e.target.value })}
                  className="input-field"
                  placeholder="Enter event type (e.g. Conference, Meetup, Expo...)"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold mb-1">Start Date *</label>
                  <input type="date" min={getTodayDateStr()} required value={form.event_date} onChange={(e) => setForm({ ...form, event_date: e.target.value, end_date: form.end_date && form.end_date < e.target.value ? e.target.value : form.end_date })} className="input-field" />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Start Time</label>
                  <input type="time" min={form.event_date === getTodayDateStr() ? getCurrentTimeStr() : undefined} value={form.event_time} onChange={(e) => setForm({ ...form, event_time: e.target.value })} className="input-field" />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">End Date</label>
                  <input type="date" min={form.event_date || getTodayDateStr()} value={form.end_date} onChange={(e) => setForm({ ...form, end_date: e.target.value })} className="input-field" />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">End Time</label>
                  <input type="time" value={form.end_time} onChange={(e) => setForm({ ...form, end_time: e.target.value })} className="input-field" />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Event Ticket Link / Website (Optional)</label>
                <input
                  type="text"
                  inputMode="url"
                  value={form.ticket_link}
                  onChange={(e) => setForm({ ...form, ticket_link: e.target.value })}
                  className="input-field"
                  placeholder="www.instagram.com or ticket URL"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold mb-1">Location</label>
                  <input value={form.location} onChange={(e) => setForm({ ...form, location: e.target.value })} className="input-field" />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Organizer</label>
                  <input value={form.organizer} onChange={(e) => setForm({ ...form, organizer: e.target.value })} className="input-field" />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Description</label>
                <textarea rows={2} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} className="input-field" />
              </div>
              {connections.length > 0 && (
                <div>
                  <label className="block text-xs font-semibold mb-1">Invite Connections (Optional)</label>
                  <div className="max-h-32 overflow-y-auto space-y-1.5 border border-slate-200 rounded-xl p-2 bg-slate-50/50">
                    {connections.map((c: any) => {
                      const uid = c.connected_user_id;
                      const checked = createInviteIds.includes(uid);
                      return (
                        <label key={uid} className="flex items-center gap-2.5 p-1.5 rounded-lg hover:bg-white cursor-pointer text-xs">
                          <input type="checkbox" checked={checked} onChange={() => toggleCreateInvite(uid)} className="h-3.5 w-3.5 accent-blue-700" />
                          <span className="font-semibold text-slate-800 truncate">{c.full_name}</span>
                          {c.username && <span className="text-slate-500 truncate">@{c.username}</span>}
                        </label>
                      );
                    })}
                  </div>
                </div>
              )}
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setShowModal(false);
                    if (searchParams.get('create')) setSearchParams({}, { replace: true });
                  }}
                  className="px-4 py-2.5 rounded-xl border border-slate-300 text-sm font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button type="submit" disabled={createMut.isPending} className="btn-primary px-6 py-2.5 text-sm cursor-pointer">
                  {createMut.isPending ? 'Saving...' : createInviteIds.length > 0 ? `Create & Invite (${createInviteIds.length})` : 'Save Event'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {inviteOpen && selectedEventId && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white rounded-2xl p-5 max-h-[85dvh] flex flex-col space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <h2 className="font-bold text-base text-slate-900">Invite Connections to Event</h2>
              <button type="button" onClick={() => setInviteOpen(false)} className="p-1.5 rounded-lg bg-slate-100 cursor-pointer"><X className="h-4 w-4" /></button>
            </div>
            <div className="flex-1 overflow-y-auto space-y-2">
              {connections.length === 0 ? (
                <p className="text-xs text-slate-500 text-center py-6">No network connections yet.</p>
              ) : (
                connections.map((c: any) => {
                  const uid = c.connected_user_id;
                  const checked = selectedConnIds.includes(uid);
                  return (
                    <label
                      key={uid}
                      className={`flex items-center gap-3 p-2.5 rounded-xl border cursor-pointer transition ${
                        checked ? 'border-blue-600 bg-blue-50/70' : 'border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      <input type="checkbox" checked={checked} onChange={() => toggleConn(uid)} className="h-4 w-4 accent-blue-700" />
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-bold text-slate-900 truncate">{c.full_name}</p>
                        <p className="text-[11px] text-slate-500 truncate">@{c.username} {c.business_name ? `â€¢ ${c.business_name}` : ''}</p>
                      </div>
                    </label>
                  );
                })
              )}
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
              <button type="button" onClick={() => setInviteOpen(false)} className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-semibold">Cancel</button>
              <button
                type="button"
                disabled={selectedConnIds.length === 0 || inviteMut.isPending}
                onClick={() => inviteMut.mutate({ eventId: selectedEventId, recipientIds: selectedConnIds })}
                className="btn-primary px-4 py-2 text-xs inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Send className="h-3.5 w-3.5" /> {inviteMut.isPending ? 'Sending...' : `Send Invite (${selectedConnIds.length})`}
              </button>
            </div>
          </div>
        </div>
      )}
      <ConfirmDeleteModal
        open={Boolean(confirmDeleteEvent)}
        title="Delete Event"
        itemName={confirmDeleteEvent?.name}
        loading={deleteMut.isPending}
        onCancel={() => setConfirmDeleteEvent(null)}
        onConfirm={() => confirmDeleteEvent && deleteMut.mutate(confirmDeleteEvent.id)}
      />
    </div>
  );
}
