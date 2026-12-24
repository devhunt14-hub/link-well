import { FormEvent, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { BellRing, Calendar, Clock, Eye, MapPin, MessageCircle, Pencil, Plus, Trash2, X } from 'lucide-react';
import { api } from '../lib/api';
import { COUNTRY_CODES, getCurrentTimeStr, getTodayDateStr } from '../lib/countryCodes';
import { buildMeetingWhatsAppUrl, formatMinutesAsHoursMinutes } from '../lib/share';

function isMeetingOverdue(m: any): boolean {
  if (!m) return false;
  if (m.status === 'missed') return true;
  if (m.status === 'completed' || m.status === 'cancelled' || m.status === 'confirmed') return false;
  const raw = m.scheduled_at || (m.meeting_date ? `${m.meeting_date}T${m.meeting_time || '23:59'}:00` : '');
  if (!raw) return false;
  const ts = new Date(raw).getTime();
  return Number.isFinite(ts) && ts < Date.now();
}

export function MeetingsPage() {
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const [view, setView] = useState<'list' | 'overdue' | 'daily' | 'weekly' | 'monthly' | 'alarms'>('list');
  const [showModal, setShowModal] = useState(searchParams.get('add') === '1');
  const [viewMeeting, setViewMeeting] = useState<any | null>(null);

  useEffect(() => {
    if (searchParams.get('add') === '1') {
      setEditingId(null);
      setFormError('');
      setShowModal(true);
      setSearchParams({}, { replace: true });
    }
  }, [searchParams, setSearchParams]);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [confirmDeleteAlarm, setConfirmDeleteAlarm] = useState<{ id: string; title: string } | null>(null);
  const [alarmNotice, setAlarmNotice] = useState('');
  const [sharePrompt, setSharePrompt] = useState<any | null>(null);
  const [formError, setFormError] = useState('');
  const [customHours, setCustomHours] = useState('');
  const [customMins, setCustomMins] = useState('');
  const [countryCode, setCountryCode] = useState('+91');
  const [form, setForm] = useState({
    contact_id: '',
    contact_name: '',
    business_name: '',
    contact_phone: '',
    purpose: '',
    meeting_type: 'Business Discussion',
    meeting_date: getTodayDateStr(),
    meeting_time: '',
    duration_minutes: 30,
    location: '',
    notes: '',
    reminder_minutes: [] as number[],
  });

  const { data: meetingsData } = useQuery({
    queryKey: ['meetings'],
    queryFn: () => api<{ meetings: any[] }>('/meetings'),
  });

  const { data: contactsData } = useQuery({
    queryKey: ['contacts'],
    queryFn: () => api<{ contacts: any[] }>('/contacts'),
  });

  const { data: alarmHistory } = useQuery({
    queryKey: ['alarm-history'],
    queryFn: () => api<{ events: any[]; snoozes: any[] }>('/alarms/history'),
    enabled: view === 'alarms',
  });

  const createMut = useMutation({
    mutationFn: (payload: any) => api('/meetings', { method: 'POST', body: JSON.stringify(payload) }),
    onSuccess: (_res, payload) => {
      queryClient.invalidateQueries({ queryKey: ['meetings'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      setShowModal(false);
      setEditingId(null);
      setFormError('');
      const hasPhone = Boolean(String(payload?.contact_phone || '').replace(/\D/g, '').length >= 8);
      if (hasPhone) {
        const waUrl = buildMeetingWhatsAppUrl(payload);
        // Attempt direct redirect to the entered contact's WhatsApp chat; keep modal open as iOS Safari fallback
        const opened = window.open(waUrl, '_blank', 'noopener,noreferrer');
        if (!opened) {
          window.location.href = waUrl;
        }
      }
      setSharePrompt(payload);
    },
  });

  const updateMut = useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: any }) =>
      api(`/meetings/${id}`, { method: 'PUT', body: JSON.stringify(payload) }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['meetings'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      setShowModal(false);
      setEditingId(null);
      setFormError('');
      setAlarmNotice('Alarm updated');
      window.setTimeout(() => setAlarmNotice(''), 3500);
    },
  });

  const statusMut = useMutation({
    mutationFn: ({ id, status }: { id: string; status: string }) =>
      api<{ meeting?: any }>(`/meetings/${id}`, { method: 'PUT', body: JSON.stringify({ status }) }),
    onMutate: async ({ id, status }) => {
      await queryClient.cancelQueries({ queryKey: ['meetings'] });
      const prev = queryClient.getQueryData<{ meetings: any[] }>(['meetings']);
      if (prev?.meetings) {
        queryClient.setQueryData(['meetings'], {
          ...prev,
          meetings: prev.meetings.map((m) => (m.id === id ? { ...m, status } : m)),
        });
      }
      return { prev };
    },
    onError: (err: any, _vars, ctx) => {
      if (ctx?.prev) {
        queryClient.setQueryData(['meetings'], ctx.prev);
      }
      setAlarmNotice(err?.message || 'Could not update meeting status');
      window.setTimeout(() => setAlarmNotice(''), 3500);
    },
    onSuccess: (res, { id, status }) => {
      const updated = res?.meeting;
      if (updated) {
        const prev = queryClient.getQueryData<{ meetings: any[] }>(['meetings']);
        if (prev?.meetings) {
          queryClient.setQueryData(['meetings'], {
            ...prev,
            meetings: prev.meetings.map((m) => (m.id === id ? { ...m, ...updated } : m)),
          });
        }
      }
      queryClient.invalidateQueries({ queryKey: ['meetings'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      const label = status.charAt(0).toUpperCase() + status.slice(1);
      setAlarmNotice(`Meeting status changed to ${label}`);
      window.setTimeout(() => setAlarmNotice(''), 3000);
    },
  });

  const deleteMut = useMutation({
    mutationFn: (id: string) => api(`/meetings/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      setConfirmDeleteAlarm(null);
      queryClient.invalidateQueries({ queryKey: ['meetings'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      setAlarmNotice('Alarm deleted');
      window.setTimeout(() => setAlarmNotice(''), 3500);
    },
  });

  const toggleReminder = (mins: number) => {
    setForm((prev) => ({
      ...prev,
      reminder_minutes: prev.reminder_minutes.includes(mins)
        ? prev.reminder_minutes.filter((m) => m !== mins)
        : [...prev.reminder_minutes, mins],
    }));
  };

  const addCustomReminder = () => {
    const hrs = Number(customHours || 0);
    const mins = Number(customMins || 0);
    if (!Number.isFinite(hrs) || !Number.isFinite(mins) || hrs < 0 || mins < 0) return;
    if (customHours.trim() === '' && customMins.trim() === '') return;
    const total = Math.round(hrs * 60 + mins);
    setForm((prev) => ({
      ...prev,
      reminder_minutes: prev.reminder_minutes.includes(total)
        ? prev.reminder_minutes
        : [...prev.reminder_minutes, total],
    }));
    setCustomHours('');
    setCustomMins('');
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    setFormError('');
    const todayStr = getTodayDateStr();
    const nowTimeStr = getCurrentTimeStr();
    if (!form.meeting_date || form.meeting_date < todayStr || (form.meeting_date === todayStr && (!form.meeting_time || form.meeting_time <= nowTimeStr))) {
      setFormError('Please select a future date and time (past dates and times are disabled).');
      return;
    }
    const cleanTime = form.meeting_time.length === 5 ? `${form.meeting_time}:00` : form.meeting_time;
    const scheduled_at = new Date(`${form.meeting_date}T${cleanTime}`).toISOString();
    const phoneVal = form.contact_phone.trim()
      ? (form.contact_phone.trim().startsWith('+') ? form.contact_phone.trim() : `${countryCode} ${form.contact_phone.trim()}`)
      : '';
    const payload = { ...form, contact_phone: phoneVal, scheduled_at };
    if (editingId) {
      updateMut.mutate({ id: editingId, payload: { ...payload, status: 'upcoming' } });
    } else {
      createMut.mutate(payload);
    }
  };

  const openEditModal = (m: any) => {
    setFormError('');
    setEditingId(m.id);
    setForm({
      contact_id: m.contact_id || '',
      contact_name: m.contact_name || '',
      business_name: m.business_name || '',
      contact_phone: m.contact_phone || '',
      purpose: m.purpose || '',
      meeting_type: m.meeting_type || 'Business Discussion',
      meeting_date: m.meeting_date || getTodayDateStr(),
      meeting_time: m.meeting_time || '',
      duration_minutes: Number(m.duration_minutes || 30),
      location: m.location || '',
      notes: m.notes || '',
      reminder_minutes: (m.reminders || []).map((r: any) => Number(r.minutes_before)).filter((n: number) => !Number.isNaN(n)),
    });
    setShowModal(true);
  };

  const meetings = meetingsData?.meetings || [];
  const overdueMeetings = meetings.filter(isMeetingOverdue);
  const today = new Date().toISOString().slice(0, 10);
  const weekEnd = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);
  const monthPrefix = today.slice(0, 7);

  const filteredMeetings =
    view === 'overdue'
      ? overdueMeetings
      : view === 'daily'
      ? meetings.filter((m) => m.meeting_date === today && !isMeetingOverdue(m))
      : view === 'weekly'
      ? meetings.filter((m) => m.meeting_date >= today && m.meeting_date <= weekEnd && !isMeetingOverdue(m))
      : view === 'monthly'
      ? meetings.filter((m) => String(m.meeting_date).startsWith(monthPrefix))
      : meetings;

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Meetings & Smart Alarms</h1>
          <p className="text-sm text-slate-500">Schedule meetings with multi-interval ringing alarms & snooze</p>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => {
              setEditingId(null);
              setFormError('');
              setShowModal(true);
            }}
            className="btn-primary px-4 py-2.5 text-xs inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="h-4 w-4" /> Schedule Meeting
          </button>
        </div>
      </div>

      {alarmNotice && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold animate-fade-up">
          {alarmNotice}
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        {[
          { key: 'list', label: `All Meetings (${meetings.length})` },
          { key: 'overdue', label: `Overdue (${overdueMeetings.length})`, warn: overdueMeetings.length > 0 },
          { key: 'daily', label: 'Daily View' },
          { key: 'weekly', label: 'Weekly View' },
          { key: 'monthly', label: 'Monthly View' },
          { key: 'alarms', label: 'Alarm & Snooze History' },
        ].map((v: any) => (
          <button
            key={v.key}
            type="button"
            onClick={() => setView(v.key as any)}
            className={`px-3.5 py-2 rounded-xl text-xs font-semibold cursor-pointer ${
              view === v.key
                ? v.warn
                  ? 'bg-red-600 text-white'
                  : 'bg-blue-700 text-white'
                : v.warn
                ? 'bg-red-50 border border-red-200 text-red-700'
                : 'bg-white border border-slate-200 text-slate-700'
            }`}
          >
            {v.label}
          </button>
        ))}
      </div>

      {view === 'alarms' ? (
        <div className="grid lg:grid-cols-2 gap-5">
          <div className="card p-5 space-y-3">
            <h2 className="font-bold text-base">Alarm Events</h2>
            {(alarmHistory?.events || []).length === 0 ? (
              <p className="text-sm text-slate-500">No alarm events recorded yet.</p>
            ) : (
              alarmHistory!.events.map((ev) => (
                <div key={ev.id} className="p-3 rounded-xl bg-slate-50 flex items-center justify-between text-xs">
                  <div>
                    <p className="font-semibold text-slate-900">{ev.title}</p>
                    <p className="text-slate-500">{new Date(ev.triggered_at).toLocaleString()}</p>
                  </div>
                  <span className="px-2 py-0.5 rounded-full bg-blue-100 text-blue-800 font-semibold uppercase">{ev.status}</span>
                </div>
              ))
            )}
          </div>
          <div className="card p-5 space-y-3">
            <h2 className="font-bold text-base">Snooze History</h2>
            {(alarmHistory?.snoozes || []).length === 0 ? (
              <p className="text-sm text-slate-500">No snooze history yet.</p>
            ) : (
              alarmHistory!.snoozes.map((sn) => (
                <div key={sn.id} className="p-3 rounded-xl bg-amber-50 flex items-center justify-between text-xs">
                  <div>
                    <p className="font-semibold text-amber-900">Snoozed {sn.snooze_minutes} minutes</p>
                    <p className="text-amber-700">Next ring: {new Date(sn.next_trigger_at).toLocaleString()}</p>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      ) : filteredMeetings.length === 0 ? (
        <div className="card p-10 text-center text-sm text-slate-500">No meetings in this view.</div>
      ) : (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredMeetings.map((m) => {
            const overdue = isMeetingOverdue(m);
            return (
            <div key={m.id} className={`card p-5 space-y-3 ${overdue ? 'border-red-300 bg-red-50/20' : ''}`}>
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[11px] font-bold uppercase px-2 py-0.5 rounded-full bg-blue-100 text-blue-800">{m.meeting_type}</span>
                    {m.status === 'confirmed' && (
                      <span className="text-[11px] font-bold uppercase px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800">Confirmed</span>
                    )}
                    {m.status === 'completed' && (
                      <span className="text-[11px] font-bold uppercase px-2 py-0.5 rounded-full bg-slate-200 text-slate-700">Completed</span>
                    )}
                    {m.status === 'cancelled' && (
                      <span className="text-[11px] font-bold uppercase px-2 py-0.5 rounded-full bg-amber-100 text-amber-800">Cancelled</span>
                    )}
                    {overdue && (
                      <span className="text-[11px] font-bold uppercase px-2 py-0.5 rounded-full bg-red-600 text-white">Overdue</span>
                    )}
                  </div>
                  <h3 className="font-bold text-base text-slate-900 mt-2 break-words">{m.contact_name}</h3>
                  {m.business_name && <p className="text-xs text-slate-500 break-words">{m.business_name}</p>}
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => setViewMeeting(m)}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-blue-700 hover:bg-blue-50 cursor-pointer"
                    title="View Meeting"
                  >
                    <Eye className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => openEditModal(m)}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-blue-700 hover:bg-blue-50 cursor-pointer"
                    title="Edit Alarm"
                  >
                    <Pencil className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteAlarm({ id: m.id, title: `${m.contact_name} — ${m.purpose}` })}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 cursor-pointer"
                    title="Delete Alarm"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
              <p className="text-sm text-slate-700 font-medium break-words">{m.purpose}</p>
              <div className="space-y-1.5 text-xs text-slate-600">
                <p className="flex items-start gap-1.5 min-w-0">
                  <Calendar className={`h-3.5 w-3.5 shrink-0 mt-0.5 ${overdue ? 'text-red-600' : 'text-blue-700'}`} />
                  <span className="tabular-nums break-words">{m.meeting_date} • {m.meeting_time} ({m.duration_minutes}m)</span>
                </p>
                {m.location && (
                  <p className="flex items-start gap-1.5 min-w-0">
                    <MapPin className="h-3.5 w-3.5 text-blue-700 shrink-0 mt-0.5" />
                    <span className="break-words">{m.location}</span>
                  </p>
                )}
                <p className="flex items-center gap-1.5">
                  <Clock className="h-3.5 w-3.5 text-blue-700 shrink-0" />
                  <span>{(m.reminders || []).length} Alarm(s) set</span>
                </p>
              </div>

              <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-2">
                <select
                  value={m.status}
                  onChange={(e) => statusMut.mutate({ id: m.id, status: e.target.value })}
                  className="text-xs font-semibold rounded-lg border border-slate-200 px-2.5 py-1.5 bg-slate-50 cursor-pointer"
                >
                  <option value="upcoming">Upcoming</option>
                  <option value="confirmed">Confirmed</option>
                  <option value="completed">Completed</option>
                  <option value="cancelled">Cancelled</option>
                  <option value="missed">Overdue / Missed</option>
                </select>
                <a
                  href={buildMeetingWhatsAppUrl(m)}
                  target="_blank"
                  rel="noreferrer"
                  className="px-2.5 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-xs font-semibold inline-flex items-center gap-1 shrink-0"
                  title="Share Meeting on WhatsApp"
                >
                  <MessageCircle className="h-3.5 w-3.5" /> WhatsApp
                </a>
              </div>
            </div>
            );
          })}
        </div>
      )}

      {viewMeeting && (
        <div className="fixed inset-0 z-[90] bg-slate-900/60 flex items-start sm:items-center justify-center ios-modal-overlay" onClick={() => setViewMeeting(null)}>
          <div className="w-full max-w-md bg-white rounded-2xl my-auto p-4 sm:p-6 ios-modal-card space-y-4" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <div>
                <h2 className="font-bold text-lg text-slate-900">{viewMeeting.contact_name}</h2>
                {viewMeeting.business_name && <p className="text-xs text-slate-500">{viewMeeting.business_name}</p>}
              </div>
              <button type="button" onClick={() => setViewMeeting(null)} className="p-1.5 rounded-lg bg-slate-100 cursor-pointer" aria-label="Close">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-2.5 text-xs text-slate-700">
              <div className="p-3 rounded-xl bg-slate-50 space-y-1">
                <p className="text-[11px] font-bold uppercase text-slate-500">Purpose &amp; Type</p>
                <p className="text-sm font-semibold text-slate-900">{viewMeeting.purpose}</p>
                {viewMeeting.meeting_type && <p className="text-slate-600">{viewMeeting.meeting_type}</p>}
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div className="p-3 rounded-xl bg-slate-50">
                  <p className="text-[11px] font-bold uppercase text-slate-500">Date &amp; Time</p>
                  <p className="font-semibold text-slate-900 mt-0.5">{viewMeeting.meeting_date} | {viewMeeting.meeting_time}</p>
                </div>
                <div className="p-3 rounded-xl bg-slate-50">
                  <p className="text-[11px] font-bold uppercase text-slate-500">Duration</p>
                  <p className="font-semibold text-slate-900 mt-0.5">{viewMeeting.duration_minutes || 30} mins</p>
                </div>
              </div>
              {viewMeeting.location && (
                <div className="p-3 rounded-xl bg-slate-50">
                  <p className="text-[11px] font-bold uppercase text-slate-500">Location / Link</p>
                  <p className="font-medium text-slate-900 mt-0.5 break-words">{viewMeeting.location}</p>
                </div>
              )}
              {(viewMeeting.contact_phone || viewMeeting.contact_email) && (
                <div className="p-3 rounded-xl bg-slate-50 space-y-0.5">
                  <p className="text-[11px] font-bold uppercase text-slate-500">Contact</p>
                  {viewMeeting.contact_phone && <p className="font-medium text-slate-900">{viewMeeting.contact_phone}</p>}
                  {viewMeeting.contact_email && <p className="font-medium text-slate-700 break-all">{viewMeeting.contact_email}</p>}
                </div>
              )}
              {viewMeeting.notes && (
                <div className="p-3 rounded-xl bg-slate-50">
                  <p className="text-[11px] font-bold uppercase text-slate-500">Notes</p>
                  <p className="text-slate-700 mt-0.5 whitespace-pre-wrap">{viewMeeting.notes}</p>
                </div>
              )}
            </div>
            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
              <a
                href={buildMeetingWhatsAppUrl(viewMeeting)}
                target="_blank"
                rel="noreferrer"
                className="px-3.5 py-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <MessageCircle className="h-3.5 w-3.5" /> WhatsApp
              </a>
              <button
                type="button"
                onClick={() => {
                  const target = viewMeeting;
                  setViewMeeting(null);
                  openEditModal(target);
                }}
                className="btn-primary px-4 py-2 text-xs inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Pencil className="h-3.5 w-3.5" /> Edit
              </button>
            </div>
          </div>
        </div>
      )}

      {confirmDeleteAlarm && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <div className="card w-full max-w-sm p-6 space-y-4 animate-fade-up">
            <div className="space-y-1.5">
              <h3 className="text-base font-bold text-slate-900">Confirm Delete Alarm</h3>
              <p className="text-sm text-slate-600">
                Are you sure you want to delete <strong className="text-slate-900">{confirmDeleteAlarm.title}</strong>?
              </p>
            </div>
            <div className="flex gap-2.5">
              <button
                type="button"
                onClick={() => setConfirmDeleteAlarm(null)}
                className="flex-1 py-2.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => deleteMut.mutate(confirmDeleteAlarm.id)}
                disabled={deleteMut.isPending}
                className="flex-1 py-2.5 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                {deleteMut.isPending ? 'Deleting...' : 'Delete'}
              </button>
            </div>
          </div>
        </div>
      )}

      {sharePrompt && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center ios-modal-overlay">
          <div className="card w-full max-w-sm p-5 space-y-4 animate-fade-up">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-base font-bold text-slate-900">Meeting Scheduled!</h3>
                <p className="text-xs text-slate-600 mt-0.5">
                  Send the formatted meeting details to{' '}
                  <strong>{sharePrompt.contact_phone || sharePrompt.contact_name}</strong> on WhatsApp?
                </p>
              </div>
              <button type="button" onClick={() => setSharePrompt(null)} className="p-1.5 rounded-lg bg-slate-100 cursor-pointer">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-700 space-y-1">
              <p className="font-bold text-slate-900">{sharePrompt.purpose}</p>
              <p>{sharePrompt.meeting_date} at {sharePrompt.meeting_time}</p>
              {sharePrompt.location && <p>{sharePrompt.location}</p>}
            </div>
            <div className="flex gap-2.5">
              <button
                type="button"
                onClick={() => setSharePrompt(null)}
                className="flex-1 py-2.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 cursor-pointer"
              >
                Done
              </button>
              <a
                href={buildMeetingWhatsAppUrl(sharePrompt)}
                target="_blank"
                rel="noreferrer"
                onClick={() => setSharePrompt(null)}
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
          <div className="w-full max-w-2xl bg-white rounded-2xl my-auto p-4 sm:p-6 ios-modal-card space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <h2 className="font-bold text-lg">{editingId ? 'Edit Meeting & Alarm' : 'Schedule Meeting & Alarms'}</h2>
              <button type="button" onClick={() => { setShowModal(false); setEditingId(null); }} className="p-1.5 rounded-lg bg-slate-100 cursor-pointer"><X className="h-4 w-4" /></button>
            </div>
            {formError && <p className="text-xs text-red-600 bg-red-50 p-2.5 rounded-xl font-semibold">{formError}</p>}

            <form onSubmit={handleSubmit} className="grid sm:grid-cols-2 gap-3.5">
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold mb-1">Pick Existing Contact (Optional)</label>
                <select
                  value={form.contact_id}
                  onChange={(e) => {
                    const c = (contactsData?.contacts || []).find((x) => x.id === e.target.value);
                    setForm((prev) => ({
                      ...prev,
                      contact_id: e.target.value,
                      contact_name: c ? c.full_name : prev.contact_name,
                      business_name: c ? (c.business_name || '') : prev.business_name,
                      contact_phone: c ? (c.phone || '') : prev.contact_phone,
                    }));
                  }}
                  className="input-field"
                >
                  <option value="">Enter manually</option>
                  {(contactsData?.contacts || []).map((c) => (
                    <option key={c.id} value={c.id}>{c.full_name} {c.business_name ? `(${c.business_name})` : ''}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold mb-1">Contact Name *</label>
                <input required value={form.contact_name} onChange={(e) => setForm({ ...form, contact_name: e.target.value })} className="input-field" />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Contact Phone (for WhatsApp)</label>
                <div className="flex gap-1.5">
                  <select
                    value={countryCode}
                    onChange={(e) => setCountryCode(e.target.value)}
                    className="input-field w-24 shrink-0 text-xs font-semibold"
                    aria-label="Country Code"
                  >
                    {COUNTRY_CODES.map((c) => (
                      <option key={c.code} value={c.code}>{c.label}</option>
                    ))}
                  </select>
                  <input value={form.contact_phone} onChange={(e) => setForm({ ...form, contact_phone: e.target.value })} className="input-field flex-1" placeholder="98765 43210" />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Business Name</label>
                <input value={form.business_name} onChange={(e) => setForm({ ...form, business_name: e.target.value })} className="input-field" />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Meeting Purpose *</label>
                <input required value={form.purpose} onChange={(e) => setForm({ ...form, purpose: e.target.value })} className="input-field" placeholder="Ecommerce Website Discussion" />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Meeting Type</label>
                <select value={form.meeting_type} onChange={(e) => setForm({ ...form, meeting_type: e.target.value })} className="input-field">
                  <option>Online Meeting</option>
                  <option>Offline Meeting</option>
                  <option>Business Discussion</option>
                  <option>Project Discussion</option>
                  <option>Follow-up Meeting</option>
                  <option>Sales Meeting</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Location / Meeting Link</label>
                <input value={form.location} onChange={(e) => setForm({ ...form, location: e.target.value })} className="input-field" placeholder="Coimbatore Business Centre or Zoom" />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Date *</label>
                <input type="date" min={getTodayDateStr()} required value={form.meeting_date} onChange={(e) => setForm({ ...form, meeting_date: e.target.value })} className="input-field" />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Time *</label>
                <input type="time" min={form.meeting_date === getTodayDateStr() ? getCurrentTimeStr() : undefined} required value={form.meeting_time} onChange={(e) => setForm({ ...form, meeting_time: e.target.value })} className="input-field" />
              </div>

              <div className="sm:col-span-2 space-y-2">
                <label className="block text-xs font-semibold">Custom Alarm Time (Hours / Minutes before meeting)</label>
                <div className="grid grid-cols-12 gap-2">
                  <input
                    type="number"
                    min={0}
                    max={168}
                    value={customHours}
                    onChange={(e) => setCustomHours(e.target.value)}
                    placeholder="Hours"
                    className="input-field col-span-4"
                  />
                  <input
                    type="number"
                    min={0}
                    max={59}
                    value={customMins}
                    onChange={(e) => setCustomMins(e.target.value)}
                    placeholder="Minutes"
                    className="input-field col-span-4"
                  />
                  <button
                    type="button"
                    onClick={addCustomReminder}
                    className="col-span-4 px-3 py-2 rounded-xl bg-blue-100 hover:bg-blue-200 text-blue-800 text-xs font-semibold cursor-pointer"
                  >
                    + Add Alarm
                  </button>
                </div>
                {form.reminder_minutes.length > 0 && (
                  <div className="flex flex-wrap gap-2 pt-1">
                    {form.reminder_minutes.map((m) => (
                      <button
                        key={`custom-${m}`}
                        type="button"
                        onClick={() => toggleReminder(m)}
                        className="px-3 py-1.5 rounded-xl text-xs font-semibold border bg-blue-700 text-white border-blue-700 cursor-pointer inline-flex items-center gap-1"
                        title="Click to remove"
                      >
                        <BellRing className="h-3 w-3" /> {formatMinutesAsHoursMinutes(m)} ×
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className="sm:col-span-2 flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setShowModal(false)} className="px-4 py-2.5 rounded-xl border border-slate-300 text-sm font-semibold cursor-pointer">Cancel</button>
                <button type="submit" disabled={createMut.isPending || updateMut.isPending} className="btn-primary px-6 py-2.5 text-sm cursor-pointer">
                  {editingId ? (updateMut.isPending ? 'Saving...' : 'Save Changes') : (createMut.isPending ? 'Scheduling...' : 'Schedule Meeting')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
