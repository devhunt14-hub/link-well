import { FormEvent, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Briefcase, CheckSquare, Plus, Trash2, X } from 'lucide-react';
import { api } from '../lib/api';
import { getTodayDateStr } from '../lib/countryCodes';
import { ConfirmDeleteModal } from '../components/ConfirmDeleteModal';

export function CrmPage() {
  const queryClient = useQueryClient();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [confirmDeleteCustomer, setConfirmDeleteCustomer] = useState<{ id: string; name: string } | null>(null);
  const { data } = useQuery({
    queryKey: ['customers'],
    queryFn: () => api<{ customers: any[] }>('/crm/customers'),
  });

  const deleteCustomerMut = useMutation({
    mutationFn: (id: string) => api(`/crm/customers/${id}`, { method: 'DELETE' }),
    onSuccess: (_res, deletedId) => {
      setConfirmDeleteCustomer(null);
      if (selectedId === deletedId) setSelectedId(null);
      queryClient.invalidateQueries({ queryKey: ['customers'] });
      queryClient.invalidateQueries({ queryKey: ['customer-detail'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
  });

  const { data: detail } = useQuery({
    queryKey: ['customer-detail', selectedId],
    queryFn: () => api<any>(`/crm/customers/${selectedId}`),
    enabled: Boolean(selectedId),
  });

  const customers = data?.customers || [];

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">CRM & Customers</h1>
        <p className="text-sm text-slate-500">Centralized customer profiles with networking, quotation & invoice history</p>
      </div>

      <div className="grid lg:grid-cols-3 gap-5">
        <div className="lg:col-span-2 grid sm:grid-cols-2 gap-4">
          {customers.length === 0 ? (
            <div className="sm:col-span-2 card p-10 text-center text-sm text-slate-500">
              No customers yet. Mark a Lead as "Won" to automatically convert it into a Customer!
            </div>
          ) : (
            customers.map((c) => (
              <div
                key={c.id}
                onClick={() => setSelectedId(c.id)}
                className={`card p-5 cursor-pointer transition ${selectedId === c.id ? 'border-2 border-blue-700' : 'hover:border-blue-300'}`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="h-10 w-10 rounded-xl bg-blue-100 text-blue-700 flex items-center justify-center shrink-0">
                      <Briefcase className="h-5 w-5" />
                    </div>
                    <div className="min-w-0">
                      <h3 className="font-bold text-base text-slate-900 truncate">{c.full_name}</h3>
                      <p className="text-xs text-slate-500 truncate">{c.business_name || c.email || c.phone}</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setConfirmDeleteCustomer({ id: c.id, name: c.full_name });
                    }}
                    title="Delete Customer"
                    aria-label="Delete Customer"
                    className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 cursor-pointer shrink-0"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
                <p className="mt-3 text-xs font-semibold text-emerald-700">
                  Revenue: ₹{Number(c.total_revenue || 0).toLocaleString()}
                </p>
              </div>
            ))
          )}
        </div>

        <div className="card p-5 space-y-4">
          {!detail ? (
            <p className="text-sm text-slate-500 py-8 text-center">Select a customer to inspect full CRM history</p>
          ) : (
            <>
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <h2 className="font-bold text-lg text-slate-900 truncate">{detail.customer.full_name}</h2>
                  <p className="text-xs text-slate-500 truncate">{detail.customer.business_name}</p>
                  <p className="text-xs text-slate-500 truncate">{[detail.customer.phone, detail.customer.email].filter(Boolean).join(' | ')}</p>
                </div>
                <button
                  type="button"
                  onClick={() => setConfirmDeleteCustomer({ id: detail.customer.id, name: detail.customer.full_name })}
                  title="Delete Customer"
                  aria-label="Delete Customer"
                  className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 cursor-pointer shrink-0"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
              <div className="grid grid-cols-3 gap-2 text-center">
                <div className="p-2.5 rounded-xl bg-slate-50">
                  <p className="font-bold">{detail.quotations.length}</p>
                  <p className="text-[11px] text-slate-500">Quotes</p>
                </div>
                <div className="p-2.5 rounded-xl bg-slate-50">
                  <p className="font-bold">{detail.invoices.length}</p>
                  <p className="text-[11px] text-slate-500">Invoices</p>
                </div>
                <div className="p-2.5 rounded-xl bg-slate-50">
                  <p className="font-bold">{detail.meetings.length}</p>
                  <p className="text-[11px] text-slate-500">Meetings</p>
                </div>
              </div>
            </>
          )}
        </div>
      </div>

      <ConfirmDeleteModal
        open={Boolean(confirmDeleteCustomer)}
        title="Delete Customer"
        itemName={confirmDeleteCustomer?.name}
        loading={deleteCustomerMut.isPending}
        onCancel={() => setConfirmDeleteCustomer(null)}
        onConfirm={() => confirmDeleteCustomer && deleteCustomerMut.mutate(confirmDeleteCustomer.id)}
      />
    </div>
  );
}

export function TasksPage() {
  const queryClient = useQueryClient();
  const [showModal, setShowModal] = useState(false);
  const [form, setForm] = useState({ title: '', description: '', due_date: '', priority: 'medium' });
  const [confirmDeleteTask, setConfirmDeleteTask] = useState<{ id: string; title: string } | null>(null);

  const { data } = useQuery({
    queryKey: ['tasks'],
    queryFn: () => api<{ tasks: any[] }>('/crm/tasks'),
  });

  const createMut = useMutation({
    mutationFn: (payload: any) => api('/crm/tasks', { method: 'POST', body: JSON.stringify(payload) }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['tasks'] });
      setShowModal(false);
      setForm({ title: '', description: '', due_date: '', priority: 'medium' });
    },
  });

  const updateMut = useMutation({
    mutationFn: ({ id, status }: { id: string; status: string }) =>
      api(`/crm/tasks/${id}`, { method: 'PUT', body: JSON.stringify({ status }) }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['tasks'] }),
  });

  const deleteMut = useMutation({
    mutationFn: (id: string) => api(`/crm/tasks/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      setConfirmDeleteTask(null);
      queryClient.invalidateQueries({ queryKey: ['tasks'] });
    },
  });

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    createMut.mutate(form);
  };

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Tasks</h1>
          <p className="text-sm text-slate-500">Track action items across contacts, leads & customers</p>
        </div>
        <button type="button" onClick={() => setShowModal(true)} className="btn-primary px-4 py-2.5 text-xs inline-flex items-center gap-1.5 cursor-pointer">
          <Plus className="h-4 w-4" /> Add Task
        </button>
      </div>

      <div className="space-y-2.5">
        {(data?.tasks || []).length === 0 ? (
          <div className="card p-10 text-center text-sm text-slate-500">No tasks yet.</div>
        ) : (
          data!.tasks.map((t) => (
            <div key={t.id} className="card p-4 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <CheckSquare className={`h-5 w-5 ${t.status === 'done' ? 'text-emerald-600' : 'text-blue-700'}`} />
                <div>
                  <p className={`font-semibold text-sm ${t.status === 'done' ? 'line-through text-slate-400' : 'text-slate-900'}`}>{t.title}</p>
                  {t.due_date && <p className="text-xs text-slate-500">Due: {t.due_date} • {t.priority}</p>}
                </div>
              </div>
              <div className="flex items-center gap-2">
                <select
                  value={t.status}
                  onChange={(e) => updateMut.mutate({ id: t.id, status: e.target.value })}
                  className="text-xs rounded-lg border border-slate-200 px-2.5 py-1.5"
                >
                  <option value="todo">To Do</option>
                  <option value="in_progress">In Progress</option>
                  <option value="done">Done</option>
                </select>
                <button type="button" onClick={() => setConfirmDeleteTask({ id: t.id, title: t.title })} className="p-1 text-slate-400 hover:text-red-600 cursor-pointer">
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </div>
          ))
        )}
      </div>

      {showModal && (
        <div className="fixed inset-0 z-[90] bg-slate-900/60 flex items-start sm:items-center justify-center ios-modal-overlay">
          <div className="w-full max-w-md bg-white rounded-2xl my-auto p-4 sm:p-6 ios-modal-card space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <h2 className="font-bold text-lg">New Task</h2>
              <button type="button" onClick={() => setShowModal(false)} className="p-1.5 rounded-lg bg-slate-100"><X className="h-4 w-4" /></button>
            </div>
            <form onSubmit={handleSubmit} className="space-y-3">
              <input required value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} className="input-field" placeholder="Task title *" />
              <textarea rows={2} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} className="input-field" placeholder="Description" />
              <div className="grid grid-cols-2 gap-3">
                <input type="date" min={getTodayDateStr()} value={form.due_date} onChange={(e) => setForm({ ...form, due_date: e.target.value })} className="input-field" />
                <select value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value })} className="input-field">
                  <option value="low">Low</option>
                  <option value="medium">Medium</option>
                  <option value="high">High</option>
                </select>
              </div>
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setShowModal(false)} className="px-4 py-2 rounded-xl border text-sm">Cancel</button>
                <button type="submit" className="btn-primary px-5 py-2 text-sm cursor-pointer">Save</button>
              </div>
            </form>
          </div>
        </div>
      )}
      <ConfirmDeleteModal
        open={Boolean(confirmDeleteTask)}
        title="Delete Task"
        itemName={confirmDeleteTask?.title}
        loading={deleteMut.isPending}
        onCancel={() => setConfirmDeleteTask(null)}
        onConfirm={() => confirmDeleteTask && deleteMut.mutate(confirmDeleteTask.id)}
      />
    </div>
  );
}
