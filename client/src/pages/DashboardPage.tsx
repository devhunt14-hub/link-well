import { useState } from 'react';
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
  CalendarPlus,
  Share2,
} from 'lucide-react';
import { api } from '../lib/api';
import { shareApplication } from '../lib/share';
import { useAuthStore } from '../store/authStore';

export function DashboardPage() {
  const user = useAuthStore((s) => s.user);
  const [shareMsg, setShareMsg] = useState('');
  const { data, isLoading } = useQuery({
    queryKey: ['dashboard'],
    queryFn: () => api<{ stats: any; sections: any }>('/dashboard'),
  });

  const stats = data?.stats || {};
  const sections = data?.sections || {};

  const statCards = [
    { label: 'Total Contacts', value: stats.totalContacts ?? 0, icon: Users, to: '/contacts' },
    { label: 'Total Leads', value: stats.totalLeads ?? 0, icon: TrendingUp, to: '/leads' },
    { label: 'Converted', value: stats.convertedLeads ?? 0, icon: CheckCircle2, to: '/leads' },
    { label: 'Customers', value: stats.totalCustomers ?? 0, icon: Briefcase, to: '/crm' },
    { label: 'Meetings', value: stats.upcomingMeetings ?? 0, icon: BellRing, to: '/meetings' },
    { label: "Today's Follow-ups", value: stats.todayFollowups ?? 0, icon: Clock, to: '/followups' },
    { label: 'Overdue', value: stats.overdueFollowups ?? 0, icon: AlertCircle, to: '/followups', warn: (stats.overdueFollowups ?? 0) > 0 },
    { label: 'Quotations', value: stats.totalQuotations ?? 0, icon: FileText, to: '/quotations' },
    { label: 'Accepted Quotes', value: stats.acceptedQuotations ?? 0, icon: CheckCircle2, to: '/quotations' },
    { label: 'Invoices', value: stats.totalInvoices ?? 0, icon: Receipt, to: '/invoices' },
    { label: 'Events', value: stats.totalEvents ?? 0, icon: CalendarDays, to: '/events' },
  ];

  const storyActions = [
    { label: 'Add Contact', to: '/contacts?add=1', icon: UserPlus, accent: true },
    { label: 'Create Event', to: '/events?create=1', icon: CalendarPlus },
    { label: 'Scan QR', to: '/qr-scanner', icon: ScanLine },
    { label: 'My QR', to: '/my-qr', icon: QrCode },
    { label: 'Add Lead', to: '/leads?add=1', icon: TrendingUp },
    { label: 'Meeting', to: '/meetings?add=1', icon: BellRing },
    { label: 'Quotation', to: '/quotations?add=1', icon: FileText },
  ];

  return (
    <div className="space-y-5">
      {/* Unique Red-Blue-White User Greeting Banner */}
      <div className="rounded-2xl bg-blue-700 text-white p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-sm">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-wider text-blue-100">
            {user?.username ? `@${user.username}` : 'LinkWell Member'} {user?.user_code ? `• ${user.user_code}` : ''}
          </p>
          <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight mt-0.5 break-words">
            Welcome, {user?.full_name || 'Founder'}
          </h1>
          <p className="text-xs text-blue-100 mt-0.5">Every Connection Counts. Every Opportunity Matters.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <Link to="/contacts?add=1" className="px-3.5 py-2 rounded-xl bg-white text-blue-800 hover:bg-blue-50 text-xs font-bold inline-flex items-center gap-1.5">
            <UserPlus className="h-3.5 w-3.5" /> Add Contact
          </Link>
          <Link to="/events?create=1" className="px-3.5 py-2 rounded-xl bg-white/15 hover:bg-white/25 text-white text-xs font-bold inline-flex items-center gap-1.5">
            <CalendarPlus className="h-3.5 w-3.5" /> Create Event
          </Link>
          <Link to="/my-qr" className="px-3.5 py-2 rounded-xl bg-white/15 hover:bg-white/25 text-white text-xs font-bold inline-flex items-center gap-1.5">
            <QrCode className="h-3.5 w-3.5" /> My QR
          </Link>
          <button
            type="button"
            onClick={async () => {
              const res = await shareApplication();
              setShareMsg(res === 'copied' ? 'App invite link copied!' : 'Thanks for sharing LinkWell!');
              window.setTimeout(() => setShareMsg(''), 3000);
            }}
            className="px-3.5 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Share2 className="h-3.5 w-3.5" /> Share App
          </button>
        </div>
      </div>

      {shareMsg && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold animate-fade-up">
          {shareMsg}
        </div>
      )}

      {/* Instagram-style Stories / Quick Actions + Recent Contacts Strip */}
      <div className="card p-3.5 ios-scroll-x">
        <div className="flex items-center gap-4 min-w-max">
          {storyActions.map((qa) => {
            const Icon = qa.icon;
            return (
              <Link key={qa.label} to={qa.to} className="flex flex-col items-center gap-1.5 w-16 group">
                <div className={qa.accent ? 'ig-ring' : 'p-[2px] rounded-full bg-slate-200 group-hover:bg-blue-400 transition'}>
                  <div className="h-12 w-12 rounded-full bg-white flex items-center justify-center border-2 border-white">
                    <Icon className="h-5 w-5 text-blue-700" />
                  </div>
                </div>
                <span className="text-[11px] font-medium text-slate-700 truncate w-full text-center">{qa.label}</span>
              </Link>
            );
          })}

          {(sections.recentContacts || []).map((c: any) => (
            <Link key={c.id} to="/contacts" className="flex flex-col items-center gap-1.5 w-16 group">
              <div className="ig-ring">
                <div className="h-12 w-12 rounded-full bg-blue-50 text-blue-800 font-bold text-sm flex items-center justify-center border-2 border-white">
                  {c.full_name?.charAt(0)?.toUpperCase() || 'C'}
                </div>
              </div>
              <span className="text-[11px] font-medium text-slate-700 truncate w-full text-center">
                {c.full_name?.split(' ')[0]}
              </span>
            </Link>
          ))}
        </div>
      </div>

      {/* Compact Metrics Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6 gap-3">
        {statCards.map((s) => {
          const Icon = s.icon;
          return (
            <Link key={s.label} to={s.to} className="card p-3.5 hover:border-blue-300 transition">
              <div className="flex items-center justify-between mb-1.5">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 truncate">{s.label}</span>
                <Icon className={`h-3.5 w-3.5 shrink-0 ${s.warn ? 'text-red-600' : 'text-blue-700'}`} />
              </div>
              <p className={`text-xl font-bold tabular-nums ${s.warn ? 'text-red-600' : 'text-slate-900'}`}>
                {isLoading ? '—' : s.value}
              </p>
            </Link>
          );
        })}
      </div>

      {/* Dashboard Sections */}
      <div className="grid lg:grid-cols-2 gap-4">
        <SectionCard title="Recent Contacts" to="/contacts" items={sections.recentContacts} empty="No contacts yet" renderItem={(c: any) => (
          <div key={c.id} className="flex items-center justify-between py-2.5 gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="h-8 w-8 rounded-full bg-blue-100 text-blue-800 text-xs font-bold flex items-center justify-center shrink-0">
                {c.full_name?.charAt(0)?.toUpperCase()}
              </div>
              <div className="min-w-0">
                <p className="font-semibold text-[13.5px] text-slate-900 truncate">{c.full_name}</p>
                <p className="text-xs text-slate-500 truncate">{c.business_name || c.designation || c.category}</p>
              </div>
            </div>
            <span className="text-[11px] text-blue-700 font-semibold shrink-0">{c.event_name || c.source}</span>
          </div>
        )} />

        <SectionCard title="Upcoming Meetings" to="/meetings" items={sections.upcomingMeetings} empty="No upcoming meetings" renderItem={(m: any) => (
          <div key={m.id} className="flex items-center justify-between py-2.5 gap-3">
            <div className="min-w-0">
              <p className="font-semibold text-[13.5px] text-slate-900 truncate">{m.contact_name}</p>
              <p className="text-xs text-slate-500 truncate">{m.purpose}</p>
            </div>
            <span className="text-xs font-semibold text-blue-700 tabular-nums shrink-0">{m.meeting_date} • {m.meeting_time}</span>
          </div>
        )} />

        <SectionCard title="Today's Follow-ups" to="/followups" items={sections.todayFollowups} empty="No follow-ups due today" renderItem={(f: any) => (
          <div key={f.id} className="flex items-center justify-between py-2.5 gap-3">
            <div className="min-w-0">
              <p className="font-semibold text-[13.5px] text-slate-900 truncate">{f.contact_name}</p>
              <p className="text-xs text-slate-500 truncate">{f.purpose}</p>
            </div>
            <span className="text-xs font-medium text-amber-700 tabular-nums shrink-0">{f.followup_date} • {f.followup_time}</span>
          </div>
        )} />

        <SectionCard title="Recent Leads" to="/leads" items={sections.recentLeads} empty="No leads yet" renderItem={(l: any) => (
          <div key={l.id} className="flex items-center justify-between py-2.5 gap-3">
            <div className="min-w-0">
              <p className="font-semibold text-[13.5px] text-slate-900 truncate">{l.lead_name}</p>
              <p className="text-xs text-slate-500 truncate">{l.required_service || l.business_name}</p>
            </div>
            <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-blue-100 text-blue-800 uppercase shrink-0">
              {String(l.status).replace(/_/g, ' ')}
            </span>
          </div>
        )} />

        <SectionCard title="Recent Quotations" to="/quotations" items={sections.recentQuotations} empty="No quotations yet" renderItem={(q: any) => (
          <div key={q.id} className="flex items-center justify-between py-2.5 gap-3">
            <div className="min-w-0">
              <p className="font-semibold text-[13.5px] text-slate-900 truncate">{q.quotation_number} • {q.customer_name}</p>
              <p className="text-xs text-slate-500 tabular-nums">{q.currency} {q.grand_total}</p>
            </div>
            <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-700 uppercase shrink-0">{q.status}</span>
          </div>
        )} />

        <SectionCard title="Upcoming Alarm Reminders" to="/meetings" items={sections.upcomingReminders} empty="No scheduled reminders" renderItem={(r: any) => (
          <div key={r.id} className="flex items-center justify-between py-2.5 gap-3">
            <div className="min-w-0">
              <p className="font-semibold text-[13.5px] text-slate-900 truncate">{r.contact_name}</p>
              <p className="text-xs text-slate-500 truncate">{r.label} — {r.purpose}</p>
            </div>
            <span className="text-xs font-medium text-blue-700 tabular-nums shrink-0">{new Date(r.trigger_at).toLocaleString()}</span>
          </div>
        )} />
      </div>
    </div>
  );
}

function SectionCard({ title, to, items = [], empty, renderItem }: any) {
  return (
    <div className="card p-4">
      <div className="flex items-center justify-between mb-2">
        <h2 className="font-bold text-[15px] text-slate-900">{title}</h2>
        <Link to={to} className="text-xs font-semibold text-blue-700 hover:underline inline-flex items-center gap-1">
          View all <Plus className="h-3 w-3" />
        </Link>
      </div>
      {items.length === 0 ? (
        <p className="text-xs text-slate-500 py-6 text-center">{empty}</p>
      ) : (
        <div className="divide-y divide-slate-100">{items.map(renderItem)}</div>
      )}
    </div>
  );
}
