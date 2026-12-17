import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  Users,
  CalendarDays,
  TrendingUp,
  CheckCircle2,
  Briefcase,
  Clock,
  AlertCircle,
  FileText,
  Receipt,
  UserPlus,
  ScanLine,
  QrCode,
  Plus,
  BellRing,
} from 'lucide-react';
import { api } from '../lib/api';

export function DashboardPage() {
  const { data, isLoading } = useQuery({
    queryKey: ['dashboard'],
    queryFn: () => api<{ stats: any; sections: any }>('/dashboard'),
  });

  const stats = data?.stats || {};
  const sections = data?.sections || {};

  const statCards = [
    { label: 'Total Contacts', value: stats.totalContacts ?? 0, icon: Users, to: '/contacts' },
    { label: 'Total Events', value: stats.totalEvents ?? 0, icon: CalendarDays, to: '/events' },
    { label: 'Total Leads', value: stats.totalLeads ?? 0, icon: TrendingUp, to: '/leads' },
    { label: 'Converted Leads', value: stats.convertedLeads ?? 0, icon: CheckCircle2, to: '/leads' },
    { label: 'Total Customers', value: stats.totalCustomers ?? 0, icon: Briefcase, to: '/crm' },
    { label: 'Upcoming Meetings', value: stats.upcomingMeetings ?? 0, icon: BellRing, to: '/meetings' },
    { label: "Today's Follow-ups", value: stats.todayFollowups ?? 0, icon: Clock, to: '/followups' },
    { label: 'Overdue Follow-ups', value: stats.overdueFollowups ?? 0, icon: AlertCircle, to: '/followups', warn: (stats.overdueFollowups ?? 0) > 0 },
    { label: 'Total Quotations', value: stats.totalQuotations ?? 0, icon: FileText, to: '/quotations' },
    { label: 'Accepted Quotations', value: stats.acceptedQuotations ?? 0, icon: CheckCircle2, to: '/quotations' },
    { label: 'Total Invoices', value: stats.totalInvoices ?? 0, icon: Receipt, to: '/invoices' },
  ];

  const quickActions = [
    { label: 'Add Contact', to: '/contacts?add=1', icon: UserPlus },
    { label: 'Scan QR', to: '/qr-scanner', icon: ScanLine },
    { label: 'My QR Code', to: '/my-qr', icon: QrCode },
    { label: 'Add Lead', to: '/leads?add=1', icon: TrendingUp },
    { label: 'Schedule Meeting', to: '/meetings?add=1', icon: BellRing },
    { label: 'New Quotation', to: '/quotations?add=1', icon: FileText },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Dashboard</h1>
          <p className="text-sm text-slate-500">Every Connection Counts. Every Opportunity Matters.</p>
        </div>
      </div>

      {/* Quick Actions */}
      <div className="card p-4">
        <p className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-3">Quick Actions</p>
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5">
          {quickActions.map((qa) => {
            const Icon = qa.icon;
            return (
              <Link
                key={qa.label}
                to={qa.to}
                className="flex flex-col items-center justify-center gap-1.5 p-3 rounded-xl bg-purple-50 hover:bg-purple-100 text-purple-900 transition text-center"
              >
                <Icon className="h-5 w-5 text-purple-700" />
                <span className="text-xs font-semibold">{qa.label}</span>
              </Link>
            );
          })}
        </div>
      </div>

      {/* 11 Statistics */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6 gap-3.5">
        {statCards.map((s) => {
          const Icon = s.icon;
          return (
            <Link key={s.label} to={s.to} className="card p-4 hover:border-purple-300 transition">
              <div className="flex items-center justify-between mb-2">
                <Icon className={`h-4 w-4 ${s.warn ? 'text-red-600' : 'text-purple-700'}`} />
              </div>
              <p className={`text-2xl font-extrabold ${s.warn ? 'text-red-600' : 'text-slate-900'}`}>
                {isLoading ? '—' : s.value}
              </p>
              <p className="text-xs font-medium text-slate-500 mt-0.5">{s.label}</p>
            </Link>
          );
        })}
      </div>

      {/* Dashboard Sections */}
      <div className="grid lg:grid-cols-2 gap-5">
        <SectionCard title="Recent Contacts" to="/contacts" items={sections.recentContacts} empty="No contacts yet" renderItem={(c: any) => (
          <div key={c.id} className="flex items-center justify-between py-2.5">
            <div>
              <p className="font-semibold text-sm text-slate-900">{c.full_name}</p>
              <p className="text-xs text-slate-500">{c.business_name || c.designation || c.category}</p>
            </div>
            <span className="text-xs text-purple-700 font-medium">{c.event_name || c.source}</span>
          </div>
        )} />

        <SectionCard title="Upcoming Meetings" to="/meetings" items={sections.upcomingMeetings} empty="No upcoming meetings" renderItem={(m: any) => (
          <div key={m.id} className="flex items-center justify-between py-2.5">
            <div>
              <p className="font-semibold text-sm text-slate-900">{m.contact_name}</p>
              <p className="text-xs text-slate-500">{m.purpose}</p>
            </div>
            <span className="text-xs font-semibold text-purple-700">{m.meeting_date} • {m.meeting_time}</span>
          </div>
        )} />

        <SectionCard title="Today's Follow-ups" to="/followups" items={sections.todayFollowups} empty="No follow-ups due today" renderItem={(f: any) => (
          <div key={f.id} className="flex items-center justify-between py-2.5">
            <div>
              <p className="font-semibold text-sm text-slate-900">{f.contact_name}</p>
              <p className="text-xs text-slate-500">{f.purpose}</p>
            </div>
            <span className="text-xs font-medium text-amber-700">{f.followup_date} • {f.followup_time}</span>
          </div>
        )} />

        <SectionCard title="Recent Leads" to="/leads" items={sections.recentLeads} empty="No leads yet" renderItem={(l: any) => (
          <div key={l.id} className="flex items-center justify-between py-2.5">
            <div>
              <p className="font-semibold text-sm text-slate-900">{l.lead_name}</p>
              <p className="text-xs text-slate-500">{l.required_service || l.business_name}</p>
            </div>
            <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-purple-100 text-purple-800 uppercase">
              {String(l.status).replace(/_/g, ' ')}
            </span>
          </div>
        )} />

        <SectionCard title="Recent Quotations" to="/quotations" items={sections.recentQuotations} empty="No quotations yet" renderItem={(q: any) => (
          <div key={q.id} className="flex items-center justify-between py-2.5">
            <div>
              <p className="font-semibold text-sm text-slate-900">{q.quotation_number} • {q.customer_name}</p>
              <p className="text-xs text-slate-500">{q.currency} {q.grand_total}</p>
            </div>
            <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-slate-100 text-slate-700 uppercase">{q.status}</span>
          </div>
        )} />

        <SectionCard title="Upcoming Alarm Reminders" to="/meetings" items={sections.upcomingReminders} empty="No scheduled reminders" renderItem={(r: any) => (
          <div key={r.id} className="flex items-center justify-between py-2.5">
            <div>
              <p className="font-semibold text-sm text-slate-900">{r.contact_name}</p>
              <p className="text-xs text-slate-500">{r.label} — {r.purpose}</p>
            </div>
            <span className="text-xs font-medium text-purple-700">{new Date(r.trigger_at).toLocaleString()}</span>
          </div>
        )} />
      </div>

      {/* Recent Activities */}
      <div className="card p-5">
        <div className="flex items-center justify-between mb-3">
          <h2 className="font-bold text-base text-slate-900">Recent Activities</h2>
          <Link to="/analytics" className="text-xs font-semibold text-purple-700 hover:underline">View Analytics</Link>
        </div>
        {(sections.recentActivities || []).length === 0 ? (
          <p className="text-sm text-slate-500 py-4 text-center">No recent activities yet. Start by adding a contact or scanning a QR code!</p>
        ) : (
          <div className="divide-y divide-slate-100">
            {sections.recentActivities.map((a: any) => (
              <div key={a.id} className="py-2.5 flex items-center justify-between gap-3 text-sm">
                <span className="text-slate-700">{a.description}</span>
                <span className="text-xs text-slate-400 shrink-0">{new Date(a.created_at + 'Z').toLocaleDateString()}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function SectionCard({ title, to, items = [], empty, renderItem }: any) {
  return (
    <div className="card p-5">
      <div className="flex items-center justify-between mb-3">
        <h2 className="font-bold text-base text-slate-900">{title}</h2>
        <Link to={to} className="text-xs font-semibold text-purple-700 hover:underline flex items-center gap-1">
          View all <Plus className="h-3 w-3" />
        </Link>
      </div>
      {items.length === 0 ? (
        <p className="text-sm text-slate-500 py-6 text-center">{empty}</p>
      ) : (
        <div className="divide-y divide-slate-100">{items.map(renderItem)}</div>
      )}
    </div>
  );
}
