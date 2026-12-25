import { FormEvent, useEffect, useState } from 'react';
import { useLocation, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, CreditCard, Download, Eye, FileCheck2, MessageCircle, Receipt, Send, Share2, Trash2, X } from 'lucide-react';
import { api, getToken } from '../lib/api';
import { showOsNotification } from '../lib/pushNotifications';
import { QuotationDocumentView } from '../components/QuotationDocumentView';
import { ConfirmDeleteModal } from '../components/ConfirmDeleteModal';

export function InvoicesPage() {
  const queryClient = useQueryClient();
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const initialType = searchParams.get('type');
  const activeTab: 'all' | 'proforma' | 'invoice' =
    initialType === 'proforma' || initialType === 'invoice' ? initialType : 'all';
  const quotationIdFilter = searchParams.get('quotationId') || '';

  const [toastMsg, setToastMsg] = useState('');
  const [errMsg, setErrMsg] = useState('');
  const [previewInvoiceId, setPreviewInvoiceId] = useState<string | null>(null);
  const [payInvoice, setPayInvoice] = useState<any>(null);
  const [showAllInvoices, setShowAllInvoices] = useState(true);
  const [statusSlice, setStatusSlice] = useState<'all' | 'pending_payment' | 'agreed' | 'disagreed' | 'sent' | 'not_sent'>('all');
  const [confirmDeleteInvoice, setConfirmDeleteInvoice] = useState<{ id: string; number: string } | null>(null);
  const [payForm, setPayForm] = useState({
    payment_date: new Date().toISOString().slice(0, 10),
    amount: 0,
    payment_method: 'UPI',
    transaction_ref: '',
  });

  const setActiveTab = (tab: 'all' | 'proforma' | 'invoice') => {
    const next = new URLSearchParams(searchParams);
    if (tab === 'all') next.delete('type');
    else next.set('type', tab);
    setSearchParams(next, { replace: true });
  };

  const clearQuotationFilter = () => {
    const next = new URLSearchParams(searchParams);
    next.delete('quotationId');
    setSearchParams(next, { replace: true });
  };

  const { data } = useQuery({
    queryKey: ['invoices'],
    queryFn: () => api<{ invoices: any[] }>('/invoices'),
  });

  const { data: previewDetail } = useQuery({
    queryKey: ['invoice-detail', previewInvoiceId],
    queryFn: () => api<{ invoice: any; items: any[]; business: any; quotation: any }>(`/invoices/${previewInvoiceId}`),
    enabled: Boolean(previewInvoiceId),
  });

  const downloadInvoicePdf = async (id: string, invoiceNumber?: string) => {
    try {
      setErrMsg('');
      const token = getToken();
      const res = await fetch(`/api/invoices/${id}/pdf`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        credentials: 'include',
      });
      if (!res.ok) throw new Error('Could not download PDF');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `${invoiceNumber || 'invoice'}.pdf`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (err: any) {
      setErrMsg(err?.message || 'Failed to download PDF');
    }
  };

  const payMut = useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: any }) =>
      api(`/invoices/${id}/payments`, { method: 'POST', body: JSON.stringify(payload) }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['invoices'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      setPayInvoice(null);
    },
  });

  useEffect(() => {
    const incomingToast = (location.state as { toast?: string } | null)?.toast;
    if (incomingToast) {
      setToastMsg(incomingToast);
      window.history.replaceState({}, document.title);
      const t = window.setTimeout(() => setToastMsg(''), 4000);
      return () => window.clearTimeout(t);
    }
  }, [location.state]);

  const convertToInvoiceMut = useMutation({
    mutationFn: (id: string) => api<{ invoice: any }>(`/invoices/${id}/convert-to-invoice`, { method: 'POST' }),
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ['invoices'] });
      queryClient.invalidateQueries({ queryKey: ['quotations'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      const num = res?.invoice?.invoice_number;
      const msg = num ? `Invoice ${num} created!` : 'Invoice created!';
      setToastMsg(msg);
      void showOsNotification('Invoice Created', msg, '/invoices', {
        tag: `invoice-${res?.invoice?.id || Date.now()}`,
      });
      window.setTimeout(() => setToastMsg(''), 4000);
    },
  });

  const sendInvoiceMut = useMutation({
    mutationFn: (id: string) => api(`/invoices/${id}/send`, { method: 'POST' }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['invoices'] });
      setToastMsg('Marked as sent via app!');
      window.setTimeout(() => setToastMsg(''), 3000);
    },
  });

  const trackingMut = useMutation({
    mutationFn: ({ id, response_status }: { id: string; response_status: 'not_sent' | 'sent' | 'agreed' | 'disagreed' }) =>
      api(`/invoices/${id}/tracking`, { method: 'PATCH', body: JSON.stringify({ response_status }) }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['invoices'] });
    },
  });

  const deleteMut = useMutation({
    mutationFn: (id: string) => api(`/invoices/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      setConfirmDeleteInvoice(null);
      queryClient.invalidateQueries({ queryKey: ['invoices'] });
    },
  });

  const handleRecordPayment = (e: FormEvent) => {
    e.preventDefault();
    if (!payInvoice) return;
    payMut.mutate({ id: payInvoice.id, payload: { ...payForm, amount: Number(payForm.amount) } });
  };

  const allInvoices = data?.invoices || [];
  const quotationScoped = quotationIdFilter
    ? allInvoices.filter((inv) => inv.quotation_id === quotationIdFilter)
    : allInvoices;
  const proformaCount = quotationScoped.filter((inv) => (inv.document_type || 'invoice') === 'proforma').length;
  const invoiceCount = quotationScoped.filter((inv) => (inv.document_type || 'invoice') === 'invoice').length;
  const typeScoped =
    activeTab === 'all'
      ? quotationScoped
      : quotationScoped.filter((inv) => (inv.document_type || 'invoice') === activeTab);
  const invoices = typeScoped.filter((inv) => {
    const rStatus = inv.response_status || 'not_sent';
    if (statusSlice === 'pending_payment') return Number(inv.balance_due || 0) > 0 && inv.status !== 'paid';
    if (statusSlice === 'agreed') return rStatus === 'agreed';
    if (statusSlice === 'disagreed') return rStatus === 'disagreed';
    if (statusSlice === 'sent') return rStatus === 'sent';
    if (statusSlice === 'not_sent') return rStatus === 'not_sent';
    return true;
  });
  const filteredQuoteNumber = quotationIdFilter
    ? quotationScoped.find((inv) => inv.quotation_number)?.quotation_number || ''
    : '';

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">ProForma Invoices & Invoices</h1>
        <p className="text-sm text-slate-500">View all ProForma Invoices and Invoices, convert documents, and track payments</p>
      </div>

      {/* Tabs: All / ProForma Invoices / Invoices */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setActiveTab('all')}
          className={`px-3.5 py-2 rounded-xl text-xs font-bold cursor-pointer transition-colors ${
            activeTab === 'all'
              ? 'bg-blue-700 text-white shadow-sm'
              : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
          }`}
        >
          All ({quotationScoped.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('proforma')}
          className={`px-3.5 py-2 rounded-xl text-xs font-bold cursor-pointer transition-colors ${
            activeTab === 'proforma'
              ? 'bg-indigo-600 text-white shadow-sm'
              : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
          }`}
        >
          ProForma Invoices ({proformaCount})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('invoice')}
          className={`px-3.5 py-2 rounded-xl text-xs font-bold cursor-pointer transition-colors ${
            activeTab === 'invoice'
              ? 'bg-emerald-600 text-white shadow-sm'
              : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
          }`}
        >
          Invoices ({invoiceCount})
        </button>
        {quotationIdFilter && (
          <button
            type="button"
            onClick={clearQuotationFilter}
            className="px-3 py-1.5 rounded-xl text-xs font-semibold bg-amber-50 border border-amber-200 text-amber-800 hover:bg-amber-100 inline-flex items-center gap-1.5 cursor-pointer"
          >
            <span>Filtered: {filteredQuoteNumber || 'Quotation'}</span>
            <X className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      {/* Status / Payment Slice Chips */}
      <div className="flex flex-wrap items-center gap-2">
        {[
          { key: 'all', label: `All (${typeScoped.length})` },
          { key: 'pending_payment', label: `Pending Payments (${typeScoped.filter((i) => Number(i.balance_due || 0) > 0 && i.status !== 'paid').length})` },
          { key: 'not_sent', label: `Not Sent (${typeScoped.filter((i) => (i.response_status || 'not_sent') === 'not_sent').length})` },
          { key: 'sent', label: `Sent (${typeScoped.filter((i) => i.response_status === 'sent').length})` },
          { key: 'agreed', label: `Agreed (${typeScoped.filter((i) => i.response_status === 'agreed').length})` },
          { key: 'disagreed', label: `Disagreed (${typeScoped.filter((i) => i.response_status === 'disagreed').length})` },
        ].map((chip) => (
          <button
            key={chip.key}
            type="button"
            onClick={() => setStatusSlice(chip.key as any)}
            className={`px-3 py-1.5 rounded-xl text-xs font-semibold cursor-pointer transition-colors ${
              statusSlice === chip.key
                ? 'bg-slate-900 text-white'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            {chip.label}
          </button>
        ))}
      </div>

      {toastMsg && (
        <div className="px-4 py-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-semibold flex items-center gap-2">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{toastMsg}</span>
        </div>
      )}
      {errMsg && (
        <div className="px-4 py-2.5 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-semibold">
          {errMsg}
        </div>
      )}

      <div className="space-y-3">
        {invoices.length === 0 ? (
          <div className="card p-10 text-center text-sm text-slate-500">
            {activeTab === 'proforma'
              ? 'No ProForma Invoices yet. Convert a Quotation to a ProForma Invoice from the Quotations page!'
              : activeTab === 'invoice'
              ? 'No Invoices yet. Convert a Quotation or ProForma Invoice into an Invoice!'
              : 'No ProForma Invoices or Invoices yet. Convert a Quotation from the Quotations module!'}
          </div>
        ) : (
          (showAllInvoices ? invoices : invoices.slice(0, 3)).map((inv) => (
            <div key={inv.id} className="card p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <Receipt className="h-4 w-4 text-blue-700" />
                  <span className="font-bold text-base text-slate-900">{inv.invoice_number}</span>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                      (inv.document_type || 'invoice') === 'proforma'
                        ? 'bg-indigo-100 text-indigo-800'
                        : 'bg-slate-100 text-slate-700'
                    }`}
                  >
                    {(inv.document_type || 'invoice') === 'proforma' ? 'ProForma' : 'Invoice'}
                  </span>
                  {inv.quotation_number && (
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-blue-50 text-blue-700">
                      From {inv.quotation_number}
                    </span>
                  )}
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold uppercase ${
                      inv.status === 'paid'
                        ? 'bg-emerald-100 text-emerald-800'
                        : inv.status === 'partially_paid'
                        ? 'bg-amber-100 text-amber-800'
                        : 'bg-blue-100 text-blue-800'
                    }`}
                  >
                    {String(inv.status).replace(/_/g, ' ')}
                  </span>
                  {inv.hsn_code && (
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-slate-100 text-slate-700">
                      HSN: {inv.hsn_code}
                    </span>
                  )}
                </div>
                <p className="text-sm font-medium text-slate-700">{inv.customer_name}</p>
                <p className="text-xs text-slate-500">
                  Total: <strong>{inv.currency} {Number(inv.grand_total).toLocaleString()}</strong> | Paid: <strong className="text-emerald-700">{inv.currency} {Number(inv.paid_amount).toLocaleString()}</strong> | Balance Due: <strong className="text-red-600">{inv.currency} {Number(inv.balance_due).toLocaleString()}</strong>
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <select
                  value={inv.response_status || 'not_sent'}
                  onChange={(e) => trackingMut.mutate({ id: inv.id, response_status: e.target.value as any })}
                  aria-label="Tracking Status"
                  className="h-9 rounded-xl border border-slate-200 bg-slate-50 px-2.5 text-xs font-semibold text-slate-700 cursor-pointer"
                >
                  <option value="not_sent">Not Sent</option>
                  <option value="sent">Sent</option>
                  <option value="agreed">Agreed</option>
                  <option value="disagreed">Disagreed</option>
                </select>
                <button
                  type="button"
                  onClick={() => sendInvoiceMut.mutate(inv.id)}
                  title="Send via App"
                  aria-label="Send via App"
                  className="h-9 w-9 rounded-xl bg-blue-50 text-blue-700 hover:bg-blue-100 inline-flex items-center justify-center cursor-pointer transition-colors"
                >
                  <Send className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const label = (inv.document_type || 'invoice') === 'proforma' ? 'ProForma Invoice' : 'Invoice';
                    const text = `${label} ${inv.invoice_number} for ${inv.customer_name} — Total: ${inv.currency} ${Number(inv.grand_total).toLocaleString()}, Balance Due: ${inv.currency} ${Number(inv.balance_due).toLocaleString()}`;
                    if (navigator.share) {
                      void navigator.share({ title: `${label} ${inv.invoice_number}`, text }).catch(() => {});
                    } else {
                      navigator.clipboard.writeText(text).catch(() => {});
                      setToastMsg(`${label} details copied for sharing!`);
                      window.setTimeout(() => setToastMsg(''), 3000);
                    }
                  }}
                  title="Share"
                  aria-label="Share"
                  className="h-9 w-9 rounded-xl bg-slate-100 text-slate-700 hover:bg-slate-200 inline-flex items-center justify-center cursor-pointer transition-colors"
                >
                  <Share2 className="h-4 w-4" />
                </button>
                <a
                  href={`https://wa.me/${String(inv.phone || '').replace(/\D/g, '')}?text=${encodeURIComponent(
                    `Hi${inv.customer_name ? ` ${inv.customer_name}` : ''}, ${(inv.document_type || 'invoice') === 'proforma' ? 'ProForma Invoice' : 'Invoice'} ${inv.invoice_number} — Total: ${inv.currency} ${Number(inv.grand_total).toLocaleString()}, Balance Due: ${inv.currency} ${Number(inv.balance_due).toLocaleString()}.`
                  )}`}
                  target="_blank"
                  rel="noreferrer"
                  title="Share on WhatsApp"
                  aria-label="Share on WhatsApp"
                  className="h-9 w-9 rounded-xl bg-emerald-50 text-emerald-700 hover:bg-emerald-100 inline-flex items-center justify-center transition-colors"
                >
                  <MessageCircle className="h-4 w-4" />
                </a>
                <button
                  type="button"
                  onClick={() => setPreviewInvoiceId(inv.id)}
                  title="View Document"
                  aria-label="View Document"
                  className="h-9 w-9 rounded-xl bg-slate-100 text-slate-700 hover:bg-slate-200 inline-flex items-center justify-center cursor-pointer transition-colors"
                >
                  <Eye className="h-4 w-4" />
                </button>

                <button
                  type="button"
                  onClick={() => void downloadInvoicePdf(inv.id, inv.invoice_number)}
                  title="Download PDF"
                  aria-label="Download PDF"
                  className="h-9 w-9 rounded-xl bg-slate-100 text-slate-700 hover:bg-slate-200 inline-flex items-center justify-center cursor-pointer transition-colors"
                >
                  <Download className="h-4 w-4" />
                </button>

                {(inv.document_type || 'invoice') === 'proforma' && (
                  <button
                    type="button"
                    disabled={convertToInvoiceMut.isPending}
                    onClick={() => convertToInvoiceMut.mutate(inv.id)}
                    title="Convert ProForma to Invoice"
                    aria-label="Convert ProForma to Invoice"
                    className="h-9 w-9 rounded-xl bg-blue-700 text-white hover:bg-blue-800 inline-flex items-center justify-center cursor-pointer transition-colors disabled:opacity-60"
                  >
                    <FileCheck2 className="h-4 w-4" />
                  </button>
                )}

                {(inv.document_type || 'invoice') !== 'proforma' && Number(inv.balance_due) > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setPayInvoice(inv);
                      setPayForm({ ...payForm, amount: Number(inv.balance_due) });
                    }}
                    title="Record Payment"
                    aria-label="Record Payment"
                    className="h-9 w-9 rounded-xl bg-emerald-600 text-white hover:bg-emerald-700 inline-flex items-center justify-center cursor-pointer transition-colors"
                  >
                    <CreditCard className="h-4 w-4" />
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setConfirmDeleteInvoice({ id: inv.id, number: inv.invoice_number })}
                  title="Delete"
                  aria-label="Delete"
                  className="h-9 w-9 rounded-xl bg-slate-100 text-slate-400 hover:text-red-600 hover:bg-red-50 inline-flex items-center justify-center cursor-pointer transition-colors"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </div>
          ))
        )}
        {invoices.length > 3 && (
          <div className="pt-1 text-center">
            <button
              type="button"
              onClick={() => setShowAllInvoices((v) => !v)}
              className="px-5 py-2.5 rounded-xl bg-blue-50 hover:bg-blue-100 text-blue-700 text-xs font-semibold cursor-pointer"
            >
              {showAllInvoices ? 'Show Less' : `Show More (${invoices.length - 3} more)`}
            </button>
          </div>
        )}
      </div>

      {payInvoice && (
        <div className="fixed inset-0 z-[90] bg-slate-900/60 flex items-start sm:items-center justify-center ios-modal-overlay">
          <div className="w-full max-w-md bg-white rounded-2xl my-auto p-4 sm:p-6 ios-modal-card space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <h2 className="font-bold text-lg">Record Payment ({payInvoice.invoice_number})</h2>
              <button type="button" onClick={() => setPayInvoice(null)} className="p-1.5 rounded-lg bg-slate-100"><X className="h-4 w-4" /></button>
            </div>
            <form onSubmit={handleRecordPayment} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold mb-1">Payment Amount ({payInvoice.currency})</label>
                <input type="number" step="0.01" required min={0.01} max={Number(payInvoice.balance_due)} value={payForm.amount} onChange={(e) => setPayForm({ ...payForm, amount: Number(e.target.value) })} className="input-field" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold mb-1">Date</label>
                  <input type="date" required value={payForm.payment_date} onChange={(e) => setPayForm({ ...payForm, payment_date: e.target.value })} className="input-field" />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Method</label>
                  <select value={payForm.payment_method} onChange={(e) => setPayForm({ ...payForm, payment_method: e.target.value })} className="input-field">
                    <option>UPI</option>
                    <option>Bank Transfer</option>
                    <option>Card</option>
                    <option>Cash</option>
                    <option>Cheque</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Transaction Reference</label>
                <input value={payForm.transaction_ref} onChange={(e) => setPayForm({ ...payForm, transaction_ref: e.target.value })} className="input-field" placeholder="UTR / Ref No." />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setPayInvoice(null)} className="px-4 py-2 rounded-xl border text-sm">Cancel</button>
                <button type="submit" disabled={payMut.isPending} className="btn-primary px-5 py-2 text-sm cursor-pointer">Save Payment</button>
              </div>
            </form>
          </div>
        </div>
      )}
      {previewInvoiceId && (
        <div className="fixed inset-0 z-[90] bg-slate-900/60 flex items-start justify-center ios-modal-overlay overflow-y-auto">
          <div className="w-full max-w-3xl my-4 mx-auto space-y-3">
            <div className="flex items-center justify-between bg-white rounded-xl px-4 py-2.5 border border-slate-200">
              <p className="text-sm font-bold text-slate-800">
                {previewDetail?.invoice?.invoice_number || 'Document Preview'}
              </p>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void downloadInvoicePdf(previewInvoiceId, previewDetail?.invoice?.invoice_number)}
                  className="btn-primary px-3.5 py-2 text-xs inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Download className="h-3.5 w-3.5" /> Download PDF
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewInvoiceId(null)}
                  className="p-2 rounded-xl bg-white border border-slate-200 cursor-pointer"
                  title="Close"
                  aria-label="Close"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
            {!previewDetail ? (
              <div className="card p-8 text-center text-sm text-slate-500">Loading document...</div>
            ) : (
              (() => {
                const inv = previewDetail.invoice;
                const biz = previewDetail.business;
                const linkedQ = previewDetail.quotation;
                const isProforma = (inv.document_type || 'invoice') === 'proforma';
                const fromDetails =
                  inv.from_details ||
                  linkedQ?.from_details ||
                  [
                    biz?.business_name || linkedQ?.prepared_by,
                    biz?.address,
                    [biz?.business_phone, biz?.business_email].filter(Boolean).join(' | '),
                    biz?.gstin ? `GSTIN: ${biz.gstin}` : '',
                  ]
                    .filter(Boolean)
                    .join('\n');

                return (
                  <QuotationDocumentView
                    documentTitle={isProforma ? 'PRO FORMA INVOICE' : 'INVOICE'}
                    numberLabel={isProforma ? 'ProForma No.' : 'Invoice No.'}
                    issuedLabel="Issued Date"
                    validLabel="Due Date"
                    hsnCode={inv.hsn_code}
                    quotationNumber={inv.invoice_number}
                    issuedDate={inv.invoice_date}
                    validDate={inv.due_date}
                    fromDetails={fromDetails}
                    billToName={inv.customer_name}
                    billToBusiness={inv.business_name}
                    billToPhone={inv.phone}
                    billToEmail={inv.email}
                    billToAddress={inv.billing_address}
                    billToGstin={inv.customer_gstin}
                    currency={inv.currency}
                    gstMode={inv.gst_mode}
                    items={previewDetail.items || []}
                    subtotal={Number(inv.subtotal || 0)}
                    cgstAmount={Number(inv.cgst_amount || 0)}
                    sgstAmount={Number(inv.sgst_amount || 0)}
                    igstAmount={Number(inv.igst_amount || 0)}
                    discountAmount={Number(inv.discount_total || 0)}
                    additionalCharges={Number(inv.additional_charges || 0)}
                    grandTotal={Number(inv.grand_total || 0)}
                    termsAndConditions={linkedQ?.terms_and_conditions || inv.payment_terms}
                  />
                );
              })()
            )}
          </div>
        </div>
      )}
      <ConfirmDeleteModal
        open={Boolean(confirmDeleteInvoice)}
        title="Delete Invoice"
        itemName={confirmDeleteInvoice?.number}
        loading={deleteMut.isPending}
        onCancel={() => setConfirmDeleteInvoice(null)}
        onConfirm={() => confirmDeleteInvoice && deleteMut.mutate(confirmDeleteInvoice.id)}
      />
    </div>
  );
}
