import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Search } from 'lucide-react';
import { api } from '../../lib/api';
import { DataTable } from '../../components/admin/DataTable';
import { Pagination } from '../../components/admin/Pagination';
import { StatusTag } from '../../components/admin/StatusTag';

export function AdminOrganizations() {
  const navigate = useNavigate();
  const [search, setSearch] = useState('');
  const [plan, setPlan] = useState('all');
  const [status, setStatus] = useState('all');
  const [page, setPage] = useState(1);

  const { data: overview } = useQuery({
    queryKey: ['admin-overview'],
    queryFn: () => api<any>('/admin/overview'),
  });

  const { data, isLoading, error } = useQuery({
    queryKey: ['admin-orgs', search, plan, status, page],
    queryFn: () =>
      api<{ organizations: any[]; total: number; page: number; totalPages: number }>(
        `/admin/organizations?search=${encodeURIComponent(search)}&plan=${encodeURIComponent(plan)}&status=${encodeURIComponent(status)}&page=${page}&limit=20`
      ),
  });

  const plans = overview?.plans || [];

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            value={search}
            onChange={(e) => { setSearch(e.target.value); setPage(1); }}
            placeholder="Search business name, owner, or email..."
            className="input-field pl-10 dark:bg-slate-950 dark:border-slate-700 dark:text-white"
          />
        </div>
        <select
          value={plan}
          onChange={(e) => { setPlan(e.target.value); setPage(1); }}
          className="input-field sm:w-44 dark:bg-slate-950 dark:border-slate-700 dark:text-white"
        >
          <option value="all">All Plans</option>
          {plans.map((p: any) => (
            <option key={p.id} value={p.id}>{p.name}</option>
          ))}
        </select>
        <select
          value={status}
          onChange={(e) => { setStatus(e.target.value); setPage(1); }}
          className="input-field sm:w-40 dark:bg-slate-950 dark:border-slate-700 dark:text-white"
        >
          <option value="all">All Status</option>
          <option value="active">Active</option>
          <option value="suspended">Suspended</option>
        </select>
      </div>

      <DataTable
        rows={data?.organizations || []}
        rowKey={(r) => r.id}
        loading={isLoading}
        error={error ? (error as Error).message : null}
        emptyText="No organizations found."
        onRowClick={(r) => navigate(`/admin/users/${r.user_id}`)}
        columns={[
          {
            key: 'business_name',
            header: 'Business Name',
            render: (r) => (
              <div>
                <p className="font-bold text-slate-900 dark:text-white">{r.business_name || 'Unnamed Business'}</p>
                {r.business_category && <p className="text-[11px] text-slate-500">{r.business_category}</p>}
              </div>
            ),
          },
          {
            key: 'owner',
            header: 'Owner',
            render: (r) => (
              <div>
                <p className="font-semibold">{r.owner_name}</p>
                <p className="text-[11px] text-slate-500">{r.owner_email}</p>
              </div>
            ),
          },
          {
            key: 'plan',
            header: 'Plan',
            render: (r) => <StatusTag label={r.plan_name || 'Free'} variant="info" />,
          },
          {
            key: 'contacts',
            header: 'Contacts',
            render: (r) => <span className="tabular-nums font-semibold">{r.contacts_count ?? 0}</span>,
          },
          {
            key: 'created_at',
            header: 'Created',
            render: (r) => <span>{new Date(r.created_at).toLocaleDateString()}</span>,
          },
          {
            key: 'status',
            header: 'Status',
            render: (r) =>
              r.is_suspended ? (
                <StatusTag label="Suspended" variant="danger" />
              ) : (
                <StatusTag label="Active" variant="success" />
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
    </div>
  );
}
