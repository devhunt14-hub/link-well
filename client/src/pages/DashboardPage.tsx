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
  Camera,
} from 'lucide-react';
import { api } from '../lib/api';
import { useAuthStore } from '../store/authStore';
import { formatDateDMY, formatTime12h } from '../lib/dateFormat';

export function DashboardPage() {
  const user = useAuthStore((s) => s.user);
  const { data, isLoading } = useQuery({
    queryKey: ['dashboard'],
    queryFn: () => api<{ stats: any; sections: any }>('/dashboard'),
  });

  const stats = data?.stats || {};
  const sections = data?.sections || {};

  const statCards = [
    { label: 'Total Contacts', value: stats.totalContacts ?? 0, icon: Users, to: '/contacts' },
    { label: 'Total Leads', value: stats.totalLeads ?? 0, icon: TrendingUp, to: '/leads' },
    { label: 'Unlead Contacts', value: stats.unleadContacts ?? 0, icon: UserPlus, to: '/contacts' },
    { label: 'Customers', value: stats.totalCustomers ?? 0, icon: Briefcase, to: '/crm' },
    { label: 'Meetings', value: stats.upcomingMeetings ?? 0, icon: BellRing, to: '/meetings' },
    { label: "Today's Follow-ups", value: stats.todayFollowups ?? 0, icon: Clock, to: '/followups' },
    { label: 'Overdue', value: stats.overdueFollowups ?? 0, icon: AlertCircle, to: '/meetings?tab=overdue', warn: (stats.overdueFollowups ?? 0) > 0 },
    { label: 'Quotations', value: stats.totalQuotations ?? 0, icon: FileText, to: '/quotations' },
    { label: 'Sended Quotations', value: stats.sentQuotations ?? 0, icon: CheckCircle2, to: '/quotations' },
    { label: 'Invoices', value: stats.totalInvoices ?? 0, icon: Receipt, to: '/invoices' },
    { label: 'Sended Invoices', value: stats.sentInvoices ?? 0, icon: CheckCircle2, to: '/invoices' },
    { label: 'Pending Payments', value: `₹${Number(stats.pendingPayments || 0).toLocaleString()}`, icon: AlertCircle, to: '/invoices', warn: Number(stats.pendingPayments || 0) > 0 },
    { label: 'Received Payments', value: `₹${Number(stats.receivedPayments || 0).toLocaleString()}`, icon: CheckCircle2, to: '/invoices' },
    { label: 'Total Payments', value: `₹${Number(stats.totalPayments || 0).toLocaleString()}`, icon: Briefcase, to: '/invoices' },
    { label: 'Events', value: stats.totalEvents ?? 0, icon: CalendarDays, to: '/events' },
  ];

  const storyActions = [
    { label: 'Add Contact', to: '/contacts?add=1', icon: UserPlus, accent: true },
    { label: 'OCR Card', to: '/contacts?ocr=1', icon: Camera, accent: true },
    { label: 'Create Event', to: '/events?create=1', icon: CalendarPlus },
    { label: 'Scan QR', to: '/qr-scanner', icon: ScanLine },
    { label: 'My QR', to: '/my-qr', icon: QrCode },
    { label: 'Add Lead', to: '/leads?add=1', icon: TrendingUp },
    { label: 'Meeting', to: '/meetings?add=1', icon: BellRing },
    { label: 'Quotation', to: '/quotations?add=1', icon: FileText },
  ];

  return (
    <div className="space-y-5">
      {/* User Greeting Banner with icon-only action buttons */}
      <div className="rounded-2xl bg-blue-700 text-white p-5 flex items-center justify-between gap-4 shadow-sm">
        <div className="min-w-0">
          <p className="text-[11px] font-bold uppercase tracking-wider text-blue-100 truncate">
            {user?.username ? `@${user.username}` : 'Lead Note Member'} {user?.user_code ? `- ${user.user_code}` : ''}
          </p>
          <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight mt-0.5 break-words">
            Welcome, {user?.full_name || 'Founder'}
          </h1>
          <p className="text-xs text-blue-100 mt-0.5">Every Connection Counts. Every Opportunity Matters.</p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <Link
            to="/contacts?add=1"
            title="Add Contact"
            aria-label="Add Contact"
            className="h-10 w-10 rounded-xl bg-white text-blue-800 hover:bg-blue-50 flex items-center justify-center transition"
          >
            <UserPlus className="h-4.5 w-4.5" />
          </Link>
          <Link
            to="/contacts?ocr=1"
            title="OCR Card Scanner"
            aria-label="OCR Card Scanner"
            className="h-10 w-10 rounded-xl bg-white/15 hover:bg-white/25 text-white flex items-center justify-center transition"
          >
            <Camera className="h-4.5 w-4.5" />
          </Link>
          <Link
            to="/events?create=1"
            title="Create Event"
            aria-label="Create Event"
            className="h-10 w-10 rounded-xl bg-white/15 hover:bg-white/25 text-white flex items-center justify-center transition"
          >
            <CalendarPlus className="h-4.5 w-4.5" />
          </Link>
          <Link
            to="/my-qr"
            title="My QR"
            aria-label="My QR"
            className="h-10 w-10 rounded-xl bg-white/15 hover:bg-white/25 text-white flex items-center justify-center transition"
          >
            <QrCode className="h-4.5 w-4.5" />
          </Link>
        </div>
      </div>

      {/* Icon-only Quick Actions Strip (Recent Contacts removed from home strip) */}
      <div className="card p-3 ios-scroll-x">
        <div className="flex items-center justify-around sm:justify-start gap-3 sm:gap-5 min-w-max">
          {storyActions.map((qa) => {
            const Icon = qa.icon;
            return (
              <Link
                key={qa.label}
                to={qa.to}
                title={qa.label}
                aria-label={qa.label}
                className="flex flex-col items-center group"
              >
                <div className={qa.accent ? 'ig-ring' : 'p-[2px] rounded-full bg-slate-200 group-hover:bg-blue-400 transition'}>
                  <div className="h-12 w-12 rounded-full bg-white flex items-center justify-center border-2 border-white">
                    <Icon className="h-5 w-5 text-blue-700" />
                  </div>
                </div>
              </Link>
            );
          })}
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

      {/* Clickable Dashboard Section Cards */}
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

        <SectionCard title="Sended Invoices" to="/invoices" items={sections.sentInvoices} empty="No invoices sent yet" renderItem={(inv: any) => (
          <div key={inv.id} className="flex items-center justify-between py-2.5 gap-3">
            <div className="min-w-0">
              <p className="font-semibold text-[13.5px] text-slate-900 truncate">{inv.invoice_number}</p>
              <p className="text-xs text-slate-500 truncate">{inv.customer_name}</p>
            </div>
            <span className="text-xs font-bold text-blue-700 tabular-nums shrink-0">{inv.currency} {Number(inv.grand_total || 0).toLocaleString()}</span>
          </div>
        )} />

        <SectionCard title="Unlead Contacts" to="/contacts" items={sections.unleadContacts} empty="All contacts have requirements" renderItem={(c: any) => (
          <div key={c.id} className="flex items-center justify-between py-2.5 gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="h-8 w-8 rounded-full bg-slate-100 text-slate-700 text-xs font-bold flex items-center justify-center shrink-0">
                {c.full_name?.charAt(0)?.toUpperCase()}
              </div>
              <div className="min-w-0">
                <p className="font-semibold text-[13.5px] text-slate-900 truncate">{c.full_name}</p>
                <p className="text-xs text-slate-500 truncate">{c.business_name || c.phone || 'No requirement yet'}</p>
              </div>
            </div>
            <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 shrink-0">Not a Lead</span>
          </div>
        )} />

        <SectionCard title="Upcoming Meetings" to="/meetings" items={sections.upcomingMeetings} empty="No upcoming meetings" renderItem={(m: any) => (
          <div key={m.id} className="flex items-center justify-between py-2.5 gap-3">
            <div className="min-w-0">
              <p className="font-semibold text-[13.5px] text-slate-900 truncate">{m.contact_name}</p>
              <p className="text-xs text-slate-500 truncate">{m.purpose}</p>
            </div>
            <span className="text-xs font-semibold text-blue-700 tabular-nums shrink-0">{formatDateDMY(m.meeting_date)} | {formatTime12h(m.meeting_time)}</span>
          </div>
        )} />

        <SectionCard title="Today's Follow-ups" to="/followups" items={sections.todayFollowups} empty="No follow-ups due today" renderItem={(f: any) => (
          <div key={f.id} className="flex items-center justify-between py-2.5 gap-3">
            <div className="min-w-0">
              <p className="font-semibold text-[13.5px] text-slate-900 truncate">{f.contact_name}</p>
              <p className="text-xs text-slate-500 truncate">{f.purpose}</p>
            </div>
            <span className="text-xs font-medium text-amber-700 tabular-nums shrink-0">{formatDateDMY(f.followup_date)} | {formatTime12h(f.followup_time)}</span>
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
              <p className="font-semibold text-[13.5px] text-slate-900 truncate">{q.quotation_number} | {q.customer_name}</p>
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
    <Link to={to} className="card p-4 block hover:border-blue-300 transition">
      <div className="flex items-center justify-between mb-2">
        <h2 className="font-bold text-[15px] text-slate-900">{title}</h2>
        <span className="h-7 w-7 rounded-lg bg-blue-50 text-blue-700 flex items-center justify-center shrink-0" title={`Open ${title}`}>
          <Plus className="h-3.5 w-3.5" />
        </span>
      </div>
      {items.length === 0 ? (
        <p className="text-xs text-slate-500 py-6 text-center">{empty}</p>
      ) : (
        <div className="divide-y divide-slate-100">{items.map(renderItem)}</div>
      )}
    </Link>
  );
}
