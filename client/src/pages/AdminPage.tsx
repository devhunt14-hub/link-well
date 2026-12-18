import { FormEvent, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Database, Edit2, Plus, Search, Shield, Trash2, Users, CreditCard, X } from 'lucide-react';
import { api } from '../lib/api';

export function AdminPage() {
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<'overview' | 'users' | 'plans' | 'data'>('users');
  const [userSearch, setUserSearch] = useState('');
  const [selectedEntity, setSelectedEntity] = useState('contacts');

  // Modals
  const [userModal, setUserModal] = useState<any>(null);
  const [planModal, setPlanModal] = useState<any>(null);
  const [recordModal, setRecordModal] = useState<any>(null);
  const [error, setError] = useState('');

  const { data: overview } = useQuery({
    queryKey: ['admin-overview'],
    queryFn: () => api<any>('/admin/overview'),
  });

  const { data: usersData } = useQuery({
    queryKey: ['admin-users'],
    queryFn: () => api<{ users: any[] }>('/admin/users'),
  });

  const { data: recordsData } = useQuery({
    queryKey: ['admin-records', selectedEntity],
    queryFn: () => api<{ records: any[]; config: any }>(`/admin/records/${selectedEntity}`),
    enabled: tab === 'data',
  });

  const refreshAll = () => {
    queryClient.invalidateQueries({ queryKey: ['admin-overview'] });
    queryClient.invalidateQueries({ queryKey: ['admin-users'] });
    queryClient.invalidateQueries({ queryKey: ['admin-records'] });
  };

  const saveUserMut = useMutation({
    mutationFn: (payload: any) =>
      payload.id
        ? api(`/admin/users/${payload.id}`, { method: 'PUT', body: JSON.stringify(payload) })
        : api('/admin/users', { method: 'POST', body: JSON.stringify(payload) }),
    onSuccess: () => {
      refreshAll();
      setUserModal(null);
      setError('');
    },
    onError: (err: any) => setError(err.message || 'Failed to save user'),
  });

  const deleteUserMut = useMutation({
    mutationFn: (id: string) => api(`/admin/users/${id}`, { method: 'DELETE' }),
    onSuccess: refreshAll,
    onError: (err: any) => alert(err.message),
  });

  const suspendMut = useMutation({
    mutationFn: ({ id, suspended }: { id: string; suspended: boolean }) =>
      api(`/admin/users/${id}/suspend`, { method: 'POST', body: JSON.stringify({ suspended }) }),
    onSuccess: refreshAll,
  });

  const savePlanMut = useMutation({
    mutationFn: (payload: any) =>
      payload.id
        ? api(`/admin/plans/${payload.id}`, { method: 'PUT', body: JSON.stringify(payload) })
        : api('/admin/plans', { method: 'POST', body: JSON.stringify(payload) }),
    onSuccess: () => {
      refreshAll();
      setPlanModal(null);
      setError('');
    },
    onError: (err: any) => setError(err.message || 'Failed to save plan'),
  });

  const deletePlanMut = useMutation({
    mutationFn: (id: string) => api(`/admin/plans/${id}`, { method: 'DELETE' }),
    onSuccess: refreshAll,
  });

  const saveRecordMut = useMutation({
    mutationFn: (payload: any) =>
      payload.id
        ? api(`/admin/records/${selectedEntity}/${payload.id}`, { method: 'PUT', body: JSON.stringify(payload) })
        : api(`/admin/records/${selectedEntity}`, { method: 'POST', body: JSON.stringify(payload) }),
    onSuccess: () => {
      refreshAll();
      setRecordModal(null);
      setError('');
    },
    onError: (err: any) => setError(err.message || 'Failed to save record'),
  });

  const deleteRecordMut = useMutation({
    mutationFn: (id: string) => api(`/admin/records/${selectedEntity}/${id}`, { method: 'DELETE' }),
    onSuccess: refreshAll,
  });

  const stats = overview?.stats || {};
  const plans = overview?.plans || [];
  const entities = overview?.entities || [];
  const users = (usersData?.users || []).filter((u) =>
    [u.full_name, u.email, u.username, u.user_code].some((v) =>
      String(v || '').toLowerCase().includes(userSearch.toLowerCase())
    )
  );
  const records = recordsData?.records || [];
  const activeConfig = recordsData?.config || entities.find((e: any) => e.key === selectedEntity);

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="h-10 w-10 rounded-xl bg-gradient-to-tr from-red-600 to-blue-700 text-white flex items-center justify-center shrink-0">
            <Shield className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-xl sm:text-2xl font-bold text-slate-900">Admin Control Center</h1>
            <p className="text-xs text-slate-500">Full CRUD control over users, subscription plans, and all website data</p>
          </div>
        </div>
      </div>

      {/* Admin Tabs */}
      <div className="flex flex-wrap gap-2">
        {[
          { key: 'overview', label: 'Overview', icon: Shield },
          { key: 'users', label: `Users (${usersData?.users?.length ?? 0})`, icon: Users },
          { key: 'plans', label: `Plans (${plans.length})`, icon: CreditCard },
          { key: 'data', label: 'Website Data (Full CRUD)', icon: Database },
        ].map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.key}
              type="button"
              onClick={() => { setTab(t.key as any); setError(''); }}
              className={`px-4 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition ${
                tab === t.key ? 'bg-gradient-to-tr from-red-600 to-blue-700 text-white' : 'bg-white border border-slate-200 text-slate-700 hover:border-blue-300'
              }`}
            >
              <Icon className="h-3.5 w-3.5" /> {t.label}
            </button>
          );
        })}
      </div>

      {/* TAB 1: OVERVIEW */}
      {tab === 'overview' && (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
          {[
            { label: 'Total Users', val: stats.totalUsers ?? 0 },
            { label: 'Active Users', val: stats.activeUsers ?? 0 },
            { label: 'Suspended', val: stats.suspendedUsers ?? 0 },
            { label: 'Contacts', val: stats.totalContacts ?? 0 },
            { label: 'Leads', val: stats.totalLeads ?? 0 },
            { label: 'Quotations', val: stats.totalQuotations ?? 0 },
            { label: 'Invoices', val: stats.totalInvoices ?? 0 },
            { label: 'Events', val: stats.totalEvents ?? 0 },
            { label: 'Memory (MB)', val: overview?.system?.memoryMb ?? 0 },
            { label: 'Uptime (s)', val: overview?.system?.uptimeSeconds ?? 0 },
          ].map((c) => (
            <div key={c.label} className="card p-4">
              <p className="text-[11px] font-semibold uppercase text-slate-400">{c.label}</p>
              <p className="text-2xl font-bold text-slate-900 tabular-nums mt-1">{c.val}</p>
            </div>
          ))}
        </div>
      )}

      {/* TAB 2: USERS CRUD */}
      {tab === 'users' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row gap-3 justify-between">
            <div className="relative flex-1 max-w-md">
              <Search className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input value={userSearch} onChange={(e) => setUserSearch(e.target.value)} placeholder="Search users by name, @username, email..." className="input-field pl-10" />
            </div>
            <button
              type="button"
              onClick={() => { setError(''); setUserModal({ full_name: '', email: '', username: '', mobile: '', password: '', role: 'user', plan_id: 'plan_free' }); }}
              className="btn-primary px-4 py-2.5 text-xs inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="h-4 w-4" /> Create User
            </button>
          </div>

          <div className="card overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 text-[11px] uppercase text-slate-500">
                <tr>
                  <th className="p-3.5">User</th>
                  <th className="p-3.5">Username / ID</th>
                  <th className="p-3.5">Role</th>
                  <th className="p-3.5">Plan</th>
                  <th className="p-3.5">Status</th>
                  <th className="p-3.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {users.map((u) => (
                  <tr key={u.id}>
                    <td className="p-3.5">
                      <p className="font-semibold text-slate-900">{u.full_name}</p>
                      <p className="text-xs text-slate-500">{u.email}</p>
                    </td>
                    <td className="p-3.5 text-xs">
                      <p className="font-semibold text-blue-700">@{u.username || '—'}</p>
                      <p className="text-slate-400">{u.user_code}</p>
                    </td>
                    <td className="p-3.5">
                      <span className={`px-2 py-0.5 rounded-full text-[11px] font-bold uppercase ${u.role === 'admin' ? 'bg-red-100 text-red-700' : 'bg-blue-50 text-blue-700'}`}>
                        {u.role}
                      </span>
                    </td>
                    <td className="p-3.5 text-xs font-medium">{u.plan_name || 'Starter'}</td>
                    <td className="p-3.5">
                      <span className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${u.is_suspended ? 'bg-red-100 text-red-700' : 'bg-emerald-100 text-emerald-700'}`}>
                        {u.is_suspended ? 'Suspended' : 'Active'}
                      </span>
                    </td>
                    <td className="p-3.5 text-right space-x-2 whitespace-nowrap">
                      <button type="button" onClick={() => { setError(''); setUserModal({ ...u, password: '' }); }} className="text-xs font-semibold text-blue-700 hover:underline cursor-pointer">
                        Edit
                      </button>
                      <button type="button" onClick={() => suspendMut.mutate({ id: u.id, suspended: !u.is_suspended })} className="text-xs font-semibold text-amber-700 hover:underline cursor-pointer">
                        {u.is_suspended ? 'Activate' : 'Suspend'}
                      </button>
                      {u.username !== 'admin' && (
                        <button type="button" onClick={() => confirm(`Delete ${u.full_name}?`) && deleteUserMut.mutate(u.id)} className="text-xs font-semibold text-red-600 hover:underline cursor-pointer">
                          Delete
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 3: PLANS CRUD */}
      {tab === 'plans' && (
        <div className="space-y-4">
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => { setError(''); setPlanModal({ name: '', price_monthly: 0, price_yearly: 0, max_contacts: 100, max_quotations: 20, ai_enabled: false }); }}
              className="btn-primary px-4 py-2.5 text-xs inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="h-4 w-4" /> Add Plan
            </button>
          </div>
          <div className="grid sm:grid-cols-3 gap-4">
            {plans.map((p: any) => (
              <div key={p.id} className="card p-5 space-y-3">
                <div className="flex items-start justify-between">
                  <div>
                    <h3 className="font-bold text-base text-slate-900">{p.name}</h3>
                    <p className="text-xl font-extrabold text-blue-700 tabular-nums">₹{p.price_monthly}/mo</p>
                  </div>
                  <div className="flex gap-1.5">
                    <button type="button" onClick={() => setPlanModal(p)} className="p-1.5 rounded-lg bg-slate-100 text-slate-700 hover:text-blue-700"><Edit2 className="h-3.5 w-3.5" /></button>
                    <button type="button" onClick={() => confirm(`Delete plan ${p.name}?`) && deletePlanMut.mutate(p.id)} className="p-1.5 rounded-lg bg-red-50 text-red-600"><Trash2 className="h-3.5 w-3.5" /></button>
                  </div>
                </div>
                <div className="text-xs text-slate-600 space-y-1">
                  <p>Max Contacts: <strong>{p.max_contacts}</strong></p>
                  <p>Max Quotations: <strong>{p.max_quotations}</strong></p>
                  <p>AI Enabled: <strong>{p.ai_enabled ? 'Yes' : 'No'}</strong></p>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 4: WEBSITE DATA FULL CRUD */}
      {tab === 'data' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex flex-wrap gap-1.5">
              {entities.map((ent: any) => (
                <button
                  key={ent.key}
                  type="button"
                  onClick={() => setSelectedEntity(ent.key)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-semibold cursor-pointer ${
                    selectedEntity === ent.key ? 'bg-blue-700 text-white' : 'bg-white border border-slate-200 text-slate-700'
                  }`}
                >
                  {ent.label}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => {
                setError('');
                const blank: Record<string, any> = { user_id: usersData?.users?.[0]?.id || '' };
                (activeConfig?.columns || []).forEach((c: string) => {
                  if (c !== 'user_id') blank[c] = '';
                });
                setRecordModal(blank);
              }}
              className="btn-primary px-4 py-2 text-xs inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
            >
              <Plus className="h-4 w-4" /> Add {activeConfig?.label}
            </button>
          </div>

          <div className="card overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 uppercase text-slate-500">
                <tr>
                  <th className="p-3">Title / Primary</th>
                  <th className="p-3">Owner</th>
                  <th className="p-3">Details</th>
                  <th className="p-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {records.length === 0 ? (
                  <tr><td colSpan={4} className="p-8 text-center text-slate-400">No records in {activeConfig?.label}</td></tr>
                ) : (
                  records.map((rec: any) => (
                    <tr key={rec.id}>
                      <td className="p-3 font-semibold text-slate-900">{rec[activeConfig?.titleCol || 'id'] || rec.id}</td>
                      <td className="p-3 text-slate-500">{rec.owner_username ? `@${rec.owner_username}` : rec.owner_email || rec.user_id}</td>
                      <td className="p-3 text-slate-600 max-w-md truncate">
                        {(activeConfig?.columns || [])
                          .filter((c: string) => c !== 'user_id' && c !== activeConfig?.titleCol && rec[c] !== null && rec[c] !== undefined && rec[c] !== '')
                          .slice(0, 4)
                          .map((c: string) => `${c}: ${rec[c]}`)
                          .join(' • ')}
                      </td>
                      <td className="p-3 text-right space-x-2 whitespace-nowrap">
                        <button type="button" onClick={() => { setError(''); setRecordModal({ ...rec }); }} className="text-blue-700 font-semibold hover:underline cursor-pointer">Edit</button>
                        <button type="button" onClick={() => confirm('Delete this record?') && deleteRecordMut.mutate(rec.id)} className="text-red-600 font-semibold hover:underline cursor-pointer">Delete</button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* USER CRUD MODAL */}
      {userModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <div className="w-full max-w-lg bg-white rounded-2xl p-6 space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <h2 className="font-bold text-lg">{userModal.id ? 'Edit User' : 'Create User'}</h2>
              <button type="button" onClick={() => setUserModal(null)} className="p-1.5 rounded-lg bg-slate-100"><X className="h-4 w-4" /></button>
            </div>
            {error && <div className="p-2.5 rounded-xl bg-red-50 text-red-700 text-xs">{error}</div>}
            <form
              onSubmit={(e: FormEvent) => {
                e.preventDefault();
                saveUserMut.mutate(userModal);
              }}
              className="grid sm:grid-cols-2 gap-3"
            >
              <div>
                <label className="block text-xs font-semibold mb-1">Full Name *</label>
                <input required value={userModal.full_name} onChange={(e) => setUserModal({ ...userModal, full_name: e.target.value })} className="input-field" />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Username *</label>
                <input required value={userModal.username || ''} onChange={(e) => setUserModal({ ...userModal, username: e.target.value })} className="input-field" />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Email *</label>
                <input type="email" required value={userModal.email} onChange={(e) => setUserModal({ ...userModal, email: e.target.value })} className="input-field" />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Mobile</label>
                <input value={userModal.mobile || ''} onChange={(e) => setUserModal({ ...userModal, mobile: e.target.value })} className="input-field" />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Role</label>
                <select value={userModal.role} onChange={(e) => setUserModal({ ...userModal, role: e.target.value })} className="input-field">
                  <option value="user">User</option>
                  <option value="admin">Admin</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Plan</label>
                <select value={userModal.plan_id || 'plan_free'} onChange={(e) => setUserModal({ ...userModal, plan_id: e.target.value })} className="input-field">
                  {plans.map((p: any) => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold mb-1">{userModal.id ? 'New Password (optional)' : 'Password *'}</label>
                <input type="password" required={!userModal.id} value={userModal.password || ''} onChange={(e) => setUserModal({ ...userModal, password: e.target.value })} className="input-field" />
              </div>
              <div className="sm:col-span-2 flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setUserModal(null)} className="px-4 py-2 rounded-xl border text-xs font-semibold">Cancel</button>
                <button type="submit" className="btn-primary px-5 py-2 text-xs cursor-pointer">Save User</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* PLAN CRUD MODAL */}
      {planModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white rounded-2xl p-6 space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <h2 className="font-bold text-lg">{planModal.id ? 'Edit Plan' : 'Add Plan'}</h2>
              <button type="button" onClick={() => setPlanModal(null)} className="p-1.5 rounded-lg bg-slate-100"><X className="h-4 w-4" /></button>
            </div>
            <form
              onSubmit={(e: FormEvent) => {
                e.preventDefault();
                savePlanMut.mutate(planModal);
              }}
              className="space-y-3"
            >
              <input required value={planModal.name} onChange={(e) => setPlanModal({ ...planModal, name: e.target.value })} className="input-field" placeholder="Plan Name *" />
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold mb-1">Monthly (₹)</label>
                  <input type="number" value={planModal.price_monthly} onChange={(e) => setPlanModal({ ...planModal, price_monthly: Number(e.target.value) })} className="input-field" />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Yearly (₹)</label>
                  <input type="number" value={planModal.price_yearly} onChange={(e) => setPlanModal({ ...planModal, price_yearly: Number(e.target.value) })} className="input-field" />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Max Contacts</label>
                  <input type="number" value={planModal.max_contacts} onChange={(e) => setPlanModal({ ...planModal, max_contacts: Number(e.target.value) })} className="input-field" />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Max Quotations</label>
                  <input type="number" value={planModal.max_quotations} onChange={(e) => setPlanModal({ ...planModal, max_quotations: Number(e.target.value) })} className="input-field" />
                </div>
              </div>
              <label className="flex items-center gap-2 text-xs font-semibold">
                <input type="checkbox" checked={Boolean(planModal.ai_enabled)} onChange={(e) => setPlanModal({ ...planModal, ai_enabled: e.target.checked })} /> AI Enabled
              </label>
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setPlanModal(null)} className="px-4 py-2 rounded-xl border text-xs font-semibold">Cancel</button>
                <button type="submit" className="btn-primary px-5 py-2 text-xs cursor-pointer">Save Plan</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* GENERIC WEBSITE RECORD CRUD MODAL */}
      {recordModal && activeConfig && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4 overflow-y-auto">
          <div className="w-full max-w-lg bg-white rounded-2xl p-6 max-h-[90vh] overflow-y-auto space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <h2 className="font-bold text-lg">{recordModal.id ? `Edit ${activeConfig.label}` : `Create ${activeConfig.label}`}</h2>
              <button type="button" onClick={() => setRecordModal(null)} className="p-1.5 rounded-lg bg-slate-100"><X className="h-4 w-4" /></button>
            </div>
            {error && <div className="p-2.5 rounded-xl bg-red-50 text-red-700 text-xs">{error}</div>}
            <form
              onSubmit={(e: FormEvent) => {
                e.preventDefault();
                saveRecordMut.mutate(recordModal);
              }}
              className="space-y-3"
            >
              {activeConfig.columns.map((col: string) => (
                <div key={col}>
                  <label className="block text-xs font-semibold mb-1 capitalize">{col.replace(/_/g, ' ')}</label>
                  {col === 'user_id' ? (
                    <select value={recordModal[col] || ''} onChange={(e) => setRecordModal({ ...recordModal, [col]: e.target.value })} className="input-field">
                      {(usersData?.users || []).map((u: any) => (
                        <option key={u.id} value={u.id}>{u.full_name} (@{u.username || u.email})</option>
                      ))}
                    </select>
                  ) : (
                    <input
                      value={recordModal[col] ?? ''}
                      onChange={(e) => setRecordModal({ ...recordModal, [col]: e.target.value })}
                      required={activeConfig.required?.includes(col)}
                      className="input-field"
                    />
                  )}
                </div>
              ))}
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setRecordModal(null)} className="px-4 py-2 rounded-xl border text-xs font-semibold">Cancel</button>
                <button type="submit" className="btn-primary px-5 py-2 text-xs cursor-pointer">Save</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
