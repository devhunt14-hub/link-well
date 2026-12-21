import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, Ban, CheckCircle2, Trash2, X } from 'lucide-react';
import { api } from '../../lib/api';
import { DataTable } from '../../components/admin/DataTable';
import { Pagination } from '../../components/admin/Pagination';
import { StatusTag } from '../../components/admin/StatusTag';
import { ConfirmModal } from '../../components/admin/ConfirmModal';

export function AdminComplaints() {
  const [searchParams] = useSearchParams();
  const queryClient = useQueryClient();

  const [status, setStatus] = useState(searchParams.get('status') || 'all');
  const [reason, setReason] = useState('all');
  const [page, setPage] = useState(1);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [adminNote, setAdminNote] = useState('');
  const [suspendReason, setSuspendReason] = useState('');
  const [suspendDuration, setSuspendDuration] = useState<'7' | '30' | 'forever'>('7');
  const [deleteTarget, setDeleteTarget] = useState<{ id: string; email: string; name: string } | null>(null);

  const [toast, setToast] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const notify = (m: string) => {
    setErrorMsg('');
    setToast(m);
    window.setTimeout(() => setToast(''), 3500);
  };

  const { data, isLoading, error } = useQuery({
    queryKey: ['admin-complaints', status, reason, page],
    queryFn: () =>
      api<{ complaints: any[]; total: number; page: number; totalPages: number }>(
        `/admin/complaints?status=${encodeURIComponent(status)}&reason=${encodeURIComponent(reason)}&page=${page}&limit=20`
      ),
  });

  const { data: detailData } = useQuery({
    queryKey: ['admin-complaint-detail', selectedId],
    queryFn: () => api<{ complaint: any; previousComplaintsCount: number }>(`/admin/complaints/${selectedId}`),
    enabled: Boolean(selectedId),
  });

  const actionMut = useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: any }) =>
      api(`/admin/complaints/${id}`, { method: 'PATCH', body: JSON.stringify(payload) }),
    onSuccess: (_res, vars) => {
      queryClient.invalidateQueries({ queryKey: ['admin-complaints'] });
      queryClient.invalidateQueries({ queryKey: ['admin-complaint-detail', vars.id] });
      queryClient.invalidateQueries({ queryKey: ['admin-overview'] });
      setSuspendReason('');
      notify(`Complaint action completed (${vars.payload.action})`);
    },
    onError: (err: any) => setErrorMsg(err?.message || 'Could not update complaint'),
  });

  const deleteUserMut = useMutation({
    mutationFn: ({ id, confirmEmail }: { id: string; confirmEmail: string }) =>
      api(`/admin/users/${id}`, { method: 'DELETE', body: JSON.stringify({ confirmEmail }) }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-complaints'] });
      queryClient.invalidateQueries({ queryKey: ['admin-users'] });
      setDeleteTarget(null);
      setSelectedId(null);
      notify('User soft-deleted');
    },
    onError: (err: any) => {
      setDeleteTarget(null);
      setErrorMsg(err?.message || 'Could not delete user');
    },
  });

  const detail = detailData?.complaint;
  const prevCount = detailData?.previousComplaintsCount ?? 0;

  return (
    <div className="space-y-4">
      {toast && <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold">{toast}</div>}
      {errorMsg && <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-semibold">{errorMsg}</div>}

      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 flex flex-wrap gap-3">
        <select value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }} className="input-field sm:w-44 dark:bg-slate-950 dark:border-slate-700 dark:text-white">
          <option value="all">All Status</option>
          <option value="open">Open</option>
          <option value="under_review">Under Review</option>
          <option value="resolved">Resolved</option>
          <option value="dismissed">Dismissed</option>
        </select>
        <select value={reason} onChange={(e) => { setReason(e.target.value); setPage(1); }} className="input-field sm:w-44 dark:bg-slate-950 dark:border-slate-700 dark:text-white">
          <option value="all">All Reasons</option>
          <option value="violence">Violence / Abuse</option>
          <option value="spam">Spam</option>
          <option value="fake_profile">Fake Profile</option>
          <option value="harassment">Harassment</option>
          <option value="fraud">Fraud</option>
          <option value="other">Other</option>
        </select>
      </div>

      <DataTable
        rows={data?.complaints || []}
        rowKey={(c) => c.id}
        loading={isLoading}
        error={error ? (error as Error).message : null}
        emptyText="No complaints found."
        onRowClick={(c) => {
          setSelectedId(c.id);
          setAdminNote(c.admin_note || '');
          setSuspendReason('');
        }}
        columns={[
          { key: 'id', header: 'ID', render: (c) => <span className="font-mono text-[11px]">{String(c.id).slice(0, 8)}</span> },
          {
            key: 'reported',
            header: 'Reported User',
            render: (c) => (
              <div>
                <p className="font-bold">{c.reported_name || 'Unknown'}</p>
                <p className="text-[11px] text-slate-500">{c.reported_email}</p>
              </div>
            ),
          },
          {
            key: 'complainant',
            header: 'Complainant',
            render: (c) => (
              <div>
                <p className="font-semibold">{c.complainant_name || 'Unknown'}</p>
                <p className="text-[11px] text-slate-500">{c.complainant_email}</p>
              </div>
            ),
          },
          { key: 'reason', header: 'Reason', render: (c) => <StatusTag label={c.reason} variant="danger" /> },
          { key: 'created_at', header: 'Date', render: (c) => new Date(c.created_at).toLocaleDateString() },
          {
            key: 'status',
            header: 'Status',
            render: (c) => (
              <StatusTag
                label={c.status}
                variant={c.status === 'open' ? 'warning' : c.status === 'resolved' ? 'success' : 'neutral'}
              />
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

      {/* Detail Modal */}
      {selectedId && detail && (
        <div className="fixed inset-0 z-[100] bg-slate-950/70 flex items-start sm:items-center justify-center ios-modal-overlay">
          <div className="w-full max-w-lg rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 my-auto p-5 ios-modal-card space-y-4">
            <div className="flex items-start justify-between gap-2 pb-2 border-b border-slate-100 dark:border-slate-800">
              <div>
                <h3 className="font-bold text-base flex items-center gap-1.5">
                  <AlertTriangle className="h-4 w-4 text-amber-500" /> Complaint Detail
                </h3>
                <p className="text-[11px] text-slate-500 font-mono">ID: {detail.id}</p>
              </div>
              <button type="button" onClick={() => setSelectedId(null)} className="p-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 cursor-pointer">
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950">
                <p className="text-slate-500">Reported User</p>
                <Link to={`/admin/users/${detail.reported_user_id}`} className="font-bold text-blue-700 hover:underline">
                  {detail.reported_name}
                </Link>
                <p className="text-[11px] text-slate-500 mt-0.5">Previous complaints: <strong>{prevCount}</strong></p>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950">
                <p className="text-slate-500">Complainant</p>
                <p className="font-bold">{detail.complainant_name}</p>
                <p className="text-[11px] text-slate-500">{detail.complainant_email}</p>
              </div>
            </div>

            <div className="space-y-1.5 text-xs">
              <p className="font-bold">Reason: <StatusTag label={detail.reason} variant="danger" /></p>
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-200 whitespace-pre-wrap">
                {detail.description}
              </div>
              {detail.evidence_url && (
                <a href={detail.evidence_url} target="_blank" rel="noreferrer" className="text-blue-700 underline text-xs inline-block">
                  View Evidence Link
                </a>
              )}
            </div>

            <div>
              <label className="block text-xs font-semibold mb-1">Admin Note</label>
              <textarea
                rows={2}
                value={adminNote}
                onChange={(e) => setAdminNote(e.target.value)}
                placeholder="Internal review note or warning context..."
                className="input-field dark:bg-slate-950 dark:border-slate-700 dark:text-white"
              />
            </div>

            <div className="p-3 rounded-xl border border-amber-200 dark:border-amber-900 bg-amber-50/60 dark:bg-amber-950/30 space-y-2">
              <p className="text-xs font-bold text-amber-800 dark:text-amber-300">Suspend Reported User</p>
              <input
                value={suspendReason}
                onChange={(e) => setSuspendReason(e.target.value)}
                placeholder="Required suspension reason..."
                className="input-field text-xs dark:bg-slate-900 dark:border-slate-700 dark:text-white"
              />
              <div className="flex gap-2">
                <select
                  value={suspendDuration}
                  onChange={(e) => setSuspendDuration(e.target.value as any)}
                  className="input-field text-xs flex-1 dark:bg-slate-900 dark:border-slate-700 dark:text-white"
                >
                  <option value="7">7 days</option>
                  <option value="30">30 days</option>
                  <option value="forever">Until further notice</option>
                </select>
                <button
                  type="button"
                  disabled={!suspendReason.trim() || actionMut.isPending}
                  onClick={() =>
                    actionMut.mutate({
                      id: detail.id,
                      payload: {
                        action: 'suspend',
                        admin_note: adminNote,
                        reason: suspendReason.trim(),
                        durationDays: suspendDuration === 'forever' ? null : Number(suspendDuration),
                      },
                    })
                  }
                  className="px-3.5 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-40"
                >
                  <Ban className="h-3.5 w-3.5" /> Suspend
                </button>
              </div>
            </div>

            <div className="flex flex-wrap gap-2 pt-1">
              <button
                type="button"
                disabled={actionMut.isPending}
                onClick={() => actionMut.mutate({ id: detail.id, payload: { action: 'dismiss', admin_note: adminNote } })}
                className="btn-secondary flex-1 py-2 text-xs cursor-pointer dark:bg-slate-800 dark:border-slate-700 dark:text-slate-200"
              >
                Dismiss
              </button>
              <button
                type="button"
                disabled={actionMut.isPending}
                onClick={() => actionMut.mutate({ id: detail.id, payload: { action: 'warn', admin_note: adminNote } })}
                className="flex-1 py-2 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold inline-flex items-center justify-center gap-1 cursor-pointer"
              >
                <CheckCircle2 className="h-3.5 w-3.5" /> Warn User
              </button>
              <button
                type="button"
                onClick={() =>
                  setDeleteTarget({
                    id: detail.reported_user_id,
                    email: detail.reported_email,
                    name: detail.reported_name,
                  })
                }
                className="flex-1 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-semibold inline-flex items-center justify-center gap-1 cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" /> Delete User
              </button>
            </div>
          </div>
        </div>
      )}

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Soft-Delete Reported User"
        description="Note: Dismiss or resolve open complaints against this user first if deletion is blocked."
        confirmLabel="Delete User"
        requireTextMatch={deleteTarget?.email}
        loading={deleteUserMut.isPending}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => deleteTarget && deleteUserMut.mutate({ id: deleteTarget.id, confirmEmail: deleteTarget.email })}
      />
    </div>
  );
}
