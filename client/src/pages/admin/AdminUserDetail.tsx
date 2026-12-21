import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Ban, KeyRound, Trash2, UserCheck } from 'lucide-react';
import { api } from '../../lib/api';
import { StatusTag } from '../../components/admin/StatusTag';
import { ConfirmModal } from '../../components/admin/ConfirmModal';
import { DataTable } from '../../components/admin/DataTable';

type DetailTab = 'contacts' | 'leads' | 'meetings' | 'quotations' | 'invoices' | 'activity' | 'audit' | 'complaints';

export function AdminUserDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [tab, setTab] = useState<DetailTab>('contacts');
  const [toast, setToast] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [suspendOpen, setSuspendOpen] = useState(false);
  const [suspendReason, setSuspendReason] = useState('');
  const [suspendDuration, setSuspendDuration] = useState<'7' | '30' | 'forever'>('7');
  const [deleteOpen, setDeleteOpen] = useState(false);

  const notify = (m: string) => {
    setErrorMsg('');
    setToast(m);
    window.setTimeout(() => setToast(''), 3500);
  };

  const { data: overview } = useQuery({
    queryKey: ['admin-overview'],
    queryFn: () => api<any>('/admin/overview'),
  });

  const { data, isLoading, error } = useQuery({
    queryKey: ['admin-user-detail', id],
    queryFn: () => api<any>(`/admin/users/${id}`),
    enabled: Boolean(id),
  });

  const entityTab = ['contacts', 'leads', 'meetings', 'quotations', 'invoices'].includes(tab);
  const { data: recordsData, isLoading: recordsLoading } = useQuery({
    queryKey: ['admin-user-records', id, tab],
    queryFn: () => api<{ records: any[]; config: any }>(`/admin/records/${tab}?user_id=${id}&limit=100`),
    enabled: Boolean(id) && entityTab,
  });

  const resetPwMut = useMutation({
    mutationFn: () => api<{ message: string }>(`/admin/users/${id}/reset-password`, { method: 'POST' }),
    onSuccess: (res) => notify(res.message || 'Reset email sent'),
    onError: (err: any) => setErrorMsg(err?.message || 'Reset failed'),
  });

  const suspendMut = useMutation({
    mutationFn: ({ reason, until }: { reason: string; until: string | null }) =>
      api(`/admin/users/${id}/suspend`, { method: 'POST', body: JSON.stringify({ reason, until }) }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-user-detail', id] });
      queryClient.invalidateQueries({ queryKey: ['admin-users'] });
      setSuspendOpen(false);
      notify('User suspended');
    },
    onError: (err: any) => setErrorMsg(err?.message || 'Suspend failed'),
  });

  const activateMut = useMutation({
    mutationFn: () => api(`/admin/users/${id}/activate`, { method: 'POST' }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-user-detail', id] });
      queryClient.invalidateQueries({ queryKey: ['admin-users'] });
      notify('User activated');
    },
    onError: (err: any) => setErrorMsg(err?.message || 'Activate failed'),
  });

  const planMut = useMutation({
    mutationFn: (planId: string) => api(`/admin/users/${id}/plan`, { method: 'POST', body: JSON.stringify({ planId }) }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-user-detail', id] });
      notify('Plan updated');
    },
    onError: (err: any) => setErrorMsg(err?.message || 'Plan update failed'),
  });

  const deleteMut = useMutation({
    mutationFn: (confirmEmail: string) =>
      api(`/admin/users/${id}`, { method: 'DELETE', body: JSON.stringify({ confirmEmail }) }),
    onSuccess: () => {
      navigate('/admin/users');
    },
    onError: (err: any) => {
      setDeleteOpen(false);
      setErrorMsg(err?.message || 'Delete failed');
    },
  });

  if (isLoading) {
    return <div className="p-8 text-center text-sm text-slate-500">Loading user profile...</div>;
  }
  if (error || !data?.user) {
    return (
      <div className="rounded-2xl border border-red-200 bg-red-50 p-6 text-center text-sm text-red-700">
        {(error as Error)?.message || 'User not found.'}
      </div>
    );
  }

  const u = data.user;
  const up = data.userProfile;
  const bp = data.businessProfile;
  const usage = data.usage || {};
  const plans = overview?.plans || [];

  const tabs: { key: DetailTab; label: string }[] = [
    { key: 'contacts', label: `Contacts (${usage.contacts ?? 0})` },
    { key: 'leads', label: `Leads (${usage.leads ?? 0})` },
    { key: 'meetings', label: `Meetings (${usage.meetings ?? 0})` },
    { key: 'quotations', label: `Quotations (${usage.quotations ?? 0})` },
    { key: 'invoices', label: `Invoices (${usage.invoices ?? 0})` },
    { key: 'activity', label: 'Activity' },
    { key: 'audit', label: 'Admin Actions' },
    { key: 'complaints', label: `Complaints (${(data.complaints || []).length})` },
  ];

  return (
    <div className="space-y-5">
      <Link to="/admin/users" className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 dark:text-slate-400 hover:text-blue-700">
        <ArrowLeft className="h-4 w-4" /> Back to Users
      </Link>

      {toast && <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold">{toast}</div>}
      {errorMsg && <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-semibold">{errorMsg}</div>}

      {/* Header */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-4 min-w-0">
          <div className="h-14 w-14 rounded-2xl bg-slate-200 dark:bg-slate-800 flex items-center justify-center font-extrabold text-xl overflow-hidden shrink-0">
            {up?.avatar_url ? (
              <img src={up.avatar_url} alt={u.full_name} className="h-full w-full object-cover" />
            ) : (
              u.full_name?.charAt(0)?.toUpperCase() || 'U'
            )}
          </div>
          <div className="min-w-0">
            <h2 className="font-extrabold text-xl truncate">{u.full_name}</h2>
            <p className="text-xs text-slate-500 truncate">{u.email}</p>
            <div className="flex flex-wrap gap-1.5 mt-2">
              <StatusTag label={u.role} variant={u.role === 'admin' ? 'info' : 'neutral'} />
              {u.is_suspended ? <StatusTag label="Suspended" variant="danger" /> : <StatusTag label="Active" variant="success" />}
              {u.is_verified ? <StatusTag label="Verified" variant="success" /> : <StatusTag label="Unverified" variant="warning" />}
              {u.deleted_at && <StatusTag label="Deleted" variant="danger" />}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={resetPwMut.isPending}
            onClick={() => resetPwMut.mutate()}
            className="btn-secondary px-3 py-2 text-xs gap-1.5 cursor-pointer dark:bg-slate-800 dark:border-slate-700 dark:text-slate-200"
          >
            <KeyRound className="h-3.5 w-3.5" /> Reset Password
          </button>
          {u.is_suspended ? (
            <button
              type="button"
              onClick={() => activateMut.mutate()}
              className="px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <UserCheck className="h-3.5 w-3.5" /> Activate
            </button>
          ) : (
            <button
              type="button"
              onClick={() => { setSuspendReason(''); setSuspendDuration('7'); setSuspendOpen(true); }}
              className="px-3 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Ban className="h-3.5 w-3.5" /> Suspend
            </button>
          )}
          <select
            value={u.plan_id || 'plan_free'}
            onChange={(e) => planMut.mutate(e.target.value)}
            className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs font-semibold"
          >
            {plans.map((p: any) => (
              <option key={p.id} value={p.id}>{p.name}</option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => setDeleteOpen(true)}
            className="px-3 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Trash2 className="h-3.5 w-3.5" /> Delete
          </button>
        </div>
      </div>

      {/* Info Cards */}
      <div className="grid md:grid-cols-3 gap-4 text-xs">
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-2">
          <h3 className="font-bold text-sm">Profile Details</h3>
          <p><span className="text-slate-500">Mobile:</span> {u.mobile || '—'}</p>
          <p><span className="text-slate-500">Username:</span> @{u.username || '—'}</p>
          <p><span className="text-slate-500">User Code:</span> {u.user_code || '—'}</p>
          <p><span className="text-slate-500">Verified:</span> {u.is_verified ? 'Yes' : 'No'}</p>
          <p><span className="text-slate-500">Last Login:</span> {u.last_login_at ? new Date(u.last_login_at).toLocaleString() : '—'}</p>
          <p><span className="text-slate-500">Last Seen:</span> {u.last_seen_at ? new Date(u.last_seen_at).toLocaleString() : '—'}</p>
          <p><span className="text-slate-500">Joined:</span> {new Date(u.created_at).toLocaleDateString()}</p>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-2">
          <h3 className="font-bold text-sm">Business Profile</h3>
          <p><span className="text-slate-500">Business:</span> {bp?.business_name || '—'}</p>
          <p><span className="text-slate-500">Category:</span> {bp?.business_category || '—'}</p>
          <p><span className="text-slate-500">City:</span> {bp?.city || '—'}</p>
          <p><span className="text-slate-500">Website:</span> {bp?.website || '—'}</p>
          <p><span className="text-slate-500">GSTIN:</span> {bp?.gstin || '—'}</p>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-2">
          <h3 className="font-bold text-sm">Subscription &amp; Plan</h3>
          <p><span className="text-slate-500">Current Plan:</span> <strong>{u.plan_name || 'Free'}</strong></p>
          <p><span className="text-slate-500">Status:</span> {u.subscription_status || 'active'}</p>
          {u.is_suspended && (
            <div className="p-2.5 rounded-xl bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300 mt-2">
              <p className="font-bold">Suspended</p>
              <p>{u.suspended_reason || 'No reason provided'}</p>
              {u.suspended_until && <p>Until: {new Date(u.suspended_until).toLocaleString()}</p>}
            </div>
          )}
        </div>
      </div>

      {/* Usage Stats */}
      <div className="grid grid-cols-3 sm:grid-cols-5 lg:grid-cols-9 gap-2.5 text-center">
        {[
          ['Contacts', usage.contacts],
          ['Leads', usage.leads],
          ['Customers', usage.customers],
          ['Meetings', usage.meetings],
          ['Followups', usage.followups],
          ['Quotations', usage.quotations],
          ['Invoices', usage.invoices],
          ['Events', usage.events],
          ['QR Scans', usage.qrScans],
        ].map(([lbl, val]) => (
          <div key={String(lbl)} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3">
            <p className="text-lg font-extrabold tabular-nums">{val ?? 0}</p>
            <p className="text-[10px] font-semibold uppercase text-slate-500">{lbl}</p>
          </div>
        ))}
      </div>

      {/* Tabs */}
      <div className="ios-scroll-x">
        <div className="flex items-center gap-2 min-w-max">
          {tabs.map((t) => (
            <button
              key={t.key}
              type="button"
              onClick={() => setTab(t.key)}
              className={`px-3.5 py-2 rounded-xl text-xs font-semibold cursor-pointer ${
                tab === t.key
                  ? 'bg-blue-700 text-white'
                  : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {entityTab && (
        <DataTable
          rows={recordsData?.records || []}
          rowKey={(r) => r.id}
          loading={recordsLoading}
          emptyText={`No ${tab} records for this user.`}
          columns={[
            {
              key: 'title',
              header: 'Record',
              render: (r) => <span className="font-bold">{r[recordsData?.config?.titleCol || 'id'] || r.id}</span>,
            },
            {
              key: 'status',
              header: 'Status / Detail',
              render: (r) => <span>{r.status || r.business_name || r.purpose || '—'}</span>,
            },
            {
              key: 'created_at',
              header: 'Created',
              render: (r) => <span>{r.created_at ? new Date(r.created_at).toLocaleDateString() : '—'}</span>,
            },
          ]}
        />
      )}

      {tab === 'activity' && (
        <DataTable<any>
          rows={data.activityLogs || []}
          rowKey={(r) => r.id}
          emptyText="No user activity logged."
          columns={[
            { key: 'action', header: 'Action', render: (r) => <StatusTag label={r.action} variant="info" /> },
            { key: 'description', header: 'Description', render: (r) => r.description || '—' },
            { key: 'created_at', header: 'When', render: (r) => new Date(r.created_at).toLocaleString() },
          ]}
        />
      )}

      {tab === 'audit' && (
        <DataTable<any>
          rows={data.auditLogs || []}
          rowKey={(r) => r.id}
          emptyText="No admin actions recorded for this user."
          columns={[
            { key: 'action', header: 'Action', render: (r) => <StatusTag label={r.action} variant="warning" /> },
            { key: 'admin', header: 'Admin', render: (r) => r.admin_name || r.admin_username || 'Admin' },
            { key: 'details', header: 'Details', render: (r) => <span className="text-[11px] font-mono">{r.details || '—'}</span> },
            { key: 'created_at', header: 'When', render: (r) => new Date(r.created_at).toLocaleString() },
          ]}
        />
      )}

      {tab === 'complaints' && (
        <DataTable<any>
          rows={data.complaints || []}
          rowKey={(r) => r.id}
          emptyText="No complaints against this user."
          columns={[
            { key: 'reason', header: 'Reason', render: (r) => <StatusTag label={r.reason} variant="danger" /> },
            { key: 'complainant', header: 'Reported By', render: (r) => r.complainant_name || r.complainant_email || '—' },
            { key: 'description', header: 'Description', render: (r) => r.description },
            { key: 'status', header: 'Status', render: (r) => <StatusTag label={r.status} variant={r.status === 'open' ? 'warning' : 'neutral'} /> },
          ]}
        />
      )}

      <ConfirmModal
        open={suspendOpen}
        title={`Suspend ${u.full_name}`}
        description="Blocks login and disconnects active sockets immediately."
        confirmLabel="Suspend User"
        loading={suspendMut.isPending}
        onCancel={() => setSuspendOpen(false)}
        onConfirm={() => {
          const until =
            suspendDuration === 'forever'
              ? null
              : new Date(Date.now() + Number(suspendDuration) * 86400_000).toISOString();
          suspendMut.mutate({ reason: suspendReason.trim() || 'Policy violation', until });
        }}
      >
        <div className="space-y-3">
          <textarea rows={2} value={suspendReason} onChange={(e) => setSuspendReason(e.target.value)} placeholder="Suspension reason..." className="input-field dark:bg-slate-950 dark:border-slate-700 dark:text-white" />
          <select value={suspendDuration} onChange={(e) => setSuspendDuration(e.target.value as any)} className="input-field dark:bg-slate-950 dark:border-slate-700 dark:text-white">
            <option value="7">7 days</option>
            <option value="30">30 days</option>
            <option value="forever">Until further notice</option>
          </select>
        </div>
      </ConfirmModal>

      <ConfirmModal
        open={deleteOpen}
        title="Soft-Delete User"
        description={`Type "${u.email}" to confirm soft deletion.`}
        confirmLabel="Delete User"
        requireTextMatch={u.email}
        loading={deleteMut.isPending}
        onCancel={() => setDeleteOpen(false)}
        onConfirm={() => deleteMut.mutate(u.email)}
      />
    </div>
  );
}
