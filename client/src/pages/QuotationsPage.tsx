import { FormEvent, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Copy,
  Download,
  FileText,
  GitBranch,
  MessageCircle,
  Plus,
  Receipt,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import { api } from '../lib/api';

export function QuotationsPage() {
  const [searchParams] = useSearchParams();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [showBuilder, setShowBuilder] = useState(searchParams.get('add') === '1' || Boolean(searchParams.get('leadId')));
  const [showAllQuotes, setShowAllQuotes] = useState(false);

  const today = new Date().toISOString().slice(0, 10);
  const validDefault = new Date(Date.now() + 15 * 86400000).toISOString().slice(0, 10);

  const [form, setForm] = useState({
    customer_name: '',
    business_name: '',
    phone: '',
    email: '',
    billing_address: '',
    customer_gstin: '',
    quotation_date: today,
    valid_until: validDefault,
    currency: 'INR',
    gst_mode: 'cgst_sgst' as 'cgst_sgst' | 'igst' | 'none',
    overall_discount: 0,
    additional_charges: 0,
    payment_terms: 'Net 15 Days',
    terms_and_conditions: '1. 50% advance on confirmation.\n2. Balance upon delivery.',
    status: 'draft' as 'draft' | 'sent',
    items: [{ item_name: 'Website Development', description: '', quantity: 1, unit_price: 25000, discount_amount: 0, tax_rate: 18 }],
  });

  const { data: quotesData } = useQuery({
    queryKey: ['quotations'],
    queryFn: () => api<{ quotations: any[] }>('/quotations'),
  });

  const { data: statsData } = useQuery({
    queryKey: ['quotation-stats'],
    queryFn: () => api<any>('/quotations/stats'),
  });

  const { data: productsData } = useQuery({
    queryKey: ['products'],
    queryFn: () => api<{ products: any[] }>('/products'),
  });

  const createMut = useMutation({
    mutationFn: (payload: any) => api('/quotations', { method: 'POST', body: JSON.stringify(payload) }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['quotations'] });
      queryClient.invalidateQueries({ queryKey: ['quotation-stats'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      setShowBuilder(false);
    },
  });

  const reviseMut = useMutation({
    mutationFn: (id: string) => api(`/quotations/${id}/revise`, { method: 'POST', body: JSON.stringify({}) }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['quotations'] }),
  });

  const sendMut = useMutation({
    mutationFn: (id: string) => api(`/quotations/${id}/send`, { method: 'POST', body: JSON.stringify({ sendEmail: true }) }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['quotations'] });
      queryClient.invalidateQueries({ queryKey: ['quotation-stats'] });
    },
  });

  const convertToInvoiceMut = useMutation({
    mutationFn: (id: string) => api(`/invoices/from-quotation/${id}`, { method: 'POST' }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['invoices'] });
      navigate('/invoices');
    },
  });

  const deleteMut = useMutation({
    mutationFn: (id: string) => api(`/quotations/${id}`, { method: 'DELETE' }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['quotations'] }),
  });

  const addItemRow = () => {
    setForm((prev) => ({
      ...prev,
      items: [...prev.items, { item_name: '', description: '', quantity: 1, unit_price: 0, discount_amount: 0, tax_rate: 18 }],
    }));
  };

  const updateItem = (idx: number, patch: Record<string, any>) => {
    setForm((prev) => ({
      ...prev,
      items: prev.items.map((it, i) => (i === idx ? { ...it, ...patch } : it)),
    }));
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    createMut.mutate(form);
  };

  const quotations = quotesData?.quotations || [];
  const stats = statsData || {};

  // Live preview calculation
  const previewSubtotal = form.items.reduce((s, it) => s + it.quantity * it.unit_price, 0);
  const previewItemDisc = form.items.reduce((s, it) => s + (it.discount_amount || 0), 0);
  const previewTaxable = Math.max(0, previewSubtotal - previewItemDisc - (form.overall_discount || 0));
  const previewTax =
    form.gst_mode === 'none'
      ? 0
      : form.items.reduce((s, it) => s + ((Math.max(0, it.quantity * it.unit_price - (it.discount_amount || 0)) * it.tax_rate) / 100), 0);
  const previewGrandTotal = previewTaxable + previewTax + (form.additional_charges || 0);

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Quotations & GST Estimates</h1>
          <p className="text-sm text-slate-500">Generate itemized GST quotations, track revisions & convert to invoices</p>
        </div>
        <button type="button" onClick={() => setShowBuilder(true)} className="btn-primary px-4 py-2.5 text-xs inline-flex items-center gap-1.5 cursor-pointer">
          <Plus className="h-4 w-4" /> Create Quotation
        </button>
      </div>

      {/* Quotation Dashboard Stats */}
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-5 gap-3">
        <div className="card p-4">
          <p className="text-xs text-slate-500">Total Quotations</p>
          <p className="text-xl font-extrabold text-slate-900">{stats.total ?? 0}</p>
        </div>
        <div className="card p-4">
          <p className="text-xs text-slate-500">Accepted</p>
          <p className="text-xl font-extrabold text-emerald-700">{stats.accepted ?? 0}</p>
        </div>
        <div className="card p-4">
          <p className="text-xs text-slate-500">Conversion Rate</p>
          <p className="text-xl font-extrabold text-blue-700">{stats.conversionRate ?? 0}%</p>
        </div>
        <div className="card p-4">
          <p className="text-xs text-slate-500">Quoted Value</p>
          <p className="text-xl font-extrabold text-slate-900">₹{Number(stats.totalQuotedValue || 0).toLocaleString()}</p>
        </div>
        <div className="card p-4">
          <p className="text-xs text-slate-500">Accepted Value</p>
          <p className="text-xl font-extrabold text-emerald-700">₹{Number(stats.totalAcceptedValue || 0).toLocaleString()}</p>
        </div>
      </div>

      {/* Quotation List */}
      <div className="space-y-3">
        {quotations.length === 0 ? (
          <div className="card p-10 text-center text-sm text-slate-500">No quotations yet. Create your first GST quotation!</div>
        ) : (
          (showAllQuotes ? quotations : quotations.slice(0, 3)).map((q) => {
            const shareUrl = `${window.location.origin}/q/${q.share_token}`;
            const waText = encodeURIComponent(`Hi ${q.customer_name}, here is your quotation ${q.quotation_number} (${q.currency} ${q.grand_total}): ${shareUrl}`);
            return (
              <div key={q.id} className="card p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex items-center gap-2.5">
                    <FileText className="h-4 w-4 text-blue-700" />
                    <span className="font-bold text-base text-slate-900">{q.quotation_number}</span>
                    <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold uppercase bg-blue-100 text-blue-800">{q.status}</span>
                  </div>
                  <p className="text-sm font-medium text-slate-700">{q.customer_name} {q.business_name ? `• ${q.business_name}` : ''}</p>
                  <p className="text-xs text-slate-500">
                    Date: {q.quotation_date} • Valid Until: {q.valid_until} • Total: <strong className="text-slate-900">{q.currency} {Number(q.grand_total).toLocaleString()}</strong>
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <a
                    href={`/api/quotations/${q.id}/pdf`}
                    target="_blank"
                    rel="noreferrer"
                    className="px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 inline-flex items-center gap-1 hover:bg-slate-50"
                  >
                    <Download className="h-3.5 w-3.5" /> PDF
                  </a>

                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard.writeText(shareUrl);
                      alert('Shareable quotation link copied!');
                    }}
                    className="px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 inline-flex items-center gap-1 hover:bg-slate-50 cursor-pointer"
                  >
                    <Copy className="h-3.5 w-3.5" /> Copy Link
                  </button>

                  <a
                    href={`https://wa.me/${(q.phone || '').replace(/\D/g, '')}?text=${waText}`}
                    target="_blank"
                    rel="noreferrer"
                    className="px-3 py-2 rounded-xl bg-emerald-50 text-emerald-700 text-xs font-semibold inline-flex items-center gap-1"
                  >
                    <MessageCircle className="h-3.5 w-3.5" /> WhatsApp
                  </a>

                  {q.status === 'draft' && (
                    <button
                      type="button"
                      onClick={() => sendMut.mutate(q.id)}
                      className="px-3 py-2 rounded-xl bg-blue-50 text-blue-800 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Send className="h-3.5 w-3.5" /> Mark Sent
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => reviseMut.mutate(q.id)}
                    className="px-3 py-2 rounded-xl bg-amber-50 text-amber-800 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <GitBranch className="h-3.5 w-3.5" /> Revise
                  </button>

                  <button
                    type="button"
                    onClick={() => convertToInvoiceMut.mutate(q.id)}
                    className="btn-primary px-3.5 py-2 text-xs inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Receipt className="h-3.5 w-3.5" /> Convert to Invoice
                  </button>

                  <button type="button" onClick={() => deleteMut.mutate(q.id)} className="p-2 text-slate-400 hover:text-red-600">
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            );
          })
        )}
        {quotations.length > 3 && (
          <div className="pt-1 text-center">
            <button
              type="button"
              onClick={() => setShowAllQuotes((v) => !v)}
              className="px-5 py-2.5 rounded-xl bg-blue-50 hover:bg-blue-100 text-blue-700 text-xs font-semibold cursor-pointer"
            >
              {showAllQuotes ? 'Show Less' : `Show More (${quotations.length - 3} more)`}
            </button>
          </div>
        )}
      </div>

      {/* Create Quotation Modal */}
      {showBuilder && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4 overflow-y-auto">
          <div className="w-full max-w-4xl bg-white rounded-2xl p-6 max-h-[92vh] overflow-y-auto space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <h2 className="font-bold text-lg">Create GST Quotation</h2>
              <button type="button" onClick={() => setShowBuilder(false)} className="p-1.5 rounded-lg bg-slate-100"><X className="h-4 w-4" /></button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="grid sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold mb-1">Customer Name *</label>
                  <input required value={form.customer_name} onChange={(e) => setForm({ ...form, customer_name: e.target.value })} className="input-field" />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Business Name</label>
                  <input value={form.business_name} onChange={(e) => setForm({ ...form, business_name: e.target.value })} className="input-field" />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Customer GSTIN</label>
                  <input value={form.customer_gstin} onChange={(e) => setForm({ ...form, customer_gstin: e.target.value })} className="input-field" />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Phone</label>
                  <input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} className="input-field" />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Email</label>
                  <input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className="input-field" />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">GST Mode</label>
                  <select value={form.gst_mode} onChange={(e) => setForm({ ...form, gst_mode: e.target.value as any })} className="input-field">
                    <option value="cgst_sgst">CGST + SGST (Intra-State)</option>
                    <option value="igst">IGST (Inter-State)</option>
                    <option value="none">No Tax</option>
                  </select>
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <h3 className="font-bold text-sm">Quotation Items</h3>
                  <button type="button" onClick={addItemRow} className="text-xs font-semibold text-blue-700 hover:underline cursor-pointer">+ Add Row</button>
                </div>
                {form.items.map((it, idx) => (
                  <div key={idx} className="grid grid-cols-12 gap-2 items-center bg-slate-50 p-2.5 rounded-xl">
                    <div className="col-span-12 sm:col-span-4">
                      <select
                        onChange={(e) => {
                          const p = (productsData?.products || []).find((x) => x.id === e.target.value);
                          if (p) updateItem(idx, { item_name: p.name, unit_price: Number(p.default_price), tax_rate: Number(p.tax_rate) });
                        }}
                        className="input-field text-xs mb-1"
                        defaultValue=""
                      >
                        <option value="">Pick from Catalogue (optional)</option>
                        {(productsData?.products || []).map((p) => (
                          <option key={p.id} value={p.id}>{p.name}</option>
                        ))}
                      </select>
                      <input required value={it.item_name} onChange={(e) => updateItem(idx, { item_name: e.target.value })} placeholder="Item Name *" className="input-field text-xs" />
                    </div>
                    <div className="col-span-4 sm:col-span-2">
                      <label className="text-[10px] text-slate-500">Qty</label>
                      <input type="number" min={1} value={it.quantity} onChange={(e) => updateItem(idx, { quantity: Number(e.target.value) })} className="input-field text-xs" />
                    </div>
                    <div className="col-span-4 sm:col-span-2">
                      <label className="text-[10px] text-slate-500">Unit Price</label>
                      <input type="number" min={0} value={it.unit_price} onChange={(e) => updateItem(idx, { unit_price: Number(e.target.value) })} className="input-field text-xs" />
                    </div>
                    <div className="col-span-4 sm:col-span-2">
                      <label className="text-[10px] text-slate-500">Disc (₹)</label>
                      <input type="number" min={0} value={it.discount_amount} onChange={(e) => updateItem(idx, { discount_amount: Number(e.target.value) })} className="input-field text-xs" />
                    </div>
                    <div className="col-span-6 sm:col-span-2">
                      <label className="text-[10px] text-slate-500">GST %</label>
                      <input type="number" min={0} max={28} value={it.tax_rate} onChange={(e) => updateItem(idx, { tax_rate: Number(e.target.value) })} className="input-field text-xs" />
                    </div>
                  </div>
                ))}
              </div>

              <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 pt-3 border-t border-slate-200">
                <div className="text-sm space-y-1">
                  <p>Taxable: <strong>₹{previewTaxable.toLocaleString()}</strong></p>
                  <p className="text-lg font-extrabold text-blue-800">Estimated Total: ₹{Math.round(previewGrandTotal).toLocaleString()}</p>
                </div>
                <div className="flex gap-2">
                  <button type="button" onClick={() => setShowBuilder(false)} className="px-4 py-2.5 rounded-xl border text-sm font-semibold">Cancel</button>
                  <button type="submit" disabled={createMut.isPending} className="btn-primary px-6 py-2.5 text-sm cursor-pointer">
                    {createMut.isPending ? 'Creating...' : 'Save Quotation'}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
