import { FormEvent, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  Ban,
  Download,
  Eye,
  Plus,
  Search,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import { api } from '../../lib/api';
import { DataTable } from '../../components/admin/DataTable';
import { Pagination } from '../../components/admin/Pagination';
import { StatusTag } from '../../components/admin/StatusTag';
import { ConfirmModal } from '../../components/admin/ConfirmModal';

export function AdminUsers() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [search, setSearch] = useState('');
  const [role, setRole] = useState('all');
  const [plan, setPlan] = useState('all');
  const [verified, setVerified] = useState(searchParams.get('verified') ?? 'all');
  const [suspended, setSuspended] = useState(searchParams.get('suspended') ?? 'all');
  const [sort, setSort] = useState('created_at');
  const [order, setOrder] = useState<'asc' | 'desc'>('desc');
  const [page, setPage] = useState(1);

  const [toast, setToast] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const [createOpen, setCreateOpen] = useState(false);
  const [createForm, setCreateForm] = useState({
    full_name: '',
    email: '',
    username: '',
    mobile: '',
    password: '',
    role: 'user',
    plan_id: 'plan_free',
  });

  const [suspendTarget, setSuspendTarget] = useState<any | null>(null);
  const [suspendReason, setSuspendReason] = useState('');
  const [suspendDuration, setSuspendDuration] = useState<'7' | '30' | 'forever'>('7');

  const [deleteTarget, setDeleteTarget] = useState<any | null>(null);

  const notify = (msg: string) => {
    setErrorMsg('');
    setToast(msg);
    window.setTimeout(() => setToast(''), 3500);
  };

  const { data: overview } = useQuery({
    queryKey: ['admin-overview'],
    queryFn: () => api<any>('/admin/overview'),
  });

  const queryStr = new URLSearchParams({
    page: String(page),
    limit: '20',
    sort,
    order,
    ...(search ? { search } : {}),
    ...(role !== 'all' ? { role } : {}),
    ...(plan !== 'all' ? { plan } : {}),
    ...(verified !== 'all' ? { verified } : {}),
    ...(suspended !== 'all' ? { suspended } : {}),
  }).toString();

  const { data, isLoading, error } = useQuery({
    queryKey: ['admin-users', queryStr],
    queryFn: () =>
      api<{ users: any[]; total: number; page: number; totalPages: number }>(`/admin/users?${queryStr}`),
  });

  const plans = overview?.plans || [];
  const users = data?.users || [];

  const createMut = useMutation({
    mutationFn: (payload: any) => api('/admin/users', { method: 'POST', body: JSON.stringify(payload) }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-users'] });
      queryClient.invalidateQueries({ queryKey: ['admin-overview'] });
      setCreateOpen(false);
      setCreateForm({ full_name: '', email: '', username: '', mobile: '', password: '', role: 'user', plan_id: 'plan_free' });
      notify('User created successfully');
    },
    onError: (err: any) => setErrorMsg(err?.message || 'Could not create user'),
  });

  const suspendMut = useMutation({
    mutationFn: ({ id, reason, until }: { id: string; reason: string; until: string | null }) =>
      api(`/admin/users/${id}/suspend`, { method: 'POST', body: JSON.stringify({ reason, until }) }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-users'] });
      queryClient.invalidateQueries({ queryKey: ['admin-overview'] });
      setSuspendTarget(null);
      setSuspendReason('');
      notify('User suspended');
    },
    onError: (err: any) => setErrorMsg(err?.message || 'Could not suspend user'),
  });

  const activateMut = useMutation({
    mutationFn: (id: string) => api(`/admin/users/${id}/activate`, { method: 'POST' }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-users'] });
      queryClient.invalidateQueries({ queryKey: ['admin-overview'] });
      notify('User activated');
    },
    onError: (err: any) => setErrorMsg(err?.message || 'Could not activate user'),
  });

  const planMut = useMutation({
    mutationFn: ({ id, planId }: { id: string; planId: string }) =>
      api(`/admin/users/${id}/plan`, { method: 'POST', body: JSON.stringify({ planId }) }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-users'] });
      queryClient.invalidateQueries({ queryKey: ['admin-overview'] });
      notify('Plan updated');
    },
    onError: (err: any) => setErrorMsg(err?.message || 'Could not change plan'),
  });

  const deleteMut = useMutation({
    mutationFn: ({ id, confirmEmail }: { id: string; confirmEmail: string }) =>
      api(`/admin/users/${id}`, { method: 'DELETE', body: JSON.stringify({ confirmEmail }) }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-users'] });
      queryClient.invalidateQueries({ queryKey: ['admin-overview'] });
      setDeleteTarget(null);
      notify('User soft-deleted');
    },
    onError: (err: any) => {
      setDeleteTarget(null);
      setErrorMsg(err?.message || 'Could not delete user');
    },
  });

  const exportCsv = () => {
    const header = ['Name', 'Email', 'Username', 'Code', 'Mobile', 'Role', 'Plan', 'Verified', 'Suspended', 'Created'];
    const lines = [
      header.join(','),
      ...users.map((u) =>
        [
          u.full_name,
          u.email,
          u.username || '',
          u.user_code || '',
          u.mobile || '',
          u.role,
          u.plan_name || 'Free',
          u.is_verified ? 'Yes' : 'No',
          u.is_suspended ? 'Yes' : 'No',
          u.created_at,
        ]
          .map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`)
          .join(',')
      ),
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `linkwell-users-page-${page}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setCreateOpen(true)}
            className="btn-primary px-4 py-2 text-xs gap-1.5 cursor-pointer"
          >
            <Plus className="h-4 w-4" /> Create User
          </button>
          <button
            type="button"
            onClick={exportCsv}
            className="btn-secondary px-3.5 py-2 text-xs gap-1.5 cursor-pointer dark:bg-slate-900 dark:border-slate-700 dark:text-slate-200"
          >
            <Download className="h-4 w-4" /> Export CSV
          </button>
        </div>
      </div>

      {toast && (
        <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 text-emerald-800 dark:text-emerald-300 text-xs font-semibold">
          {toast}
        </div>
      )}
      {errorMsg && (
        <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-red-700 dark:text-red-300 text-xs font-semibold">
          {errorMsg}
        </div>
      )}

      {/* Search & Filters */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 grid sm:grid-cols-2 lg:grid-cols-6 gap-2.5">
        <div className="relative sm:col-span-2">
          <Search className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            value={search}
            onChange={(e) => { setSearch(e.target.value); setPage(1); }}
            placeholder="Name, email, username, code, mobile..."
            className="input-field pl-10 dark:bg-slate-950 dark:border-slate-700 dark:text-white"
          />
        </div>
        <select value={role} onChange={(e) => { setRole(e.target.value); setPage(1); }} className="input-field dark:bg-slate-950 dark:border-slate-700 dark:text-white">
          <option value="all">All Roles</option>
          <option value="user">User</option>
          <option value="admin">Admin</option>
        </select>
        <select value={plan} onChange={(e) => { setPlan(e.target.value); setPage(1); }} className="input-field dark:bg-slate-950 dark:border-slate-700 dark:text-white">
          <option value="all">All Plans</option>
          {plans.map((p: any) => (
            <option key={p.id} value={p.id}>{p.name}</option>
          ))}
        </select>
        <select value={verified} onChange={(e) => { setVerified(e.target.value); setPage(1); }} className="input-field dark:bg-slate-950 dark:border-slate-700 dark:text-white">
          <option value="all">Verified: Any</option>
          <option value="1">Verified</option>
          <option value="0">Unverified</option>
        </select>
        <select value={suspended} onChange={(e) => { setSuspended(e.target.value); setPage(1); }} className="input-field dark:bg-slate-950 dark:border-slate-700 dark:text-white">
          <option value="all">Status: Any</option>
          <option value="0">Active</option>
          <option value="1">Suspended</option>
        </select>
      </div>

      <div className="flex items-center justify-end gap-2 text-xs">
        <span className="text-slate-500">Sort by:</span>
        <select value={sort} onChange={(e) => setSort(e.target.value)} className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5">
          <option value="created_at">Joined Date</option>
          <option value="full_name">Name</option>
          <option value="email">Email</option>
          <option value="last_login_at">Last Login</option>
        </select>
        <button
          type="button"
          onClick={() => setOrder((o) => (o === 'asc' ? 'desc' : 'asc'))}
          className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 font-semibold cursor-pointer"
        >
          {order === 'asc' ? 'Asc' : 'Desc'}
        </button>
      </div>

      <DataTable
        rows={users}
        rowKey={(u) => u.id}
        loading={isLoading}
        error={error ? (error as Error).message : null}
        emptyText="No users match your filters."
        columns={[
          {
            key: 'user',
            header: 'User',
            render: (u) => (
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="h-8 w-8 rounded-full bg-slate-200 dark:bg-slate-800 flex items-center justify-center font-bold text-xs shrink-0 overflow-hidden">
                  {u.avatar_url ? (
                    <img src={u.avatar_url} alt={u.full_name} className="h-full w-full object-cover" />
                  ) : (
                    u.full_name?.charAt(0)?.toUpperCase() || 'U'
                  )}
                </div>
                <div className="min-w-0">
                  <Link to={`/admin/users/${u.id}`} className="font-bold text-slate-900 dark:text-white hover:underline block truncate">
                    {u.full_name}
                  </Link>
                  <p className="text-[11px] text-slate-500 truncate">{u.email}</p>
                </div>
              </div>
            ),
          },
          {
            key: 'role',
            header: 'Role',
            render: (u) => <StatusTag label={u.role} variant={u.role === 'admin' ? 'info' : 'neutral'} />,
          },
          {
            key: 'plan',
            header: 'Plan',
            render: (u) => (
              <select
                value={u.plan_id || 'plan_free'}
                onClick={(e) => e.stopPropagation()}
                onChange={(e) => planMut.mutate({ id: u.id, planId: e.target.value })}
                className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1 text-xs font-semibold"
              >
                {plans.map((p: any) => (
                  <option key={p.id} value={p.id}>{p.name}</option>
                ))}
              </select>
            ),
          },
          {
            key: 'status',
            header: 'Status',
            render: (u) => (
              <div className="flex flex-wrap items-center gap-1">
                {u.is_suspended ? (
                  <StatusTag label="Suspended" variant="danger" />
                ) : (
                  <StatusTag label="Active" variant="success" />
                )}
                {!u.is_verified && <StatusTag label="Unverified" variant="warning" />}
                {Number(u.open_complaints_count || 0) > 0 && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[10px] font-bold">
                    <AlertTriangle className="h-3 w-3" /> {u.open_complaints_count}
                  </span>
                )}
              </div>
            ),
          },
          {
            key: 'actions',
            header: 'Actions',
            render: (u) => (
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => navigate(`/admin/users/${u.id}`)}
                  className="p-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-blue-50 text-slate-700 dark:text-slate-200 cursor-pointer"
                  title="View user"
                >
                  <Eye className="h-3.5 w-3.5" />
                </button>
                {u.is_suspended ? (
                  <button
                    type="button"
                    onClick={() => activateMut.mutate(u.id)}
                    className="p-1.5 rounded-lg bg-emerald-50 text-emerald-700 hover:bg-emerald-100 cursor-pointer"
                    title="Activate user"
                  >
                    <UserCheck className="h-3.5 w-3.5" />
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => { setSuspendTarget(u); setSuspendReason(''); setSuspendDuration('7'); }}
                    className="p-1.5 rounded-lg bg-amber-50 text-amber-700 hover:bg-amber-100 cursor-pointer"
                    title="Suspend user"
                  >
                    <Ban className="h-3.5 w-3.5" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setDeleteTarget(u)}
                  className="p-1.5 rounded-lg bg-red-50 text-red-600 hover:bg-red-100 cursor-pointer"
                  title="Delete user"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ),
          },
        ]}
      />

      <Pagination
        page={data?.page || page}
        totalPages={data?.totalPages || 1}
        total={data?.total || 0}
        onPageChange={setPage}
      />

      {/* Create User Modal */}
      {createOpen && (
        <div className="fixed inset-0 z-[100] bg-slate-950/70 flex items-start sm:items-center justify-center ios-modal-overlay">
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 my-auto p-5 ios-modal-card space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100 dark:border-slate-800">
              <h3 className="font-bold text-base">Create User</h3>
              <button type="button" onClick={() => setCreateOpen(false)} className="p-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 cursor-pointer">
                <X className="h-4 w-4" />
              </button>
            </div>
            <form
              onSubmit={(e: FormEvent) => {
                e.preventDefault();
                createMut.mutate(createForm);
              }}
              className="space-y-3"
            >
              <input required placeholder="Full Name *" value={createForm.full_name} onChange={(e) => setCreateForm({ ...createForm, full_name: e.target.value })} className="input-field dark:bg-slate-950 dark:border-slate-700 dark:text-white" />
              <input type="email" required placeholder="Email *" value={createForm.email} onChange={(e) => setCreateForm({ ...createForm, email: e.target.value })} className="input-field dark:bg-slate-950 dark:border-slate-700 dark:text-white" />
              <input placeholder="Username (optional)" value={createForm.username} onChange={(e) => setCreateForm({ ...createForm, username: e.target.value })} className="input-field dark:bg-slate-950 dark:border-slate-700 dark:text-white" />
              <input placeholder="Mobile (optional)" value={createForm.mobile} onChange={(e) => setCreateForm({ ...createForm, mobile: e.target.value })} className="input-field dark:bg-slate-950 dark:border-slate-700 dark:text-white" />
              <input type="password" required minLength={6} placeholder="Password (min 6 chars) *" value={createForm.password} onChange={(e) => setCreateForm({ ...createForm, password: e.target.value })} className="input-field dark:bg-slate-950 dark:border-slate-700 dark:text-white" />
              <div className="grid grid-cols-2 gap-2">
                <select value={createForm.role} onChange={(e) => setCreateForm({ ...createForm, role: e.target.value })} className="input-field dark:bg-slate-950 dark:border-slate-700 dark:text-white">
                  <option value="user">User</option>
                  <option value="admin">Admin</option>
                </select>
                <select value={createForm.plan_id} onChange={(e) => setCreateForm({ ...createForm, plan_id: e.target.value })} className="input-field dark:bg-slate-950 dark:border-slate-700 dark:text-white">
                  {plans.map((p: any) => (
                    <option key={p.id} value={p.id}>{p.name}</option>
                  ))}
                </select>
              </div>
              <div className="flex gap-2 pt-1">
                <button type="button" onClick={() => setCreateOpen(false)} className="btn-secondary flex-1 py-2.5 text-xs cursor-pointer">Cancel</button>
                <button type="submit" disabled={createMut.isPending} className="btn-primary flex-1 py-2.5 text-xs cursor-pointer">
                  {createMut.isPending ? 'Creating...' : 'Create User'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Suspend Confirm Modal */}
      <ConfirmModal
        open={Boolean(suspendTarget)}
        title={`Suspend ${suspendTarget?.full_name || 'User'}`}
        description="This immediately blocks access, disconnects active sessions, and notifies the user by email."
        confirmLabel="Suspend User"
        loading={suspendMut.isPending}
        onCancel={() => setSuspendTarget(null)}
        onConfirm={() => {
          if (!suspendTarget) return;
          const until =
            suspendDuration === 'forever'
              ? null
              : new Date(Date.now() + Number(suspendDuration) * 86400_000).toISOString();
          suspendMut.mutate({
            id: suspendTarget.id,
            reason: suspendReason.trim() || 'Policy violation',
            until,
          });
        }}
      >
        <div className="space-y-3">
          <div>
            <label className="block text-xs font-semibold mb-1">Reason</label>
            <textarea
              rows={2}
              value={suspendReason}
              onChange={(e) => setSuspendReason(e.target.value)}
              placeholder="Explain why this account is being suspended..."
              className="input-field dark:bg-slate-950 dark:border-slate-700 dark:text-white"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">Duration</label>
            <select
              value={suspendDuration}
              onChange={(e) => setSuspendDuration(e.target.value as any)}
              className="input-field dark:bg-slate-950 dark:border-slate-700 dark:text-white"
            >
              <option value="7">7 days</option>
              <option value="30">30 days</option>
              <option value="forever">Until further notice</option>
            </select>
          </div>
        </div>
      </ConfirmModal>

      {/* Soft Delete Confirm Modal */}
      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Soft-Delete User"
        description={`This archives ${deleteTarget?.full_name} and frees their email. Type the user's email to confirm.`}
        confirmLabel="Delete User"
        requireTextMatch={deleteTarget?.email}
        requireTextLabel={`Type "${deleteTarget?.email}" to confirm deletion`}
        loading={deleteMut.isPending}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => {
          if (!deleteTarget) return;
          deleteMut.mutate({ id: deleteTarget.id, confirmEmail: deleteTarget.email });
        }}
      />
    </div>
  );
}
