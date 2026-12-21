import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  Ban,
  CalendarDays,
  CheckCircle2,
  Clock,
  FileText,
  Receipt,
  ShieldAlert,
  TrendingUp,
  UserCheck,
  Users,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { api } from '../../lib/api';
import { useSiteConfig } from '../../lib/siteConfig';
import { StatCard } from '../../components/admin/StatCard';
import { StatusTag } from '../../components/admin/StatusTag';

const PIE_COLORS = ['#1d4ed8', '#0ea5e9', '#10b981', '#f59e0b', '#ef4444', '#6366f1'];

export function AdminDashboard() {
  const siteConfig = useSiteConfig();
  const brand = siteConfig.primary_color || '#1d4ed8';

  const { data: overview, isLoading } = useQuery({
    queryKey: ['admin-overview'],
    queryFn: () => api<any>('/admin/overview'),
  });

  const { data: signupStats } = useQuery({
    queryKey: ['admin-signups-stats'],
    queryFn: () => api<{ series: { month: string; count: number }[] }>('/admin/stats/signups?months=12'),
  });

  const stats = overview?.stats || {};
  const usersByPlan = (overview?.usersByPlan || []) as { name: string; value: number }[];
  const activityTrend = (overview?.activityTrend || []) as { day: string; count: number }[];
  const recentSignups = (overview?.recentSignups || []) as any[];
  const recentAuditLogs = (overview?.recentAuditLogs || []) as any[];
  const signupsSeries = signupStats?.series || [];

  return (
    <div className="space-y-6">
      {/* Stat Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        <StatCard label="Total Users" value={stats.totalUsers ?? 0} icon={Users} loading={isLoading} />
        <StatCard label="Verified" value={stats.verifiedUsers ?? 0} icon={CheckCircle2} tone="success" loading={isLoading} />
        <StatCard label="Active" value={stats.activeUsers ?? 0} icon={UserCheck} tone="success" loading={isLoading} />
        <StatCard label="Suspended" value={stats.suspendedUsers ?? 0} icon={Ban} tone={(stats.suspendedUsers ?? 0) > 0 ? 'danger' : 'default'} loading={isLoading} />
        <StatCard label="Contacts" value={stats.totalContacts ?? 0} icon={Users} loading={isLoading} />
        <StatCard label="Leads" value={stats.totalLeads ?? 0} icon={TrendingUp} loading={isLoading} />
        <StatCard label="Quotations" value={stats.totalQuotations ?? 0} icon={FileText} loading={isLoading} />
        <StatCard label="Invoices" value={stats.totalInvoices ?? 0} icon={Receipt} loading={isLoading} />
        <StatCard label="Events" value={stats.totalEvents ?? 0} icon={CalendarDays} loading={isLoading} />
        <StatCard label="Open Complaints" value={stats.openComplaints ?? 0} icon={AlertTriangle} tone={(stats.openComplaints ?? 0) > 0 ? 'warning' : 'default'} loading={isLoading} />
      </div>

      {/* Charts */}
      <div className="grid lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
          <h2 className="font-bold text-sm">Signups per Month (Last 12 Months)</h2>
          <div className="h-60 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={signupsSeries}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="month" tick={{ fontSize: 11 }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                <Tooltip />
                <Bar dataKey="count" fill={brand} radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
          <h2 className="font-bold text-sm">Users by Plan</h2>
          {usersByPlan.length === 0 ? (
            <p className="text-xs text-slate-500 py-16 text-center">No plan data yet.</p>
          ) : (
            <div className="h-60 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={usersByPlan} dataKey="value" nameKey="name" innerRadius={48} outerRadius={80} paddingAngle={3}>
                    {usersByPlan.map((_entry, idx) => (
                      <Cell key={idx} fill={PIE_COLORS[idx % PIE_COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip />
                </PieChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>

      {/* Activity Trend + Needs Attention */}
      <div className="grid lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
          <h2 className="font-bold text-sm">Platform Activity Trend (14 Days)</h2>
          {activityTrend.length === 0 ? (
            <p className="text-xs text-slate-500 py-16 text-center">No recent activity logged.</p>
          ) : (
            <div className="h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={activityTrend}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="day" tick={{ fontSize: 11 }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Area type="monotone" dataKey="count" stroke={brand} fill={brand} fillOpacity={0.18} />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
          <h2 className="font-bold text-sm flex items-center gap-2">
            <ShieldAlert className="h-4 w-4 text-amber-500" /> Needs Attention
          </h2>
          <div className="space-y-2.5">
            <Link
              to="/admin/users?suspended=1"
              className="flex items-center justify-between p-3 rounded-xl bg-red-50 dark:bg-red-950/40 hover:opacity-90 transition"
            >
              <span className="text-xs font-semibold text-red-800 dark:text-red-300 flex items-center gap-2">
                <Ban className="h-4 w-4" /> Suspended Users
              </span>
              <span className="text-sm font-extrabold text-red-700 dark:text-red-300">{stats.suspendedUsers ?? 0}</span>
            </Link>
            <Link
              to="/admin/users?verified=0"
              className="flex items-center justify-between p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 hover:opacity-90 transition"
            >
              <span className="text-xs font-semibold text-amber-800 dark:text-amber-300 flex items-center gap-2">
                <Clock className="h-4 w-4" /> Unverified &gt; 7 Days
              </span>
              <span className="text-sm font-extrabold text-amber-700 dark:text-amber-300">{stats.unverifiedOld ?? 0}</span>
            </Link>
            <Link
              to="/admin/complaints?status=open"
              className="flex items-center justify-between p-3 rounded-xl bg-blue-50 dark:bg-blue-950/40 hover:opacity-90 transition"
            >
              <span className="text-xs font-semibold text-blue-800 dark:text-blue-300 flex items-center gap-2">
                <AlertTriangle className="h-4 w-4" /> Open Complaints
              </span>
              <span className="text-sm font-extrabold text-blue-700 dark:text-blue-300">{stats.openComplaints ?? 0}</span>
            </Link>
          </div>
        </div>
      </div>

      {/* Recent Signups + Recent Admin Actions */}
      <div className="grid lg:grid-cols-2 gap-4">
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-bold text-sm">Recent Signups</h2>
            <Link to="/admin/users" className="text-xs font-semibold text-blue-700 dark:text-blue-400 hover:underline">
              View all
            </Link>
          </div>
          {recentSignups.length === 0 ? (
            <p className="text-xs text-slate-500 py-6 text-center">No signups yet.</p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {recentSignups.map((u) => (
                <Link key={u.id} to={`/admin/users/${u.id}`} className="py-2.5 flex items-center justify-between gap-2 hover:bg-slate-50 dark:hover:bg-slate-800/40 px-2 -mx-2 rounded-lg transition">
                  <div className="min-w-0">
                    <p className="text-xs font-bold truncate">{u.full_name}</p>
                    <p className="text-[11px] text-slate-500 truncate">{u.email}</p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <StatusTag label={u.plan_name || 'Free'} variant="info" />
                    {u.is_suspended ? <StatusTag label="Suspended" variant="danger" /> : null}
                  </div>
                </Link>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
          <h2 className="font-bold text-sm">Recent Admin Actions</h2>
          {recentAuditLogs.length === 0 ? (
            <p className="text-xs text-slate-500 py-6 text-center">No admin actions recorded yet.</p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {recentAuditLogs.map((a) => (
                <div key={a.id} className="py-2.5 flex items-center justify-between gap-2 text-xs">
                  <div className="min-w-0">
                    <p className="font-semibold truncate">
                      {a.action}
                      {a.target_name ? ` — ${a.target_name}` : ''}
                    </p>
                    <p className="text-[11px] text-slate-500 truncate">
                      By {a.admin_name || a.admin_username || 'Admin'}
                    </p>
                  </div>
                  <span className="text-[11px] text-slate-400 shrink-0">
                    {new Date(a.created_at).toLocaleDateString()}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
