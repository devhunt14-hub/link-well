import { FormEvent, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Copy,
  Download,
  Eye,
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
import { QuotationDocumentView } from '../components/QuotationDocumentView';

export function QuotationsPage() {
  const [searchParams] = useSearchParams();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [showBuilder, setShowBuilder] = useState(searchParams.get('add') === '1' || Boolean(searchParams.get('leadId')));
  const [builderTab, setBuilderTab] = useState<'form' | 'preview'>('form');
  const [showAllQuotes, setShowAllQuotes] = useState(false);
  const [previewQuoteId, setPreviewQuoteId] = useState<string | null>(null);

  const [form, setForm] = useState({
    quotation_number: '',
    quotation_date: '',
    valid_until: '',
    from_details: '',
    customer_name: '',
    business_name: '',
    phone: '',
    email: '',
    billing_address: '',
    customer_gstin: '',
    currency: 'INR',
    gst_mode: 'cgst_sgst' as 'cgst_sgst' | 'igst' | 'none',
    overall_discount: 0,
    additional_charges: 0,
    payment_terms: '',
    terms_and_conditions: '',
    status: 'draft' as 'draft' | 'sent',
    items: [{ item_name: '', description: '', quantity: 1, unit_price: 0, discount_amount: 0, tax_rate: 0 }],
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

  const { data: previewDetail } = useQuery({
    queryKey: ['quotation-detail', previewQuoteId],
    queryFn: () => api<{ quotation: any; items: any[] }>(`/quotations/${previewQuoteId}`),
    enabled: Boolean(previewQuoteId),
  });

  const createMut = useMutation({
    mutationFn: (payload: any) => api('/quotations', { method: 'POST', body: JSON.stringify(payload) }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['quotations'] });
      queryClient.invalidateQueries({ queryKey: ['quotation-stats'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      setShowBuilder(false);
      setBuilderTab('form');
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
      items: [...prev.items, { item_name: '', description: '', quantity: 1, unit_price: 0, discount_amount: 0, tax_rate: 0 }],
    }));
  };

  const removeItemRow = (idx: number) => {
    setForm((prev) => ({
      ...prev,
      items: prev.items.length > 1 ? prev.items.filter((_, i) => i !== idx) : [{ item_name: '', description: '', quantity: 1, unit_price: 0, discount_amount: 0, tax_rate: 0 }],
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
  const previewSubtotal = form.items.reduce((s, it) => s + Number(it.quantity || 0) * Number(it.unit_price || 0), 0);
  const previewItemDisc = form.items.reduce((s, it) => s + Number(it.discount_amount || 0), 0);
  const totalDiscount = previewItemDisc + Number(form.overall_discount || 0);
  const previewTaxable = Math.max(0, previewSubtotal - totalDiscount);
  const previewTax =
    form.gst_mode === 'none'
      ? 0
      : form.items.reduce((s, it) => {
          const lineNet = Math.max(0, Number(it.quantity || 0) * Number(it.unit_price || 0) - Number(it.discount_amount || 0));
          return s + (lineNet * Number(it.tax_rate || 0)) / 100;
        }, 0);
  const previewCgst = form.gst_mode === 'cgst_sgst' ? previewTax / 2 : 0;
  const previewSgst = form.gst_mode === 'cgst_sgst' ? previewTax / 2 : 0;
  const previewIgst = form.gst_mode === 'igst' ? previewTax : 0;
  const previewGrandTotal = previewTaxable + previewTax + Number(form.additional_charges || 0);

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900">Quotations & GST Estimates</h1>
          <p className="text-xs sm:text-sm text-slate-500">Generate itemized quotations with optional fields, multi-page PDF & watermark</p>
        </div>
        <button
          type="button"
          onClick={() => {
            setBuilderTab('form');
            setShowBuilder(true);
          }}
          className="btn-primary px-4 py-2.5 text-xs inline-flex items-center gap-1.5 cursor-pointer self-start sm:self-auto"
        >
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
        <div className="card p-4 col-span-2 sm:col-span-1">
          <p className="text-xs text-slate-500">Accepted Value</p>
          <p className="text-xl font-extrabold text-emerald-700">₹{Number(stats.totalAcceptedValue || 0).toLocaleString()}</p>
        </div>
      </div>

      {/* Quotation List */}
      <div className="space-y-3">
        {quotations.length === 0 ? (
          <div className="card p-10 text-center text-sm text-slate-500">No quotations yet. Create your first quotation!</div>
        ) : (
          (showAllQuotes ? quotations : quotations.slice(0, 3)).map((q) => {
            const shareUrl = `${window.location.origin}/q/${q.share_token}`;
            const waText = encodeURIComponent(
              `Hi${q.customer_name ? ` ${q.customer_name}` : ''}, here is your quotation ${q.quotation_number} (${q.currency} ${q.grand_total}): ${shareUrl}`
            );
            return (
              <div key={q.id} className="card p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <FileText className="h-4 w-4 text-blue-700 shrink-0" />
                    <span className="font-bold text-base text-slate-900">{q.quotation_number}</span>
                    <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold uppercase bg-blue-100 text-blue-800">{q.status}</span>
                  </div>
                  {(q.customer_name || q.business_name) && (
                    <p className="text-sm font-medium text-slate-700 truncate">
                      {q.customer_name || ''} {q.business_name ? `• ${q.business_name}` : ''}
                    </p>
                  )}
                  <p className="text-xs text-slate-500">
                    {q.quotation_date ? `Issued: ${q.quotation_date} • ` : ''}
                    {q.valid_until ? `Valid: ${q.valid_until} • ` : ''}
                    Total: <strong className="text-slate-900">{q.currency} {Number(q.grand_total).toLocaleString()}</strong>
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setPreviewQuoteId(q.id)}
                    className="px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 inline-flex items-center gap-1 hover:bg-slate-50 cursor-pointer"
                  >
                    <Eye className="h-3.5 w-3.5" /> Preview
                  </button>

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

                  <button type="button" onClick={() => deleteMut.mutate(q.id)} className="p-2 text-slate-400 hover:text-red-600 cursor-pointer">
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

      {/* Create Quotation Modal (Mobile-Friendly Form + Live Format Preview) */}
      {showBuilder && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-2 sm:p-4 overflow-y-auto">
          <div className="w-full max-w-4xl bg-white rounded-2xl p-4 sm:p-6 max-h-[94vh] overflow-y-auto space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100">
              <div>
                <h2 className="font-bold text-base sm:text-lg text-slate-900">Create Quotation</h2>
                <p className="text-[11px] text-slate-500">All fields are optional — fill only what you need</p>
              </div>
              <div className="flex items-center gap-2">
                <div className="inline-flex rounded-xl bg-slate-100 p-1 text-xs font-semibold">
                  <button
                    type="button"
                    onClick={() => setBuilderTab('form')}
                    className={`px-3 py-1.5 rounded-lg cursor-pointer transition ${builderTab === 'form' ? 'bg-white text-blue-700 shadow-xs' : 'text-slate-600'}`}
                  >
                    Edit Data
                  </button>
                  <button
                    type="button"
                    onClick={() => setBuilderTab('preview')}
                    className={`px-3 py-1.5 rounded-lg cursor-pointer transition ${builderTab === 'preview' ? 'bg-white text-blue-700 shadow-xs' : 'text-slate-600'}`}
                  >
                    Live Preview
                  </button>
                </div>
                <button type="button" onClick={() => setShowBuilder(false)} className="p-1.5 rounded-lg bg-slate-100 cursor-pointer">
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {builderTab === 'preview' ? (
              <div className="space-y-4">
                <QuotationDocumentView
                  quotationNumber={form.quotation_number}
                  issuedDate={form.quotation_date}
                  validDate={form.valid_until}
                  fromDetails={form.from_details}
                  billToName={form.customer_name}
                  billToBusiness={form.business_name}
                  billToPhone={form.phone}
                  billToEmail={form.email}
                  billToAddress={form.billing_address}
                  billToGstin={form.customer_gstin}
                  currency={form.currency}
                  gstMode={form.gst_mode}
                  items={form.items}
                  subtotal={previewSubtotal}
                  cgstAmount={previewCgst}
                  sgstAmount={previewSgst}
                  igstAmount={previewIgst}
                  discountAmount={totalDiscount}
                  additionalCharges={form.additional_charges}
                  grandTotal={previewGrandTotal}
                  termsAndConditions={form.terms_and_conditions}
                />
                <div className="flex flex-wrap justify-end gap-2 pt-2">
                  <button type="button" onClick={() => setBuilderTab('form')} className="px-4 py-2.5 rounded-xl border text-xs font-semibold cursor-pointer">
                    Back to Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => createMut.mutate(form)}
                    disabled={createMut.isPending}
                    className="btn-primary px-6 py-2.5 text-xs cursor-pointer"
                  >
                    {createMut.isPending ? 'Saving...' : 'Save Quotation'}
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="space-y-4">
                {/* Header Meta Fields */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-semibold mb-1 text-slate-700">Quotation No. (optional)</label>
                    <input
                      value={form.quotation_number}
                      onChange={(e) => setForm({ ...form, quotation_number: e.target.value })}
                      placeholder="Auto-generated if blank"
                      className="input-field"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold mb-1 text-slate-700">Issued Date (optional)</label>
                    <input
                      type="date"
                      value={form.quotation_date}
                      onChange={(e) => setForm({ ...form, quotation_date: e.target.value })}
                      className="input-field"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold mb-1 text-slate-700">Valid Date (optional)</label>
                    <input
                      type="date"
                      value={form.valid_until}
                      onChange={(e) => setForm({ ...form, valid_until: e.target.value })}
                      className="input-field"
                    />
                  </div>
                </div>

                {/* FROM & BILL TO */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/50 space-y-2">
                    <p className="text-xs font-bold text-blue-700 uppercase">FROM (Optional)</p>
                    <textarea
                      rows={4}
                      value={form.from_details}
                      onChange={(e) => setForm({ ...form, from_details: e.target.value })}
                      placeholder="Your name / company, address, phone, email, GSTIN..."
                      className="input-field bg-white text-xs"
                    />
                  </div>

                  <div className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/50 space-y-2">
                    <p className="text-xs font-bold text-blue-700 uppercase">BILL TO (Optional)</p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <input
                        value={form.customer_name}
                        onChange={(e) => setForm({ ...form, customer_name: e.target.value })}
                        placeholder="Client / Customer Name"
                        className="input-field bg-white text-xs"
                      />
                      <input
                        value={form.business_name}
                        onChange={(e) => setForm({ ...form, business_name: e.target.value })}
                        placeholder="Business Name"
                        className="input-field bg-white text-xs"
                      />
                      <input
                        value={form.phone}
                        onChange={(e) => setForm({ ...form, phone: e.target.value })}
                        placeholder="Phone"
                        className="input-field bg-white text-xs"
                      />
                      <input
                        type="email"
                        value={form.email}
                        onChange={(e) => setForm({ ...form, email: e.target.value })}
                        placeholder="Email"
                        className="input-field bg-white text-xs"
                      />
                      <input
                        value={form.billing_address}
                        onChange={(e) => setForm({ ...form, billing_address: e.target.value })}
                        placeholder="Address"
                        className="input-field bg-white text-xs sm:col-span-2"
                      />
                      <input
                        value={form.customer_gstin}
                        onChange={(e) => setForm({ ...form, customer_gstin: e.target.value })}
                        placeholder="GSTIN"
                        className="input-field bg-white text-xs sm:col-span-2"
                      />
                    </div>
                  </div>
                </div>

                {/* Line Items */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <h3 className="font-bold text-sm text-slate-900">Line Items (Optional)</h3>
                    <button type="button" onClick={addItemRow} className="text-xs font-semibold text-blue-700 hover:underline cursor-pointer">
                      + Add Row
                    </button>
                  </div>
                  {form.items.map((it, idx) => (
                    <div key={idx} className="grid grid-cols-12 gap-2 items-start bg-slate-50 p-3 rounded-xl border border-slate-100">
                      <div className="col-span-12 sm:col-span-4 space-y-1.5">
                        <select
                          onChange={(e) => {
                            const p = (productsData?.products || []).find((x) => x.id === e.target.value);
                            if (p) updateItem(idx, { item_name: p.name, unit_price: Number(p.default_price), tax_rate: Number(p.tax_rate) });
                          }}
                          className="input-field text-xs"
                          defaultValue=""
                        >
                          <option value="">Pick from Catalogue (optional)</option>
                          {(productsData?.products || []).map((p) => (
                            <option key={p.id} value={p.id}>{p.name}</option>
                          ))}
                        </select>
                        <input
                          value={it.item_name}
                          onChange={(e) => updateItem(idx, { item_name: e.target.value })}
                          placeholder="Services / Item Name"
                          className="input-field text-xs"
                        />
                      </div>
                      <div className="col-span-12 sm:col-span-3">
                        <label className="text-[10px] text-slate-500">Deliverables</label>
                        <input
                          value={it.description}
                          onChange={(e) => updateItem(idx, { description: e.target.value })}
                          placeholder="Deliverables / scope"
                          className="input-field text-xs"
                        />
                      </div>
                      <div className="col-span-4 sm:col-span-1">
                        <label className="text-[10px] text-slate-500">Qty</label>
                        <input
                          type="number"
                          min={0}
                          value={it.quantity}
                          onChange={(e) => updateItem(idx, { quantity: Number(e.target.value) })}
                          className="input-field text-xs"
                        />
                      </div>
                      <div className="col-span-4 sm:col-span-2">
                        <label className="text-[10px] text-slate-500">Amount / Price</label>
                        <input
                          type="number"
                          min={0}
                          value={it.unit_price}
                          onChange={(e) => updateItem(idx, { unit_price: Number(e.target.value) })}
                          className="input-field text-xs"
                        />
                      </div>
                      <div className="col-span-4 sm:col-span-1">
                        <label className="text-[10px] text-slate-500">GST %</label>
                        <input
                          type="number"
                          min={0}
                          max={28}
                          value={it.tax_rate}
                          onChange={(e) => updateItem(idx, { tax_rate: Number(e.target.value) })}
                          className="input-field text-xs"
                        />
                      </div>
                      <div className="col-span-12 sm:col-span-1 flex sm:justify-end sm:pt-5">
                        <button
                          type="button"
                          onClick={() => removeItemRow(idx)}
                          className="p-2 text-slate-400 hover:text-red-600 cursor-pointer"
                          title="Remove row"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>

                {/* Tax Mode, Discount & Terms */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-semibold mb-1 text-slate-700">GST Mode</label>
                    <select value={form.gst_mode} onChange={(e) => setForm({ ...form, gst_mode: e.target.value as any })} className="input-field">
                      <option value="cgst_sgst">CGST + SGST</option>
                      <option value="igst">IGST</option>
                      <option value="none">No Tax</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold mb-1 text-slate-700">Discount (₹)</label>
                    <input
                      type="number"
                      min={0}
                      value={form.overall_discount}
                      onChange={(e) => setForm({ ...form, overall_discount: Number(e.target.value) })}
                      className="input-field"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold mb-1 text-slate-700">Additional Charges (₹)</label>
                    <input
                      type="number"
                      min={0}
                      value={form.additional_charges}
                      onChange={(e) => setForm({ ...form, additional_charges: Number(e.target.value) })}
                      className="input-field"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold mb-1 text-slate-700">Terms & Conditions (Optional)</label>
                  <textarea
                    rows={3}
                    value={form.terms_and_conditions}
                    onChange={(e) => setForm({ ...form, terms_and_conditions: e.target.value })}
                    placeholder="Enter terms & conditions (or leave blank for 'No terms added')..."
                    className="input-field text-xs"
                  />
                </div>

                <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 pt-3 border-t border-slate-200">
                  <div className="text-sm space-y-0.5">
                    <p className="text-xs text-slate-500">Subtotal: ₹{previewSubtotal.toLocaleString()}</p>
                    <p className="text-lg font-extrabold text-blue-800">Total Price: ₹{Math.round(previewGrandTotal).toLocaleString()}</p>
                  </div>
                  <div className="flex flex-wrap gap-2 w-full sm:w-auto justify-end">
                    <button type="button" onClick={() => setShowBuilder(false)} className="px-4 py-2.5 rounded-xl border text-xs font-semibold cursor-pointer">
                      Cancel
                    </button>
                    <button type="button" onClick={() => setBuilderTab('preview')} className="px-4 py-2.5 rounded-xl bg-blue-50 text-blue-700 text-xs font-semibold cursor-pointer">
                      Preview Format
                    </button>
                    <button type="submit" disabled={createMut.isPending} className="btn-primary px-6 py-2.5 text-xs cursor-pointer">
                      {createMut.isPending ? 'Saving...' : 'Save Quotation'}
                    </button>
                  </div>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {/* Saved Quotation Preview Modal */}
      {previewQuoteId && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-2 sm:p-4 overflow-y-auto">
          <div className="w-full max-w-4xl bg-slate-50 rounded-2xl p-3 sm:p-6 max-h-[94vh] overflow-y-auto space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-base text-slate-900">Quotation Preview</h3>
              <div className="flex items-center gap-2">
                <a
                  href={`/api/quotations/${previewQuoteId}/pdf`}
                  target="_blank"
                  rel="noreferrer"
                  className="btn-primary px-3.5 py-2 text-xs inline-flex items-center gap-1.5"
                >
                  <Download className="h-3.5 w-3.5" /> Download PDF
                </a>
                <button type="button" onClick={() => setPreviewQuoteId(null)} className="p-2 rounded-xl bg-white border border-slate-200 cursor-pointer">
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
            {!previewDetail ? (
              <div className="card p-8 text-center text-sm text-slate-500">Loading quotation...</div>
            ) : (
              <QuotationDocumentView
                quotationNumber={previewDetail.quotation.quotation_number}
                issuedDate={previewDetail.quotation.quotation_date}
                validDate={previewDetail.quotation.valid_until}
                fromDetails={previewDetail.quotation.from_details || previewDetail.quotation.prepared_by}
                billToName={previewDetail.quotation.customer_name}
                billToBusiness={previewDetail.quotation.business_name}
                billToPhone={previewDetail.quotation.phone}
                billToEmail={previewDetail.quotation.email}
                billToAddress={previewDetail.quotation.billing_address}
                billToGstin={previewDetail.quotation.customer_gstin}
                currency={previewDetail.quotation.currency}
                gstMode={previewDetail.quotation.gst_mode}
                items={previewDetail.items || []}
                subtotal={Number(previewDetail.quotation.subtotal || 0)}
                cgstAmount={Number(previewDetail.quotation.cgst_amount || 0)}
                sgstAmount={Number(previewDetail.quotation.sgst_amount || 0)}
                igstAmount={Number(previewDetail.quotation.igst_amount || 0)}
                discountAmount={Number(previewDetail.quotation.item_discount_total || 0) + Number(previewDetail.quotation.overall_discount || 0)}
                additionalCharges={Number(previewDetail.quotation.additional_charges || 0)}
                grandTotal={Number(previewDetail.quotation.grand_total || 0)}
                termsAndConditions={previewDetail.quotation.terms_and_conditions}
              />
            )}
          </div>
        </div>
      )}
    </div>
  );
}
