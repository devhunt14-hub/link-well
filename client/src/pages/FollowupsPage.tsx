import { FormEvent, useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarPlus, CheckCircle2, Clock, Plus, Trash2, X } from 'lucide-react';
import { api } from '../lib/api';
import { ConfirmDeleteModal } from '../components/ConfirmDeleteModal';
import { getCurrentTimeStr, getTodayDateStr } from '../lib/countryCodes';

function isMeetingOverdue(m: any): boolean {
  if (!m) return false;
  if (m.status === 'missed') return true;
  if (m.status === 'completed' || m.status === 'cancelled' || m.status === 'confirmed') return false;
  const raw = m.scheduled_at || (m.meeting_date ? `${m.meeting_date}T${m.meeting_time || '23:59'}:00` : '');
  if (!raw) return false;
  const ts = new Date(raw).getTime();
  return Number.isFinite(ts) && ts < Date.now();
}

export function FollowupsPage() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const initialTab = searchParams.get('tab');
  const [tab, setTab] = useState<'today' | 'upcoming' | 'overdue' | 'completed' | 'cancelled'>(
    initialTab === 'overdue' || initialTab === 'upcoming' || initialTab === 'completed' || initialTab === 'cancelled'
      ? initialTab
      : 'today'
  );

  useEffect(() => {
    const qTab = searchParams.get('tab');
    if (qTab === 'overdue' || qTab === 'upcoming' || qTab === 'completed' || qTab === 'cancelled' || qTab === 'today') {
      setTab(qTab);
    }
  }, [searchParams]);
  const [showModal, setShowModal] = useState(false);
  const [confirmDeleteFollowup, setConfirmDeleteFollowup] = useState<{ id: string; name: string } | null>(null);
  const [convertNotice, setConvertNotice] = useState('');
  const [form, setForm] = useState({
    contact_name: '',
    purpose: '',
    followup_date: new Date().toISOString().slice(0, 10),
    followup_time: '10:00',
    notes: '',
  });

  const { data } = useQuery({
    queryKey: ['followups'],
    queryFn: () => api<{ followups: any[] }>('/followups'),
  });

  const { data: meetingsData } = useQuery({
    queryKey: ['meetings'],
    queryFn: () => api<{ meetings: any[] }>('/meetings'),
  });

  const markMeetingStatusMut = useMutation({
    mutationFn: ({ id, status }: { id: string; status: string }) =>
      api(`/meetings/${id}`, { method: 'PUT', body: JSON.stringify({ status }) }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['meetings'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
  });

  const createMut = useMutation({
    mutationFn: (payload: any) => api('/followups', { method: 'POST', body: JSON.stringify(payload) }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['followups'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      setShowModal(false);
      setForm({ contact_name: '', purpose: '', followup_date: new Date().toISOString().slice(0, 10), followup_time: '10:00', notes: '' });
    },
  });

  const updateStatusMut = useMutation({
    mutationFn: ({ id, status }: { id: string; status: string }) =>
      api(`/followups/${id}`, { method: 'PUT', body: JSON.stringify({ status }) }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['followups'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
  });

  const convertToMeetingMut = useMutation({
    mutationFn: async (f: any) => {
      const fDate = f.followup_date || getTodayDateStr();
      const fTime = (f.followup_time || '10:00').slice(0, 5);
      const cleanTime = fTime.length === 5 ? `${fTime}:00` : fTime;
      const scheduled_at = new Date(`${fDate}T${cleanTime}`).toISOString();
      await api('/meetings', {
        method: 'POST',
        body: JSON.stringify({
          contact_id: f.contact_id || null,
          contact_name: f.contact_name || 'Contact',
          purpose: f.purpose || 'Follow-up Meeting',
          meeting_type: 'Follow-up Meeting',
          meeting_date: fDate,
          meeting_time: fTime,
          scheduled_at,
          notes: f.notes || '',
          duration_minutes: 30,
          reminder_minutes: [0],
        }),
      });
      await api(`/followups/${f.id}`, { method: 'PUT', body: JSON.stringify({ status: 'completed' }) });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['meetings'] });
      queryClient.invalidateQueries({ queryKey: ['followups'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      setConvertNotice('Follow-up converted to meeting successfully!');
      window.setTimeout(() => setConvertNotice(''), 3500);
    },
  });

  const deleteMut = useMutation({
    mutationFn: (id: string) => api(`/followups/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      setConfirmDeleteFollowup(null);
      queryClient.invalidateQueries({ queryKey: ['followups'] });
    },
  });

  const today = new Date().toISOString().slice(0, 10);
  const all = data?.followups || [];
  const overdueMeetings = (meetingsData?.meetings || []).filter(isMeetingOverdue);
  const filtered = all.filter((f) => {
    if (tab === 'today') return f.status === 'pending' && f.followup_date === today;
    if (tab === 'upcoming') return f.status === 'pending' && f.followup_date > today;
    if (tab === 'overdue') return f.status === 'pending' && f.followup_date < today;
    return f.status === tab;
  });

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    createMut.mutate(form);
  };

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Follow-up Management</h1>
          <p className="text-sm text-slate-500">Never miss a follow-up with automatic reminders</p>
        </div>
        <button type="button" onClick={() => setShowModal(true)} className="btn-primary px-4 py-2.5 text-xs inline-flex items-center gap-1.5 cursor-pointer">
          <Plus className="h-4 w-4" /> Add Follow-up
        </button>
      </div>

      <div className="flex flex-wrap gap-2">
        {(['today', 'upcoming', 'overdue', 'completed', 'cancelled'] as const).map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => setTab(t)}
            className={`px-4 py-2 rounded-xl text-xs font-semibold capitalize cursor-pointer ${
              tab === t ? 'bg-blue-700 text-white' : 'bg-white border border-slate-200 text-slate-700'
            }`}
          >
            {t}
          </button>
        ))}
      </div>

      {convertNotice && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold animate-fade-up">
          {convertNotice}
        </div>
      )}

      {filtered.length === 0 && (tab !== 'overdue' || overdueMeetings.length === 0) ? (
        <div className="card p-10 text-center text-sm text-slate-500">No {tab} follow-ups{tab === 'overdue' ? ' or overdue meetings' : ''}.</div>
      ) : (
        <div className="space-y-3">
          {tab === 'overdue' && overdueMeetings.map((m) => (
            <div key={`m-${m.id}`} className="card p-4 border-red-300 bg-red-50/20 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <p className="font-bold text-sm text-slate-900">{m.contact_name}</p>
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-red-600 text-white">
                    Meeting Overdue
                  </span>
                </div>
                <p className="text-xs text-slate-600">{m.purpose}</p>
                <p className="text-xs text-red-700 font-medium mt-1 flex items-center gap-1">
                  <Clock className="h-3.5 w-3.5" /> {m.meeting_date} at {m.meeting_time}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => navigate('/meetings')}
                  className="px-3 py-1.5 rounded-xl bg-blue-50 hover:bg-blue-100 text-blue-700 text-xs font-semibold cursor-pointer"
                >
                  Open Meetings
                </button>
                <button
                  type="button"
                  onClick={() => markMeetingStatusMut.mutate({ id: m.id, status: 'completed' })}
                  className="px-3 py-1.5 rounded-xl bg-emerald-50 text-emerald-700 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" /> Complete
                </button>
              </div>
            </div>
          ))}
          {filtered.map((f) => (
            <div key={f.id} className="card p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <p className="font-bold text-sm text-slate-900">{f.contact_name}</p>
                <p className="text-xs text-slate-600">{f.purpose}</p>
                <p className="text-xs text-blue-700 font-medium mt-1">{f.followup_date} at {f.followup_time}</p>
              </div>
              <div className="flex items-center gap-2">
                {f.status === 'pending' && (
                  <>
                    <button
                      type="button"
                      disabled={convertToMeetingMut.isPending}
                      onClick={() => convertToMeetingMut.mutate(f)}
                      title="Convert to Meeting"
                      className="px-3 py-1.5 rounded-xl bg-blue-50 hover:bg-blue-100 text-blue-700 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                    >
                      <CalendarPlus className="h-3.5 w-3.5" /> To Meeting
                    </button>
                    <button
                      type="button"
                      onClick={() => updateStatusMut.mutate({ id: f.id, status: 'completed' })}
                      className="px-3 py-1.5 rounded-xl bg-emerald-50 text-emerald-700 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" /> Complete
                    </button>
                    <button
                      type="button"
                      onClick={() => updateStatusMut.mutate({ id: f.id, status: 'cancelled' })}
                      className="px-3 py-1.5 rounded-xl border border-slate-200 text-slate-600 text-xs font-semibold cursor-pointer"
                    >
                      Cancel
                    </button>
                  </>
                )}
                <button type="button" onClick={() => setConfirmDeleteFollowup({ id: f.id, name: f.contact_name })} className="p-1.5 text-slate-400 hover:text-red-600 cursor-pointer">
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {showModal && (
        <div className="fixed inset-0 z-[90] bg-slate-900/60 flex items-start sm:items-center justify-center ios-modal-overlay">
          <div className="w-full max-w-md bg-white rounded-2xl my-auto p-4 sm:p-6 ios-modal-card space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <h2 className="font-bold text-lg">Add Follow-up</h2>
              <button type="button" onClick={() => setShowModal(false)} className="p-1.5 rounded-lg bg-slate-100"><X className="h-4 w-4" /></button>
            </div>
            <form onSubmit={handleSubmit} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold mb-1">Contact Name *</label>
                <input required value={form.contact_name} onChange={(e) => setForm({ ...form, contact_name: e.target.value })} className="input-field" />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Purpose *</label>
                <input required value={form.purpose} onChange={(e) => setForm({ ...form, purpose: e.target.value })} className="input-field" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold mb-1">Date *</label>
                  <input type="date" min={getTodayDateStr()} required value={form.followup_date} onChange={(e) => setForm({ ...form, followup_date: e.target.value })} className="input-field" />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Time</label>
                  <input type="time" min={form.followup_date === getTodayDateStr() ? getCurrentTimeStr() : undefined} value={form.followup_time} onChange={(e) => setForm({ ...form, followup_time: e.target.value })} className="input-field" />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Notes</label>
                <textarea rows={2} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} className="input-field" />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setShowModal(false)} className="px-4 py-2 rounded-xl border border-slate-300 text-sm font-semibold">Cancel</button>
                <button type="submit" className="btn-primary px-5 py-2 text-sm cursor-pointer">Save Follow-up</button>
              </div>
            </form>
          </div>
        </div>
      )}
      <ConfirmDeleteModal
        open={Boolean(confirmDeleteFollowup)}
        title="Delete Follow-up"
        itemName={confirmDeleteFollowup?.name}
        loading={deleteMut.isPending}
        onCancel={() => setConfirmDeleteFollowup(null)}
        onConfirm={() => confirmDeleteFollowup && deleteMut.mutate(confirmDeleteFollowup.id)}
      />
    </div>
  );
}
