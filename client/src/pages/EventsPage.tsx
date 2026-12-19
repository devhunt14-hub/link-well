import { FormEvent, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarDays, Clock, Download, MapPin, Plus, Send, Trash2, UserPlus, Users, X } from 'lucide-react';
import { api } from '../lib/api';

export function EventsPage() {
  const queryClient = useQueryClient();
  const [showModal, setShowModal] = useState(false);
  const [selectedEventId, setSelectedEventId] = useState<string | null>(null);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [selectedConnIds, setSelectedConnIds] = useState<string[]>([]);
  const [toastMsg, setToastMsg] = useState('');
  const [form, setForm] = useState({
    name: '',
    event_type: 'Conference',
    event_date: new Date().toISOString().slice(0, 10),
    event_time: '10:00',
    location: '',
    organizer: '',
    description: '',
    notes: '',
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

  const createMut = useMutation({
    mutationFn: (payload: any) => api('/events', { method: 'POST', body: JSON.stringify(payload) }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['events'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      setShowModal(false);
      setForm({ name: '', event_type: 'Conference', event_date: new Date().toISOString().slice(0, 10), event_time: '10:00', location: '', organizer: '', description: '', notes: '' });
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
    createMut.mutate(form);
  };

  const events = data?.events || [];
  const connections = netData?.connections || [];

  const toggleConn = (uid: string) => {
    setSelectedConnIds((prev) => (prev.includes(uid) ? prev.filter((id) => id !== uid) : [...prev, uid]));
  };

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Networking Events</h1>
          <p className="text-sm text-slate-500">Organize conferences, meetups, invite connections & track event ROI</p>
        </div>
        <button type="button" onClick={() => setShowModal(true)} className="btn-primary px-4 py-2.5 text-xs inline-flex items-center gap-1.5 cursor-pointer shrink-0">
          <Plus className="h-4 w-4" /> Create Event
        </button>
      </div>

      {toastMsg && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm font-semibold">
          {toastMsg}
        </div>
      )}

      <div className="grid lg:grid-cols-3 gap-5">
        <div className="lg:col-span-2 grid sm:grid-cols-2 gap-4">
          {events.length === 0 ? (
            <div className="sm:col-span-2 card p-10 text-center text-sm text-slate-500">No events yet. Create your first networking event!</div>
          ) : (
            events.map((ev) => (
              <div
                key={ev.id}
                onClick={() => setSelectedEventId(ev.id)}
                className={`card p-5 cursor-pointer transition ${selectedEventId === ev.id ? 'border-2 border-blue-700' : 'hover:border-blue-300'}`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span className="text-[11px] font-bold uppercase px-2 py-0.5 rounded-full bg-blue-100 text-blue-800">{ev.event_type}</span>
                    <h3 className="font-bold text-base text-slate-900 mt-2">{ev.name}</h3>
                  </div>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      deleteMut.mutate(ev.id);
                    }}
                    className="p-1 text-slate-400 hover:text-red-600"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
                <div className="mt-3 space-y-1 text-xs text-slate-600">
                  <p className="flex items-center gap-1.5">
                    <CalendarDays className="h-3.5 w-3.5 text-blue-700 shrink-0" />
                    <span>{ev.event_date}</span>
                    {ev.event_time && (
                      <span className="inline-flex items-center gap-1 text-slate-600">
                        • <Clock className="h-3 w-3 text-blue-700" /> {ev.event_time}
                      </span>
                    )}
                  </p>
                  {ev.location && <p className="flex items-center gap-1.5"><MapPin className="h-3.5 w-3.5 text-blue-700 shrink-0" /> <span className="truncate">{ev.location}</span></p>}
                </div>
                <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-xs font-semibold">
                  <span className="flex items-center gap-1 text-slate-700"><Users className="h-3.5 w-3.5 text-blue-700" /> {ev.contacts_count || 0} Contacts</span>
                  <span className="text-blue-700">{ev.leads_count || 0} Leads</span>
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
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <h2 className="font-bold text-lg text-slate-900 break-words">{detailData.event.name}</h2>
                  <p className="text-xs text-slate-500">
                    {detailData.event.event_date}
                    {detailData.event.event_time ? ` • ${detailData.event.event_time}` : ''}
                    {detailData.event.location ? ` • ${detailData.event.location}` : ''}
                  </p>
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

      {showModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <div className="w-full max-w-lg bg-white rounded-2xl p-6 space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <h2 className="font-bold text-lg">Create Networking Event</h2>
              <button type="button" onClick={() => setShowModal(false)} className="p-1.5 rounded-lg bg-slate-100"><X className="h-4 w-4" /></button>
            </div>
            <form onSubmit={handleSubmit} className="space-y-3.5">
              <div>
                <label className="block text-xs font-semibold mb-1">Event Name *</label>
                <input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="input-field" placeholder="Global Founders Summit 2026" />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold mb-1">Event Type</label>
                  <select value={form.event_type} onChange={(e) => setForm({ ...form, event_type: e.target.value })} className="input-field">
                    <option>Conference</option>
                    <option>Meetup</option>
                    <option>Trade Expo</option>
                    <option>BNI / Chapter</option>
                    <option>Webinar</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Event Date *</label>
                  <input type="date" required value={form.event_date} onChange={(e) => setForm({ ...form, event_date: e.target.value })} className="input-field" />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Event Time</label>
                  <input type="time" value={form.event_time} onChange={(e) => setForm({ ...form, event_time: e.target.value })} className="input-field" />
                </div>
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
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setShowModal(false)} className="px-4 py-2.5 rounded-xl border border-slate-300 text-sm font-semibold">Cancel</button>
                <button type="submit" disabled={createMut.isPending} className="btn-primary px-6 py-2.5 text-sm cursor-pointer">Save Event</button>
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
                        <p className="text-[11px] text-slate-500 truncate">@{c.username} {c.business_name ? `• ${c.business_name}` : ''}</p>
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
    </div>
  );
}
