import { FormEvent, useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, CreditCard, Download, FileCheck2, Receipt, Trash2, X } from 'lucide-react';
import { api } from '../lib/api';
import { showOsNotification } from '../lib/pushNotifications';
import { ConfirmDeleteModal } from '../components/ConfirmDeleteModal';

export function InvoicesPage() {
  const queryClient = useQueryClient();
  const location = useLocation();
  const [toastMsg, setToastMsg] = useState('');
  const [payInvoice, setPayInvoice] = useState<any>(null);
  const [showAllInvoices, setShowAllInvoices] = useState(false);
  const [confirmDeleteInvoice, setConfirmDeleteInvoice] = useState<{ id: string; number: string } | null>(null);
  const [payForm, setPayForm] = useState({
    payment_date: new Date().toISOString().slice(0, 10),
    amount: 0,
    payment_method: 'UPI',
    transaction_ref: '',
  });

  const { data } = useQuery({
    queryKey: ['invoices'],
    queryFn: () => api<{ invoices: any[] }>('/invoices'),
  });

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

  const invoices = data?.invoices || [];

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Invoices & Payment Tracking</h1>
        <p className="text-sm text-slate-500">Track issued invoices, partial payments, and outstanding balances</p>
      </div>

      {toastMsg && (
        <div className="px-4 py-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-semibold flex items-center gap-2">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{toastMsg}</span>
        </div>
      )}

      <div className="space-y-3">
        {invoices.length === 0 ? (
          <div className="card p-10 text-center text-sm text-slate-500">
            No invoices yet. Convert an accepted Quotation into an Invoice from the Quotations module!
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
                <a
                  href={`/api/invoices/${inv.id}/pdf`}
                  target="_blank"
                  rel="noreferrer"
                  title="Download PDF"
                  aria-label="Download PDF"
                  className="h-9 w-9 rounded-xl bg-slate-100 text-slate-700 hover:bg-slate-200 inline-flex items-center justify-center transition-colors"
                >
                  <Download className="h-4 w-4" />
                </a>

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
