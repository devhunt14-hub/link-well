import { Router, Request, Response } from 'express';
import * as XLSX from 'xlsx';
import { queryAll, queryOne } from '../db/client.js';
import { requireAuth } from '../middleware/auth.js';

const router = Router();

router.get('/', requireAuth, async (req: Request, res: Response) => {
  const userId = req.user!.id;
  const today = new Date().toISOString().slice(0, 10);

  const [
    contactsCnt,
    eventsCnt,
    leadsCnt,
    convertedLeadsCnt,
    customersCnt,
    upcomingMeetingsCnt,
    todayFollowupsCnt,
    overdueFollowupsCnt,
    allUserMeetings,
    quotationsCnt,
    acceptedQuotationsCnt,
    sentInAppQuotations,
    invoicesCnt,
    allInvoicesRows,
    recentInvoicesList,
    recentContacts,
    unleadContactsList,
    unleadContactsCnt,
    upcomingMeetings,
    todayFollowups,
    recentLeads,
    recentQuotations,
    recentActivities,
    upcomingReminders,
  ] = await Promise.all([
    queryOne<{ cnt: number }>(`SELECT COUNT(*) as cnt FROM contacts WHERE user_id = ?`, [userId]),
    queryOne<{ cnt: number }>(`SELECT COUNT(*) as cnt FROM networking_events WHERE user_id = ?`, [userId]),
    queryOne<{ cnt: number }>(`SELECT COUNT(*) as cnt FROM leads WHERE user_id = ?`, [userId]),
    queryOne<{ cnt: number }>(`SELECT COUNT(*) as cnt FROM leads WHERE user_id = ? AND status = 'won'`, [userId]),
    queryOne<{ cnt: number }>(`SELECT COUNT(*) as cnt FROM customers WHERE user_id = ?`, [userId]),
    queryOne<{ cnt: number }>(`SELECT COUNT(*) as cnt FROM meetings WHERE user_id = ? AND status IN ('upcoming', 'confirmed') AND meeting_date >= ?`, [userId, today]),
    queryOne<{ cnt: number }>(`SELECT COUNT(*) as cnt FROM followups WHERE user_id = ? AND status = 'pending' AND followup_date = ?`, [userId, today]),
    queryOne<{ cnt: number }>(`SELECT COUNT(*) as cnt FROM followups WHERE user_id = ? AND status = 'pending' AND followup_date < ?`, [userId, today]),
    queryAll<{ id: string; status: string; scheduled_at: string | null; meeting_date: string | null; meeting_time: string | null }>(
      `SELECT id, status, scheduled_at, meeting_date, meeting_time FROM meetings WHERE user_id = ?`,
      [userId]
    ),
    queryOne<{ cnt: number }>(`SELECT COUNT(*) as cnt FROM quotations WHERE user_id = ?`, [userId]),
    queryOne<{ cnt: number }>(`SELECT COUNT(*) as cnt FROM quotations WHERE user_id = ? AND status = 'accepted'`, [userId]),
    queryOne<{ cnt: number; total_val: number }>(
      `SELECT COUNT(*) as cnt, COALESCE(SUM(grand_total), 0) as total_val FROM quotations WHERE user_id = ? AND status IN ('sent', 'viewed', 'accepted', 'rejected')`,
      [userId]
    ),
    queryOne<{ cnt: number }>(`SELECT COUNT(*) as cnt FROM invoices WHERE user_id = ?`, [userId]),
    queryAll<{ grand_total: number; paid_amount: number; balance_due: number; status: string; sent_at?: string | null; response_status?: string | null }>(
      `SELECT grand_total, paid_amount, balance_due, status, sent_at, response_status FROM invoices WHERE user_id = ?`,
      [userId]
    ).catch(() =>
      queryAll<{ grand_total: number; paid_amount: number; balance_due: number; status: string }>(
        `SELECT grand_total, paid_amount, balance_due, status FROM invoices WHERE user_id = ?`,
        [userId]
      )
    ),
    queryAll(
      `SELECT * FROM invoices WHERE user_id = ? ORDER BY created_at DESC LIMIT 5`,
      [userId]
    ),
    queryAll(`SELECT * FROM contacts WHERE user_id = ? ORDER BY created_at DESC LIMIT 5`, [userId]),
    queryAll(
      `SELECT c.* FROM contacts c
       WHERE c.user_id = ?
         AND (c.business_requirements IS NULL OR TRIM(c.business_requirements) = '')
         AND (c.services_required IS NULL OR TRIM(c.services_required) = '')
         AND NOT EXISTS (SELECT 1 FROM leads l WHERE l.contact_id = c.id AND l.user_id = c.user_id)
       ORDER BY c.created_at DESC LIMIT 5`,
      [userId]
    ),
    queryOne<{ cnt: number }>(
      `SELECT COUNT(*) as cnt FROM contacts c
       WHERE c.user_id = ?
         AND (c.business_requirements IS NULL OR TRIM(c.business_requirements) = '')
         AND (c.services_required IS NULL OR TRIM(c.services_required) = '')
         AND NOT EXISTS (SELECT 1 FROM leads l WHERE l.contact_id = c.id AND l.user_id = c.user_id)`,
      [userId]
    ),
    queryAll(`SELECT * FROM meetings WHERE user_id = ? AND status IN ('upcoming', 'confirmed') AND meeting_date >= ? ORDER BY meeting_date ASC, meeting_time ASC LIMIT 5`, [userId, today]),
    queryAll(`SELECT * FROM followups WHERE user_id = ? AND status = 'pending' AND followup_date <= ? ORDER BY followup_date ASC LIMIT 5`, [userId, today]),
    queryAll(`SELECT * FROM leads WHERE user_id = ? ORDER BY created_at DESC LIMIT 5`, [userId]),
    queryAll(`SELECT * FROM quotations WHERE user_id = ? ORDER BY created_at DESC LIMIT 5`, [userId]),
    queryAll(`SELECT * FROM activity_logs WHERE user_id = ? ORDER BY created_at DESC LIMIT 8`, [userId]),
    queryAll(
      `SELECT mr.*, m.contact_name, m.purpose, m.meeting_date, m.meeting_time
       FROM meeting_reminders mr
       JOIN meetings m ON m.id = mr.meeting_id
       WHERE mr.user_id = ? AND mr.status = 'scheduled'
       ORDER BY mr.trigger_at ASC LIMIT 5`,
      [userId]
    ),
  ]);

  const nowMs = Date.now();
  const overdueMeetingsCount = allUserMeetings.filter((m) => {
    if (m.status === 'missed') return true;
    if (m.status === 'completed' || m.status === 'cancelled' || m.status === 'confirmed') return false;
    const raw = m.scheduled_at || (m.meeting_date ? `${m.meeting_date}T${m.meeting_time || '23:59'}:00` : '');
    if (!raw) return false;
    const ts = new Date(raw).getTime();
    return Number.isFinite(ts) && ts < nowMs;
  }).length;
  const overdueTotal = Number(overdueFollowupsCnt?.cnt ?? 0) + overdueMeetingsCount;
  const totalPayments = allInvoicesRows.reduce((s, i) => s + Number(i.grand_total || 0), 0);
  const receivedPayments = allInvoicesRows.reduce((s, i) => s + Number(i.paid_amount || 0), 0);
  const pendingPayments = allInvoicesRows.reduce((s, i) => s + Math.max(0, Number(i.balance_due || 0)), 0);
  const sentInvoicesCount = allInvoicesRows.filter(
    (i: any) => Boolean(i.sent_at) || ['sent', 'agreed', 'disagreed'].includes(String(i.response_status || ''))
  ).length;
  const sentInvoicesList = (recentInvoicesList || []).filter(
    (i: any) => Boolean(i.sent_at) || ['sent', 'agreed', 'disagreed'].includes(String(i.response_status || ''))
  );

  res.json({
    stats: {
      totalContacts: Number(contactsCnt?.cnt ?? 0),
      unleadContacts: Number(unleadContactsCnt?.cnt ?? 0),
      totalEvents: Number(eventsCnt?.cnt ?? 0),
      totalLeads: Number(leadsCnt?.cnt ?? 0),
      convertedLeads: Number(convertedLeadsCnt?.cnt ?? 0),
      totalCustomers: Number(customersCnt?.cnt ?? 0),
      upcomingMeetings: Number(upcomingMeetingsCnt?.cnt ?? 0),
      todayFollowups: Number(todayFollowupsCnt?.cnt ?? 0),
      overdueFollowups: overdueTotal,
      overdueMeetings: overdueMeetingsCount,
      totalQuotations: Number(quotationsCnt?.cnt ?? 0),
      acceptedQuotations: Number(acceptedQuotationsCnt?.cnt ?? 0),
      sentQuotations: Number(sentInAppQuotations?.cnt ?? 0),
      sentQuotationsValue: Number(sentInAppQuotations?.total_val ?? 0),
      totalInvoices: Number(invoicesCnt?.cnt ?? 0),
      sentInvoices: sentInvoicesCount,
      totalPayments,
      receivedPayments,
      pendingPayments,
    },
    sections: {
      recentContacts,
      unleadContacts: unleadContactsList,
      upcomingMeetings,
      todayFollowups,
      recentLeads,
      recentQuotations,
      sentInvoices: sentInvoicesList,
      recentActivities,
      upcomingReminders,
    },
  });
});

router.get('/analytics', requireAuth, async (req: Request, res: Response) => {
  const userId = req.user!.id;
  const [contacts, events, connections, leads, meetings, quotations, invoices] = await Promise.all([
    queryAll<any>(`SELECT id, event_name, category, created_at FROM contacts WHERE user_id = ?`, [userId]),
    queryAll<any>(`SELECT id, name, event_date FROM networking_events WHERE user_id = ?`, [userId]),
    queryAll<any>(`SELECT id, created_at FROM connections WHERE user_id = ?`, [userId]),
    queryAll<any>(`SELECT id, status, required_service, estimated_value, created_at FROM leads WHERE user_id = ?`, [userId]),
    queryAll<any>(`SELECT id, status, meeting_date FROM meetings WHERE user_id = ?`, [userId]),
    queryAll<any>(`SELECT id, status, grand_total, created_at FROM quotations WHERE user_id = ?`, [userId]),
    queryAll<any>(`SELECT id, status, grand_total, paid_amount, balance_due, due_date, created_at FROM invoices WHERE user_id = ?`, [userId]),
  ]);

  const wonLeads = leads.filter((l) => l.status === 'won');
  const lostLeads = leads.filter((l) => l.status === 'lost');
  const leadConversionRate = leads.length > 0 ? Math.round((wonLeads.length / leads.length) * 100) : 0;

  const serviceBreakdownMap = new Map<string, number>();
  for (const l of leads) {
    const svc = l.required_service || 'General';
    serviceBreakdownMap.set(svc, (serviceBreakdownMap.get(svc) || 0) + 1);
  }
  const serviceWiseLeads = Array.from(serviceBreakdownMap.entries()).map(([name, count]) => ({ name, count }));

  const eventContactsMap = new Map<string, number>();
  for (const c of contacts) {
    const ev = c.event_name || 'Direct / Unassigned';
    eventContactsMap.set(ev, (eventContactsMap.get(ev) || 0) + 1);
  }
  const contactsPerEvent = Array.from(eventContactsMap.entries()).map(([name, count]) => ({ name, count }));

  const acceptedQuotes = quotations.filter((q) => q.status === 'accepted');
  const rejectedQuotes = quotations.filter((q) => q.status === 'rejected');
  const totalQuotedValue = quotations.reduce((s, q) => s + Number(q.grand_total || 0), 0);
  const acceptedQuoteValue = acceptedQuotes.reduce((s, q) => s + Number(q.grand_total || 0), 0);

  const today = new Date().toISOString().slice(0, 10);
  const totalInvoiced = invoices.reduce((s, i) => s + Number(i.grand_total || 0), 0);
  const totalPaid = invoices.reduce((s, i) => s + Number(i.paid_amount || 0), 0);
  const outstandingAmount = invoices.reduce((s, i) => s + Number(i.balance_due || 0), 0);
  const overdueAmount = invoices
    .filter((i) => i.status !== 'paid' && i.status !== 'cancelled' && i.due_date < today)
    .reduce((s, i) => s + Number(i.balance_due || 0), 0);

  res.json({
    networking: {
      totalContacts: contacts.length,
      eventsAttended: events.length,
      connectionsCreated: connections.length,
      contactsPerEvent,
    },
    leads: {
      totalLeads: leads.length,
      wonLeads: wonLeads.length,
      lostLeads: lostLeads.length,
      conversionRate: leadConversionRate,
      serviceWiseLeads,
    },
    meetings: {
      totalMeetings: meetings.length,
      completedMeetings: meetings.filter((m) => m.status === 'completed').length,
      missedMeetings: meetings.filter((m) => m.status === 'missed').length,
      upcomingMeetings: meetings.filter((m) => ['upcoming', 'confirmed'].includes(m.status)).length,
    },
    quotations: {
      totalQuotations: quotations.length,
      acceptedQuotations: acceptedQuotes.length,
      rejectedQuotations: rejectedQuotes.length,
      totalQuotedValue,
      acceptedQuoteValue,
    },
    invoices: {
      totalInvoiced,
      totalPaid,
      outstandingAmount,
      overdueAmount,
    },
  });
});

router.get('/analytics/export', requireAuth, async (req: Request, res: Response) => {
  const userId = req.user!.id;
  const format = String(req.query.format || 'csv');
  const [leads, quotations, invoices] = await Promise.all([
    queryAll<Record<string, unknown>>(`SELECT lead_name, business_name, required_service, estimated_value, status, event_name, created_at FROM leads WHERE user_id = ?`, [userId]),
    queryAll<Record<string, unknown>>(`SELECT quotation_number, customer_name, grand_total, status, quotation_date FROM quotations WHERE user_id = ?`, [userId]),
    queryAll<Record<string, unknown>>(`SELECT invoice_number, customer_name, grand_total, paid_amount, balance_due, status, invoice_date FROM invoices WHERE user_id = ?`, [userId]),
  ]);

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(leads), 'Leads');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(quotations), 'Quotations');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(invoices), 'Invoices');

  if (format === 'xlsx') {
    const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', 'attachment; filename="linkwell-analytics-report.xlsx"');
    res.send(buf);
    return;
  }

  const csv = XLSX.utils.sheet_to_csv(XLSX.utils.json_to_sheet(leads));
  res.setHeader('Content-Type', 'text/csv');
  res.setHeader('Content-Disposition', 'attachment; filename="linkwell-analytics-report.csv"');
  res.send(csv);
});

export default router;
