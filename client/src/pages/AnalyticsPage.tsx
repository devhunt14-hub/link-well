import { useQuery } from '@tanstack/react-query';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from 'recharts';
import { Download } from 'lucide-react';
import { api } from '../lib/api';

export function AnalyticsPage() {
  const { data, isLoading } = useQuery({
    queryKey: ['analytics'],
    queryFn: () => api<any>('/dashboard/analytics'),
  });

  if (isLoading || !data) {
    return <div className="card p-8 text-center text-sm text-slate-500">Loading analytics...</div>;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Analytics & Reporting</h1>
          <p className="text-sm text-slate-500">Networking ROI, lead conversion, quotation & invoice performance</p>
        </div>
        <div className="flex gap-2">
          <a href="/api/dashboard/analytics/export?format=csv" className="px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white text-xs font-semibold inline-flex items-center gap-1.5">
            <Download className="h-4 w-4 text-purple-700" /> Export CSV
          </a>
          <a href="/api/dashboard/analytics/export?format=xlsx" className="btn-primary px-4 py-2.5 text-xs inline-flex items-center gap-1.5">
            <Download className="h-4 w-4" /> Export Excel
          </a>
        </div>
      </div>

      {/* Summary Grid */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="card p-5">
          <p className="text-xs text-slate-500">Lead Conversion Rate</p>
          <p className="text-2xl font-extrabold text-purple-700 mt-1">{data.leads.conversionRate}%</p>
          <p className="text-xs text-slate-500 mt-1">{data.leads.wonLeads} won / {data.leads.totalLeads} total</p>
        </div>
        <div className="card p-5">
          <p className="text-xs text-slate-500">Accepted Quote Value</p>
          <p className="text-2xl font-extrabold text-emerald-700 mt-1">₹{Number(data.quotations.acceptedQuoteValue || 0).toLocaleString()}</p>
          <p className="text-xs text-slate-500 mt-1">{data.quotations.acceptedQuotations} accepted quotes</p>
        </div>
        <div className="card p-5">
          <p className="text-xs text-slate-500">Total Collected (Invoices)</p>
          <p className="text-2xl font-extrabold text-slate-900 mt-1">₹{Number(data.invoices.totalPaid || 0).toLocaleString()}</p>
          <p className="text-xs text-slate-500 mt-1">Outstanding: ₹{Number(data.invoices.outstandingAmount || 0).toLocaleString()}</p>
        </div>
        <div className="card p-5">
          <p className="text-xs text-slate-500">Completed Meetings</p>
          <p className="text-2xl font-extrabold text-slate-900 mt-1">{data.meetings.completedMeetings}</p>
          <p className="text-xs text-slate-500 mt-1">{data.meetings.upcomingMeetings} upcoming</p>
        </div>
      </div>

      <div className="grid lg:grid-cols-2 gap-5">
        <div className="card p-5">
          <h2 className="font-bold text-base mb-4">Contacts Per Event</h2>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.networking.contactsPerEvent}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                <Tooltip />
                <Bar dataKey="count" fill="#6d28d9" radius={[8, 8, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="card p-5">
          <h2 className="font-bold text-base mb-4">Service-Wise Leads</h2>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.leads.serviceWiseLeads}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                <Tooltip />
                <Bar dataKey="count" fill="#7c3aed" radius={[8, 8, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>
    </div>
  );
}
