import { FormEvent, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { FileText, Plus, Search, Trash2, X } from 'lucide-react';
import { api } from '../lib/api';

const STAGES = [
  { key: 'new_lead', label: 'New Lead' },
  { key: 'contacted', label: 'Contacted' },
  { key: 'requirement_collected', label: 'Requirement Collected' },
  { key: 'proposal_sent', label: 'Proposal Sent' },
  { key: 'negotiation', label: 'Negotiation' },
  { key: 'won', label: 'Won' },
  { key: 'lost', label: 'Lost' },
];

export function LeadsPage() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [view, setView] = useState<'kanban' | 'list'>('kanban');
  const [showAllLeads, setShowAllLeads] = useState(false);
  const [search, setSearch] = useState('');
  const [showModal, setShowModal] = useState(false);
  const [confirmDeleteLead, setConfirmDeleteLead] = useState<{ id: string; lead_name: string } | null>(null);
  const [form, setForm] = useState({
    contact_id: '',
    lead_name: '',
    business_name: '',
    phone: '',
    email: '',
    required_service: '',
    business_requirements: '',
    estimated_value: 0,
    lead_source: 'Networking',
    followup_date: '',
  });

  const { data } = useQuery({
    queryKey: ['leads', search],
    queryFn: () => api<{ leads: any[] }>(`/leads?search=${encodeURIComponent(search)}`),
  });

  const { data: contactsData } = useQuery({
    queryKey: ['contacts'],
    queryFn: () => api<{ contacts: any[] }>('/contacts'),
    enabled: showModal,
  });

  const createMut = useMutation({
    mutationFn: (payload: any) => api('/leads', { method: 'POST', body: JSON.stringify(payload) }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['leads'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      setShowModal(false);
      setForm({ contact_id: '', lead_name: '', business_name: '', phone: '', email: '', required_service: '', business_requirements: '', estimated_value: 0, lead_source: 'Networking', followup_date: '' });
    },
  });

  // Optimistic UI update for lead pipeline stage changes
  const stageMut = useMutation({
    mutationFn: ({ id, status }: { id: string; status: string }) =>
      api(`/leads/${id}`, { method: 'PUT', body: JSON.stringify({ status }) }),
    onMutate: async ({ id, status }) => {
      await queryClient.cancelQueries({ queryKey: ['leads', search] });
      const prev = queryClient.getQueryData<{ leads: any[] }>(['leads', search]);
      if (prev) {
        queryClient.setQueryData(['leads', search], {
          leads: prev.leads.map((l) => (l.id === id ? { ...l, status } : l)),
        });
      }
      return { prev };
    },
    onError: (_err, _vars, ctx) => {
      if (ctx?.prev) queryClient.setQueryData(['leads', search], ctx.prev);
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ['leads'] });
      queryClient.invalidateQueries({ queryKey: ['customers'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
  });

  const deleteMut = useMutation({
    mutationFn: (id: string) => api(`/leads/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      setConfirmDeleteLead(null);
      queryClient.invalidateQueries({ queryKey: ['leads'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
  });

  const leads = data?.leads || [];

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    createMut.mutate({
      ...form,
      contact_id: form.contact_id || null,
      estimated_value: Number(form.estimated_value || 0),
    });
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Lead Pipeline</h1>
          <p className="text-sm text-slate-500">Track opportunities from networking to Won Customer</p>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setView(view === 'kanban' ? 'list' : 'kanban')}
            className="px-4 py-2.5 rounded-xl border border-slate-300 bg-white text-xs font-semibold cursor-pointer"
          >
            {view === 'kanban' ? 'List View' : 'Kanban View'}
          </button>
          <button type="button" onClick={() => setShowModal(true)} className="btn-primary px-4 py-2.5 text-xs inline-flex items-center gap-1.5 cursor-pointer">
            <Plus className="h-4 w-4" /> Add Lead
          </button>
        </div>
      </div>

      <div className="card p-3">
        <div className="relative">
          <Search className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search leads..." className="input-field pl-10" />
        </div>
      </div>

      {view === 'kanban' ? (
        <div className="flex gap-4 overflow-x-auto pb-4">
          {STAGES.map((stage) => {
            const stageLeads = leads.filter((l) => l.status === stage.key);
            return (
              <div key={stage.key} className="w-72 shrink-0 bg-slate-100 rounded-2xl p-3 space-y-3">
                <div className="flex items-center justify-between px-1">
                  <h3 className="text-xs font-bold uppercase text-slate-700">{stage.label}</h3>
                  <span className="px-2 py-0.5 rounded-full bg-white text-xs font-bold text-blue-700">{stageLeads.length}</span>
                </div>
                <div className="space-y-2.5">
                  {(showAllLeads ? stageLeads : stageLeads.slice(0, 3)).map((l) => (
                    <div key={l.id} className="card p-3.5 space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="font-bold text-sm text-slate-900">{l.lead_name}</p>
                          {l.business_name && <p className="text-xs text-slate-500">{l.business_name}</p>}
                        </div>
                        <button type="button" onClick={() => setConfirmDeleteLead({ id: l.id, lead_name: l.lead_name })} className="text-slate-400 hover:text-red-600 cursor-pointer">
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                      {l.required_service && <p className="text-xs text-blue-700 font-medium">{l.required_service}</p>}
                      <p className="text-xs font-bold text-slate-800">₹{Number(l.estimated_value || 0).toLocaleString()}</p>

                      <select
                        value={l.status}
                        onChange={(e) => stageMut.mutate({ id: l.id, status: e.target.value })}
                        className="w-full text-xs rounded-lg border border-slate-200 px-2 py-1.5 bg-slate-50 font-medium"
                      >
                        {STAGES.map((s) => (
                          <option key={s.key} value={s.key}>{s.label}</option>
                        ))}
                      </select>

                      <button
                        type="button"
                        onClick={() => navigate(`/quotations?leadId=${l.id}`)}
                        className="w-full py-1.5 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-800 text-[11px] font-semibold flex items-center justify-center gap-1 cursor-pointer"
                      >
                        <FileText className="h-3 w-3" /> Create Quotation
                      </button>
                    </div>
                  ))}
                </div>
                {stageLeads.length > 3 && (
                  <button
                    type="button"
                    onClick={() => setShowAllLeads((v) => !v)}
                    className="w-full py-2 rounded-xl bg-white hover:bg-blue-50 text-blue-700 text-xs font-semibold border border-slate-200 cursor-pointer"
                  >
                    {showAllLeads ? 'Show Less' : `Show More (${stageLeads.length - 3} more)`}
                  </button>
                )}
              </div>
            );
          })}
        </div>
      ) : (
        <div className="space-y-3">
          {/* Mobile Card Layout */}
          <div className="md:hidden space-y-2.5">
            {(showAllLeads ? leads : leads.slice(0, 3)).map((l) => (
              <div key={l.id} className="card p-4 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-semibold text-sm text-slate-900 truncate">{l.lead_name}</p>
                    {l.business_name && <p className="text-xs text-slate-500 truncate">{l.business_name}</p>}
                  </div>
                  <p className="font-bold text-sm text-slate-900 tabular-nums shrink-0">
                    ₹{Number(l.estimated_value || 0).toLocaleString()}
                  </p>
                </div>
                {l.required_service && (
                  <p className="text-xs text-blue-700 font-medium">{l.required_service}</p>
                )}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-100">
                  <select
                    value={l.status}
                    onChange={(e) => stageMut.mutate({ id: l.id, status: e.target.value })}
                    className="text-xs rounded-lg border border-slate-200 px-2.5 py-1.5 bg-slate-50 font-medium flex-1 min-w-[130px]"
                  >
                    {STAGES.map((s) => (
                      <option key={s.key} value={s.key}>{s.label}</option>
                    ))}
                  </select>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => navigate(`/quotations?leadId=${l.id}`)}
                      className="px-3 py-1.5 rounded-lg bg-blue-50 text-blue-700 text-xs font-semibold cursor-pointer"
                    >
                      Quote
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteLead({ id: l.id, lead_name: l.lead_name })}
                      className="px-3 py-1.5 rounded-lg bg-red-50 text-red-600 text-xs font-semibold cursor-pointer"
                    >
                      Delete
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>

          {/* Desktop / Tablet Table Layout */}
          <div className="hidden md:block card overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                <tr>
                  <th className="p-3.5">Lead</th>
                  <th className="p-3.5">Service</th>
                  <th className="p-3.5">Value</th>
                  <th className="p-3.5">Stage</th>
                  <th className="p-3.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(showAllLeads ? leads : leads.slice(0, 3)).map((l) => (
                  <tr key={l.id}>
                    <td className="p-3.5">
                      <p className="font-semibold text-slate-900">{l.lead_name}</p>
                      <p className="text-xs text-slate-500">{l.business_name}</p>
                    </td>
                    <td className="p-3.5 text-xs">{l.required_service || '—'}</td>
                    <td className="p-3.5 font-semibold tabular-nums">₹{Number(l.estimated_value || 0).toLocaleString()}</td>
                    <td className="p-3.5">
                      <select
                        value={l.status}
                        onChange={(e) => stageMut.mutate({ id: l.id, status: e.target.value })}
                        className="text-xs rounded-lg border border-slate-200 px-2 py-1"
                      >
                        {STAGES.map((s) => (
                          <option key={s.key} value={s.key}>{s.label}</option>
                        ))}
                      </select>
                    </td>
                    <td className="p-3.5 text-right whitespace-nowrap">
                      <button type="button" onClick={() => navigate(`/quotations?leadId=${l.id}`)} className="text-xs text-blue-700 font-semibold hover:underline mr-3">Quote</button>
                      <button type="button" onClick={() => setConfirmDeleteLead({ id: l.id, lead_name: l.lead_name })} className="text-xs text-red-600 hover:underline cursor-pointer">Delete</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {leads.length > 3 && (
            <div className="p-2 text-center">
              <button
                type="button"
                onClick={() => setShowAllLeads((v) => !v)}
                className="px-4 py-2 rounded-xl bg-blue-50 hover:bg-blue-100 text-blue-700 text-xs font-semibold cursor-pointer"
              >
                {showAllLeads ? 'Show Less' : `Show More (${leads.length - 3} more)`}
              </button>
            </div>
          )}
        </div>
      )}

      {confirmDeleteLead && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <div className="card w-full max-w-sm p-6 space-y-4 animate-fade-up">
            <div className="space-y-1.5">
              <h3 className="text-base font-bold text-slate-900">Delete Lead</h3>
              <p className="text-sm text-slate-600">
                Are you sure you want to delete <strong className="text-slate-900">{confirmDeleteLead.lead_name}</strong>?
              </p>
            </div>
            <div className="flex gap-2.5">
              <button
                type="button"
                onClick={() => setConfirmDeleteLead(null)}
                className="flex-1 py-2.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => deleteMut.mutate(confirmDeleteLead.id)}
                disabled={deleteMut.isPending}
                className="flex-1 py-2.5 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                {deleteMut.isPending ? 'Deleting...' : 'Delete'}
              </button>
            </div>
          </div>
        </div>
      )}

      {showModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <div className="w-full max-w-lg bg-white rounded-2xl p-6 space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <h2 className="font-bold text-lg">Add Business Lead</h2>
              <button type="button" onClick={() => setShowModal(false)} className="p-1.5 rounded-lg bg-slate-100"><X className="h-4 w-4" /></button>
            </div>
            <form onSubmit={handleSubmit} className="grid sm:grid-cols-2 gap-3">
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold mb-1">Add From Existing Contact (Optional)</label>
                <select
                  value={form.contact_id}
                  onChange={(e) => {
                    const selectedId = e.target.value;
                    const c = (contactsData?.contacts || []).find((x: any) => x.id === selectedId);
                    if (!c) {
                      setForm({ ...form, contact_id: '' });
                      return;
                    }
                    setForm({
                      ...form,
                      contact_id: c.id,
                      lead_name: c.full_name || '',
                      business_name: c.business_name || '',
                      phone: c.phone || '',
                      email: c.email || '',
                      required_service: c.services_required || form.required_service,
                      business_requirements: c.business_requirements || form.business_requirements,
                      lead_source: c.where_we_met || c.event_name || 'Networking',
                    });
                  }}
                  className="input-field"
                >
                  <option value="">-- Select a contact or enter manually --</option>
                  {(contactsData?.contacts || []).map((c: any) => (
                    <option key={c.id} value={c.id}>
                      {c.full_name}{c.business_name ? ` (${c.business_name})` : ''}{c.phone ? ` - ${c.phone}` : ''}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Lead Name *</label>
                <input required value={form.lead_name} onChange={(e) => setForm({ ...form, lead_name: e.target.value })} className="input-field" />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Business Name</label>
                <input value={form.business_name} onChange={(e) => setForm({ ...form, business_name: e.target.value })} className="input-field" />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Phone</label>
                <input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} className="input-field" />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Email</label>
                <input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className="input-field" />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Required Service</label>
                <input value={form.required_service} onChange={(e) => setForm({ ...form, required_service: e.target.value })} className="input-field" placeholder="Ecommerce Website" />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Estimated Deal Value</label>
                <input type="number" min={0} value={form.estimated_value} onChange={(e) => setForm({ ...form, estimated_value: Number(e.target.value) })} className="input-field" />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold mb-1">Business Requirements</label>
                <textarea rows={2} value={form.business_requirements} onChange={(e) => setForm({ ...form, business_requirements: e.target.value })} className="input-field" />
              </div>
              <div className="sm:col-span-2 flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setShowModal(false)} className="px-4 py-2 rounded-xl border border-slate-300 text-sm font-semibold">Cancel</button>
                <button type="submit" className="btn-primary px-5 py-2 text-sm cursor-pointer">Save Lead</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
