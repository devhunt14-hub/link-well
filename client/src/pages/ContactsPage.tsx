import { FormEvent, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { runHighAccuracyOcr } from '../lib/ocrParser';
import {
  ArrowLeft,
  Camera,
  Eye,
  Mail,
  MessageCircle,
  Pencil,
  Phone,
  Plus,
  Search,
  Trash2,
  TrendingUp,
  X,
  AlertTriangle,
} from 'lucide-react';
import { api, ApiError } from '../lib/api';
import { useAuthStore } from '../store/authStore';
import { buildContactWhatsAppUrl } from '../lib/share';
import { ConfirmDeleteModal } from '../components/ConfirmDeleteModal';
import { COUNTRY_CODES, getCurrentTimeStr, getTodayDateStr } from '../lib/countryCodes';
import { CameraOcrModal } from '../components/CameraOcrModal';

function parseBusinessCardText(text: string) {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const emailMatch = text.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i);
  const phoneMatch = text.match(/(?:\+?\d{1,3}[\s-]?)?\(?\d{3,5}\)?[\s.-]?\d{3,5}[\s.-]?\d{3,5}/);
  const webMatch = text.match(/(?:https?:\/\/|www\.)[^\s]+/i);

  return {
    full_name: lines[0] || '',
    designation: lines[1] || '',
    business_name: lines[2] || '',
    email: emailMatch?.[0] || '',
    phone: phoneMatch?.[0] || '',
    business_website: webMatch?.[0] || '',
  };
}

export function ContactsPage() {
  const user = useAuthStore((s) => s.user);
  const [searchParams] = useSearchParams();
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [showModal, setShowModal] = useState(searchParams.get('add') === '1');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [viewContact, setViewContact] = useState<any | null>(null);
  const [confirmDeleteContact, setConfirmDeleteContact] = useState<{ id: string; name: string } | null>(null);
  const [duplicates, setDuplicates] = useState<any[]>([]);
  const [ocrLoading, setOcrLoading] = useState(false);
  const [ocrCameraOpen, setOcrCameraOpen] = useState(searchParams.get('ocr') === '1');
  const [countryCode, setCountryCode] = useState('+91');
  const [ocrPreviewUrl, setOcrPreviewUrl] = useState<string | null>(null);
  const [actionMsg, setActionMsg] = useState('');
  const [error, setError] = useState('');
  const [autoAlarmPrompt, setAutoAlarmPrompt] = useState<any | null>(null);
  const [alarmDate, setAlarmDate] = useState(getTodayDateStr());
  const [alarmTime, setAlarmTime] = useState('');
  const [alarmErr, setAlarmErr] = useState('');
  const [alarmSaving, setAlarmSaving] = useState(false);
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [form, setForm] = useState({
    full_name: '',
    phone: '',
    email: '',
    designation: '',
    business_name: '',
    business_category: '',
    business_website: '',
    services_required: '',
    business_requirements: '',
    where_we_met: '',
    event_id: '',
    meeting_location: '',
    meeting_date: '',
    meeting_notes: '',
    followup_date: '',
    followup_time: '',
    category: 'General',
    source: 'manual' as 'manual' | 'ocr',
  });

  const { data: contactsData, isLoading } = useQuery({
    queryKey: ['contacts', search, categoryFilter],
    queryFn: () => api<{ contacts: any[] }>(`/contacts?search=${encodeURIComponent(search)}&category=${encodeURIComponent(categoryFilter)}`),
  });

  const { data: eventsData } = useQuery({
    queryKey: ['events'],
    queryFn: () => api<{ events: any[] }>('/events'),
  });

  const createMutation = useMutation({
    mutationFn: (payload: any) => api<{ contact?: any }>('/contacts', { method: 'POST', body: JSON.stringify(payload) }),
    onSuccess: (res: any, payload: any) => {
      queryClient.invalidateQueries({ queryKey: ['contacts'] });
      queryClient.invalidateQueries({ queryKey: ['leads'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      const created = res?.contact || { full_name: payload.full_name, phone: payload.phone, business_name: payload.business_name };
      setShowModal(false);
      setDuplicates([]);
      setForm({
        full_name: '', phone: '', email: '', designation: '', business_name: '', business_category: '',
        business_website: '', services_required: '', business_requirements: '', where_we_met: '',
        event_id: '', meeting_location: '', meeting_date: '', meeting_notes: '', followup_date: '',
        followup_time: '', category: 'General', source: 'manual',
      });
      // Prompt user to set an alarm automatically for the new contact
      setAlarmDate(payload.followup_date || getTodayDateStr());
      setAlarmTime(payload.followup_time || '');
      setAlarmErr('');
      setAutoAlarmPrompt({ ...created, meeting_id: res?.meetingId || null });
    },
    onError: (err: any) => {
      if (err instanceof ApiError && err.code === 'DUPLICATE_CONTACT') {
        setDuplicates(err.data?.duplicates || []);
      } else {
        setError(err.message || 'Failed to save contact');
      }
    },
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: any }) =>
      api(`/contacts/${id}`, { method: 'PUT', body: JSON.stringify(payload) }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['contacts'] });
      queryClient.invalidateQueries({ queryKey: ['leads'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      setShowModal(false);
      setEditingId(null);
      setActionMsg('Contact updated!');
      window.setTimeout(() => setActionMsg(''), 3000);
    },
    onError: (err: any) => {
      setError(err.message || 'Failed to update contact');
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => api(`/contacts/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      setConfirmDeleteContact(null);
      queryClient.invalidateQueries({ queryKey: ['contacts'] });
      queryClient.invalidateQueries({ queryKey: ['leads'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
  });

  const handleOcrUpload = async (file: File) => {
    setOcrLoading(true);
    setError('');
    const previewUrl = URL.createObjectURL(file);
    setOcrPreviewUrl(previewUrl);
    setShowModal(true);
    try {
      const extracted = await runHighAccuracyOcr(file);
      setForm((prev) => ({
        ...prev,
        ...extracted,
        source: 'ocr',
      }));
    } catch {
      setError('Could not read visiting card image. Please enter details manually.');
    } finally {
      setOcrLoading(false);
    }
  };

  const openAddModal = () => {
    setEditingId(null);
    setError('');
    setDuplicates([]);
    setOcrPreviewUrl(null);
    setForm({
      full_name: '', phone: '', email: '', designation: '', business_name: '', business_category: '',
      business_website: '', services_required: '', business_requirements: '', where_we_met: '',
      event_id: '', meeting_location: '', meeting_date: '', meeting_notes: '', followup_date: '',
      followup_time: '', category: 'General', source: 'manual',
    });
    setShowModal(true);
  };

  const openEditModal = (c: any) => {
    setEditingId(c.id);
    setError('');
    setDuplicates([]);
    setOcrPreviewUrl(null);
    setForm({
      full_name: c.full_name || '',
      phone: c.phone || '',
      email: c.email || '',
      designation: c.designation || '',
      business_name: c.business_name || '',
      business_category: c.business_category || '',
      business_website: c.business_website || '',
      services_required: c.services_required || '',
      business_requirements: c.business_requirements || '',
      where_we_met: c.where_we_met || '',
      event_id: c.event_id || '',
      meeting_location: c.meeting_location || '',
      meeting_date: c.meeting_date || '',
      meeting_notes: c.meeting_notes || '',
      followup_date: c.followup_date || '',
      followup_time: c.followup_time || '',
      category: c.category || 'General',
      source: c.source === 'ocr' ? 'ocr' : 'manual',
    });
    setShowModal(true);
  };

  const convertToLead = async (c: any) => {
    await api('/leads', {
      method: 'POST',
      body: JSON.stringify({
        contact_id: c.id,
        lead_name: c.full_name,
        business_name: c.business_name,
        phone: c.phone,
        email: c.email,
        required_service: c.services_required || 'Business Consultation',
        business_requirements: c.business_requirements || c.meeting_notes,
        event_id: c.event_id,
        event_name: c.event_name,
      }),
    });
    queryClient.invalidateQueries({ queryKey: ['leads'] });
    queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    setActionMsg(`${c.full_name} converted to Lead!`);
    window.setTimeout(() => setActionMsg(''), 3500);
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    setError('');
    const phoneVal = form.phone.trim()
      ? (form.phone.trim().startsWith('+') ? form.phone.trim() : `${countryCode} ${form.phone.trim()}`)
      : '';
    const payload = { ...form, phone: phoneVal };
    if (editingId) {
      updateMutation.mutate({ id: editingId, payload });
    } else {
      createMutation.mutate(payload);
    }
  };

  const contacts = contactsData?.contacts || [];
  const events = eventsData?.events || [];

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => navigate(-1)}
            className="p-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 cursor-pointer"
            aria-label="Go back"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>
          <div>
            <h1 className="text-2xl font-bold text-slate-900">Smart Contacts</h1>
            <p className="text-sm text-slate-500">Manage contacts, scan visiting cards, and convert into leads</p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setOcrCameraOpen(true)}
            className="px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Camera className="h-4 w-4 text-blue-700" />
            {ocrLoading ? 'Scanning Card...' : 'OCR Card'}
          </button>

          <button type="button" onClick={openAddModal} className="btn-primary px-4 py-2.5 text-xs inline-flex items-center gap-1.5 cursor-pointer">
            <Plus className="h-4 w-4" /> Add Contact
          </button>
        </div>
      </div>

      {/* Search & Filter */}
      <div className="card p-3.5 flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by name, phone, email, business, or where we met..."
            className="input-field pl-10"
          />
        </div>
        <select value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)} className="input-field sm:w-48">
          <option value="all">All Categories</option>
          <option value="General">General</option>
          <option value="Client">Client</option>
          <option value="Partner">Partner</option>
          <option value="Vendor">Vendor</option>
          <option value="Investor">Investor</option>
        </select>
      </div>

      {/* Contact List */}
      {isLoading ? (
        <div className="card p-8 text-center text-sm text-slate-500">Loading contacts...</div>
      ) : contacts.length === 0 ? (
        <div className="card p-10 text-center space-y-3">
          <p className="text-slate-600 font-medium">No contacts found</p>
          <button type="button" onClick={() => setShowModal(true)} className="btn-primary px-5 py-2.5 text-sm inline-flex items-center gap-1.5 cursor-pointer">
            <Plus className="h-4 w-4" /> Add Your First Contact
          </button>
        </div>
      ) : (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {contacts.map((c) => (
            <div key={c.id} className="card p-5 flex flex-col justify-between gap-4">
              <div className="space-y-1.5">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="font-bold text-base text-slate-900">{c.full_name}</h3>
                    {c.designation && <p className="text-xs font-medium text-blue-700">{c.designation}</p>}
                    {c.business_name && <p className="text-xs text-slate-600">{c.business_name}</p>}
                  </div>
                  <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 text-[11px] font-semibold">
                    {c.category}
                  </span>
                </div>
                {c.phone && <p className="text-xs text-slate-600">📞 {c.phone}</p>}
                {c.email && <p className="text-xs text-slate-600">✉️ {c.email}</p>}
                {c.event_name && <p className="text-xs text-blue-700 font-medium">📍 Event: {c.event_name}</p>}
                {c.meeting_notes && <p className="text-xs text-slate-500 line-clamp-2 pt-1">{c.meeting_notes}</p>}
              </div>

              <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-100">
                {c.phone && (
                  <>
                    <a href={`tel:${c.phone}`} className="p-2 rounded-lg bg-slate-100 hover:bg-blue-50 text-slate-700" title="Call">
                      <Phone className="h-3.5 w-3.5" />
                    </a>
                    <a
                      href={buildContactWhatsAppUrl(c, user?.full_name)}
                      target="_blank"
                      rel="noreferrer"
                      className="p-2 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700"
                      title="WhatsApp"
                    >
                      <MessageCircle className="h-3.5 w-3.5" />
                    </a>
                  </>
                )}
                {c.email && (
                  <a href={`mailto:${c.email}`} className="p-2 rounded-lg bg-slate-100 hover:bg-blue-50 text-slate-700" title="Email">
                    <Mail className="h-3.5 w-3.5" />
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => convertToLead(c)}
                  className="ml-auto px-2.5 py-1.5 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-800 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                >
                  <TrendingUp className="h-3.5 w-3.5" /> To Lead
                </button>
                <button
                  type="button"
                  onClick={() => setViewContact(c)}
                  className="p-1.5 rounded-lg bg-slate-100 hover:bg-blue-50 text-slate-600 hover:text-blue-700 cursor-pointer"
                  title="View Full Contact"
                  aria-label="View Full Contact"
                >
                  <Eye className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => openEditModal(c)}
                  className="p-1.5 rounded-lg bg-slate-100 hover:bg-blue-50 text-slate-600 hover:text-blue-700 cursor-pointer"
                  title="Edit Contact"
                  aria-label="Edit Contact"
                >
                  <Pencil className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDeleteContact({ id: c.id, name: c.full_name })}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 cursor-pointer"
                  title="Delete"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {actionMsg && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm font-semibold">
          {actionMsg}
        </div>
      )}

      {/* Add Contact Modal */}
      {showModal && (
        <div className="fixed inset-0 z-[90] bg-slate-900/60 flex items-start sm:items-center justify-center ios-modal-overlay">
          <div className="w-full max-w-2xl bg-white rounded-2xl my-auto p-4 sm:p-6 ios-modal-card space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <h2 className="font-bold text-lg">{editingId ? 'Edit Contact' : 'Add New Contact'}</h2>
              <button type="button" onClick={() => { setShowModal(false); setEditingId(null); }} className="p-1.5 rounded-lg bg-slate-100">
                <X className="h-4 w-4" />
              </button>
            </div>

            {ocrPreviewUrl && (
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-2.5 flex items-center gap-3">
                <img src={ocrPreviewUrl} alt="Card preview" className="h-20 w-32 object-cover rounded-lg border border-slate-200 shrink-0" />
                <div className="min-w-0">
                  <p className="text-xs font-bold text-slate-800">
                    {ocrLoading ? 'Reading visiting card...' : 'Visiting Card Photo Preview'}
                  </p>
                  <p className="text-[11px] text-slate-500">Verify extracted fields below before saving.</p>
                </div>
              </div>
            )}

            {error && <div className="p-3 rounded-xl bg-red-50 text-red-700 text-sm">{error}</div>}

            {duplicates.length > 0 && (
              <div className="p-4 rounded-xl bg-amber-50 border border-amber-300 space-y-2">
                <div className="flex items-center gap-2 text-amber-800 font-bold text-sm">
                  <AlertTriangle className="h-4 w-4" /> Potential Duplicate Contact Detected
                </div>
                {duplicates.map((d) => (
                  <p key={d.id} className="text-xs text-amber-900">
                    Existing: <strong>{d.full_name}</strong> ({d.phone || d.email})
                  </p>
                ))}
                <button
                  type="button"
                  onClick={() => createMutation.mutate({ ...form, forceDuplicate: true })}
                  className="px-3 py-1.5 rounded-lg bg-amber-600 text-white text-xs font-semibold cursor-pointer"
                >
                  Save Anyway
                </button>
              </div>
            )}

            <form onSubmit={handleSubmit} className="grid sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-xs font-semibold mb-1">Name</label>
                <input value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} className="input-field" placeholder="Full Name (Optional)" />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Phone Number</label>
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
                  <input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} className="input-field flex-1" placeholder="98765 43210" />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Business Name</label>
                <input value={form.business_name} onChange={(e) => setForm({ ...form, business_name: e.target.value })} className="input-field" placeholder="Company / Business" />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Requirement</label>
                <input value={form.business_requirements} onChange={(e) => setForm({ ...form, business_requirements: e.target.value })} className="input-field" placeholder="Website, Branding, CRM..." />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Where We Meet</label>
                <input value={form.where_we_met} onChange={(e) => setForm({ ...form, where_we_met: e.target.value })} className="input-field" placeholder="BNI Meet / Tech Expo" />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-xs font-semibold mb-1">Follow-up Date</label>
                  <input type="date" min={getTodayDateStr()} value={form.followup_date} onChange={(e) => setForm({ ...form, followup_date: e.target.value })} className="input-field" />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Follow-up Time</label>
                  <input type="time" min={form.followup_date === getTodayDateStr() ? getCurrentTimeStr() : undefined} value={form.followup_time} onChange={(e) => setForm({ ...form, followup_time: e.target.value })} className="input-field" />
                </div>
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold mb-1">Notes</label>
                <textarea rows={3} value={form.meeting_notes} onChange={(e) => setForm({ ...form, meeting_notes: e.target.value })} className="input-field" placeholder="Add meeting notes..." />
              </div>
              <div className="sm:col-span-2 flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => { setShowModal(false); setEditingId(null); }} className="px-4 py-2.5 rounded-xl border border-slate-300 text-sm font-semibold">Cancel</button>
                <button type="submit" disabled={createMutation.isPending || updateMutation.isPending} className="btn-primary px-6 py-2.5 text-sm cursor-pointer">
                  {createMutation.isPending || updateMutation.isPending ? 'Saving...' : editingId ? 'Update Contact' : 'Save Contact'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Full Contact View Modal */}
      {viewContact && (
        <div className="fixed inset-0 z-[90] bg-slate-900/60 flex items-start sm:items-center justify-center ios-modal-overlay">
          <div className="w-full max-w-lg bg-white rounded-2xl my-auto p-4 sm:p-6 ios-modal-card space-y-4">
            <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-100">
              <div className="min-w-0">
                <span className="inline-block px-2.5 py-0.5 rounded-full bg-blue-50 text-blue-700 text-[11px] font-bold mb-1">
                  {viewContact.category || 'General'}
                </span>
                <h2 className="font-bold text-xl text-slate-900 break-words">{viewContact.full_name || 'Unnamed Contact'}</h2>
                {viewContact.designation && <p className="text-xs font-semibold text-blue-700 mt-0.5">{viewContact.designation}</p>}
                {viewContact.business_name && <p className="text-sm text-slate-600">{viewContact.business_name}</p>}
              </div>
              <button type="button" onClick={() => setViewContact(null)} className="p-1.5 rounded-lg bg-slate-100 shrink-0 cursor-pointer">
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid sm:grid-cols-2 gap-3 text-xs">
              {viewContact.phone && (
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                  <p className="text-slate-500 font-semibold">Phone</p>
                  <p className="text-slate-900 font-bold mt-0.5 break-all">{viewContact.phone}</p>
                </div>
              )}
              {viewContact.email && (
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                  <p className="text-slate-500 font-semibold">Email</p>
                  <p className="text-slate-900 font-bold mt-0.5 break-all">{viewContact.email}</p>
                </div>
              )}
              {viewContact.business_website && (
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                  <p className="text-slate-500 font-semibold">Website</p>
                  <p className="text-slate-900 font-medium mt-0.5 break-all">{viewContact.business_website}</p>
                </div>
              )}
              {(viewContact.where_we_met || viewContact.event_name) && (
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                  <p className="text-slate-500 font-semibold">Where We Met</p>
                  <p className="text-slate-900 font-medium mt-0.5">{viewContact.event_name || viewContact.where_we_met}</p>
                </div>
              )}
              {(viewContact.services_required || viewContact.business_requirements) && (
                <div className="sm:col-span-2 p-3 rounded-xl bg-blue-50/60 border border-blue-100">
                  <p className="text-blue-700 font-semibold">Business Requirements</p>
                  <p className="text-slate-800 mt-0.5">{viewContact.business_requirements || viewContact.services_required}</p>
                </div>
              )}
              {viewContact.meeting_notes && (
                <div className="sm:col-span-2 p-3 rounded-xl bg-slate-50 border border-slate-200">
                  <p className="text-slate-500 font-semibold">Notes</p>
                  <p className="text-slate-700 mt-0.5 whitespace-pre-wrap">{viewContact.meeting_notes}</p>
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
              <div className="flex flex-wrap gap-2">
                {viewContact.phone && (
                  <>
                    <a href={`tel:${viewContact.phone}`} className="px-3 py-2 rounded-xl bg-slate-100 hover:bg-blue-50 text-slate-800 text-xs font-semibold inline-flex items-center gap-1.5">
                      <Phone className="h-3.5 w-3.5" /> Call
                    </a>
                    <a href={buildContactWhatsAppUrl(viewContact, user?.full_name)} target="_blank" rel="noreferrer" className="px-3 py-2 rounded-xl bg-emerald-50 text-emerald-700 text-xs font-semibold inline-flex items-center gap-1.5">
                      <MessageCircle className="h-3.5 w-3.5" /> WhatsApp
                    </a>
                  </>
                )}
                {viewContact.email && (
                  <a href={`mailto:${viewContact.email}`} className="px-3 py-2 rounded-xl bg-slate-100 hover:bg-blue-50 text-slate-800 text-xs font-semibold inline-flex items-center gap-1.5">
                    <Mail className="h-3.5 w-3.5" /> Email
                  </a>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const target = viewContact;
                    setViewContact(null);
                    void convertToLead(target);
                  }}
                  className="px-3.5 py-2 rounded-xl bg-blue-50 hover:bg-blue-100 text-blue-800 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <TrendingUp className="h-3.5 w-3.5" /> Add to Leads
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const target = viewContact;
                    setViewContact(null);
                    openEditModal(target);
                  }}
                  className="btn-primary px-4 py-2 text-xs inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Pencil className="h-3.5 w-3.5" /> Edit Contact
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
      <CameraOcrModal
        open={ocrCameraOpen}
        onClose={() => setOcrCameraOpen(false)}
        onCaptureFile={(file) => void handleOcrUpload(file)}
        onAutoExtract={(extracted, file) => {
          setOcrPreviewUrl(URL.createObjectURL(file));
          setForm((prev) => ({
            ...prev,
            full_name: prev.full_name || extracted.full_name || '',
            designation: prev.designation || extracted.designation || '',
            business_name: prev.business_name || extracted.business_name || '',
            phone: prev.phone || extracted.phone || '',
            email: prev.email || extracted.email || '',
            business_website: prev.business_website || extracted.business_website || '',
            source: 'ocr',
          }));
          setShowModal(true);
        }}
      />
      {autoAlarmPrompt && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center ios-modal-overlay">
          <div className="card w-full max-w-sm p-5 space-y-4 ios-modal-card animate-fade-up">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-base font-bold text-slate-900">Set Follow-up Alarm</h3>
                <p className="text-xs text-slate-600 mt-0.5">
                  When should the alarm ring for <strong>{autoAlarmPrompt.full_name || 'this contact'}</strong>?
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAutoAlarmPrompt(null)}
                className="p-1.5 rounded-lg bg-slate-100 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            {alarmErr && <p className="text-xs text-red-600 bg-red-50 p-2.5 rounded-xl font-semibold">{alarmErr}</p>}
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setAlarmErr('');
                const todayStr = getTodayDateStr();
                const nowStr = getCurrentTimeStr();
                if (!alarmDate || alarmDate < todayStr || (alarmDate === todayStr && (!alarmTime || alarmTime <= nowStr))) {
                  setAlarmErr('Please choose a future date and time.');
                  return;
                }
                setAlarmSaving(true);
                try {
                  const cleanTime = alarmTime.length === 5 ? `${alarmTime}:00` : alarmTime;
                  const scheduled_at = new Date(`${alarmDate}T${cleanTime}`).toISOString();
                  if (autoAlarmPrompt.meeting_id) {
                    await api(`/meetings/${autoAlarmPrompt.meeting_id}`, {
                      method: 'PUT',
                      body: JSON.stringify({
                        meeting_date: alarmDate,
                        meeting_time: alarmTime,
                        scheduled_at,
                        reminder_minutes: [0],
                        status: 'upcoming',
                      }),
                    });
                  } else {
                    await api('/meetings', {
                      method: 'POST',
                      body: JSON.stringify({
                        contact_id: autoAlarmPrompt.id || '',
                        contact_name: autoAlarmPrompt.full_name || 'Contact',
                        business_name: autoAlarmPrompt.business_name || '',
                        contact_phone: autoAlarmPrompt.phone || '',
                        purpose: `Follow up with ${autoAlarmPrompt.full_name || 'contact'}`,
                        meeting_type: 'Follow-up Meeting',
                        meeting_date: alarmDate,
                        meeting_time: alarmTime,
                        scheduled_at,
                        duration_minutes: 30,
                        reminder_minutes: [0],
                      }),
                    });
                  }
                  queryClient.invalidateQueries({ queryKey: ['meetings'] });
                  queryClient.invalidateQueries({ queryKey: ['dashboard'] });
                  setAutoAlarmPrompt(null);
                  setActionMsg(`Alarm set for ${alarmDate} at ${alarmTime}!`);
                  window.setTimeout(() => setActionMsg(''), 3500);
                } catch (err: any) {
                  setAlarmErr(err?.message || 'Could not set alarm');
                } finally {
                  setAlarmSaving(false);
                }
              }}
              className="space-y-3"
            >
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">Alarm Date *</label>
                  <input
                    type="date"
                    required
                    min={getTodayDateStr()}
                    value={alarmDate}
                    onChange={(e) => setAlarmDate(e.target.value)}
                    className="input-field"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">Alarm Time *</label>
                  <input
                    type="time"
                    required
                    min={alarmDate === getTodayDateStr() ? getCurrentTimeStr() : undefined}
                    value={alarmTime}
                    onChange={(e) => setAlarmTime(e.target.value)}
                    className="input-field"
                  />
                </div>
              </div>
              <div className="flex gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setAutoAlarmPrompt(null)}
                  className="flex-1 py-2.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 cursor-pointer"
                >
                  Skip
                </button>
                <button
                  type="submit"
                  disabled={alarmSaving}
                  className="btn-primary flex-1 py-2.5 text-xs cursor-pointer disabled:opacity-50"
                >
                  {alarmSaving ? 'Setting...' : 'Set Alarm'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      <ConfirmDeleteModal
        open={Boolean(confirmDeleteContact)}
        title="Delete Contact"
        itemName={confirmDeleteContact?.name}
        loading={deleteMutation.isPending}
        onCancel={() => setConfirmDeleteContact(null)}
        onConfirm={() => confirmDeleteContact && deleteMutation.mutate(confirmDeleteContact.id)}
      />
    </div>
  );
}
