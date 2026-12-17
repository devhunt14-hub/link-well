import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Shield } from 'lucide-react';
import { api } from '../lib/api';

export function AdminPage() {
  const queryClient = useQueryClient();

  const { data: overview } = useQuery({
    queryKey: ['admin-overview'],
    queryFn: () => api<any>('/admin/overview'),
  });

  const { data: usersData } = useQuery({
    queryKey: ['admin-users'],
    queryFn: () => api<{ users: any[] }>('/admin/users'),
  });

  const suspendMut = useMutation({
    mutationFn: ({ id, suspended }: { id: string; suspended: boolean }) =>
      api(`/admin/users/${id}/suspend`, { method: 'POST', body: JSON.stringify({ suspended }) }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-users'] });
      queryClient.invalidateQueries({ queryKey: ['admin-overview'] });
    },
  });

  const planMut = useMutation({
    mutationFn: ({ id, planId }: { id: string; planId: string }) =>
      api(`/admin/users/${id}/plan`, { method: 'POST', body: JSON.stringify({ planId }) }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['admin-users'] }),
  });

  const stats = overview?.stats || {};
  const users = usersData?.users || [];
  const plans = overview?.plans || [];

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-2.5">
        <Shield className="h-6 w-6 text-purple-700" />
        <div>
          <h1 className="text-2xl font-bold text-slate-900">SaaS Admin Panel</h1>
          <p className="text-sm text-slate-500">Platform metrics, user management, subscriptions & system health (private user records isolated)</p>
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <div className="card p-4">
          <p className="text-xs text-slate-500">Total Users</p>
          <p className="text-2xl font-extrabold">{stats.totalUsers ?? 0}</p>
        </div>
        <div className="card p-4">
          <p className="text-xs text-slate-500">Verified Users</p>
          <p className="text-2xl font-extrabold text-emerald-700">{stats.verifiedUsers ?? 0}</p>
        </div>
        <div className="card p-4">
          <p className="text-xs text-slate-500">Active Users</p>
          <p className="text-2xl font-extrabold text-purple-700">{stats.activeUsers ?? 0}</p>
        </div>
        <div className="card p-4">
          <p className="text-xs text-slate-500">System Memory</p>
          <p className="text-2xl font-extrabold">{overview?.system?.memoryMb ?? 0} MB</p>
        </div>
      </div>

      <div className="card overflow-x-auto">
        <table className="w-full text-sm text-left">
          <thead className="bg-slate-50 text-xs uppercase text-slate-500">
            <tr>
              <th className="p-3.5">User</th>
              <th className="p-3.5">Verified</th>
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
                <td className="p-3.5 text-xs">{u.is_verified ? 'Verified' : 'Unverified'}</td>
                <td className="p-3.5">
                  <select
                    value={u.plan_id || 'plan_free'}
                    onChange={(e) => planMut.mutate({ id: u.id, planId: e.target.value })}
                    className="text-xs rounded-lg border border-slate-200 px-2 py-1"
                  >
                    {plans.map((p: any) => (
                      <option key={p.id} value={p.id}>{p.name}</option>
                    ))}
                  </select>
                </td>
                <td className="p-3.5">
                  <span className={`px-2 py-0.5 rounded-full text-xs font-semibold ${u.is_suspended ? 'bg-red-100 text-red-700' : 'bg-emerald-100 text-emerald-700'}`}>
                    {u.is_suspended ? 'Suspended' : 'Active'}
                  </span>
                </td>
                <td className="p-3.5 text-right">
                  <button
                    type="button"
                    onClick={() => suspendMut.mutate({ id: u.id, suspended: !u.is_suspended })}
                    className="text-xs font-semibold text-purple-700 hover:underline cursor-pointer"
                  >
                    {u.is_suspended ? 'Reactivate' : 'Suspend'}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
