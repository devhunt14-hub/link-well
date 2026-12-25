import { FormEvent, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  CheckCircle2,
  Download,
  Eye,
  FileSpreadsheet,
  FileText,
  MessageCircle,
  Minus,
  Pencil,
  Plus,
  Receipt,
  Save,
  Send,
  Share2,
  Trash2,
  X,
} from 'lucide-react';
import { api, getToken } from '../lib/api';
import { showOsNotification } from '../lib/pushNotifications';
import { useAuthStore } from '../store/authStore';
import { formatFromDetails, loadSavedFromDetails, saveFromDetails } from '../lib/quotationDefaults';
import { QuotationDocumentView } from '../components/QuotationDocumentView';
import { ConfirmDeleteModal } from '../components/ConfirmDeleteModal';
import { SendToConnectionModal } from '../components/SendToConnectionModal';
import { formatDateDMY } from '../lib/dateFormat';

interface ItemDraft {
  item_name: string;
  description: string;
  quantity: string;
  unit_price: string;
  discount_amount: string;
  tax_rate: string;
}

const emptyItem = (): ItemDraft => ({
  item_name: '',
  description: '',
  quantity: '1',
  unit_price: '',
  discount_amount: '',
  tax_rate: '',
});

function IconActionBtn({
  label,
  onClick,
  href,
  className = 'border border-slate-200 text-slate-700 hover:bg-slate-50',
  children,
}: {
  label: string;
  onClick?: () => void;
  href?: string;
  className?: string;
  children: React.ReactNode;
}) {
  const baseClass = `group relative p-2 rounded-xl inline-flex items-center justify-center transition cursor-pointer ${className}`;
  const tooltip = (
    <span className="pointer-events-none absolute -top-8 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-lg bg-slate-900 px-2 py-1 text-[10px] font-semibold text-white opacity-0 shadow-md transition-opacity group-hover:opacity-100 z-20">
      {label}
    </span>
  );

  if (href) {
    return (
      <a href={href} target="_blank" rel="noreferrer" title={label} aria-label={label} className={baseClass}>
        {children}
        {tooltip}
      </a>
    );
  }
  return (
    <button type="button" onClick={onClick} title={label} aria-label={label} className={baseClass}>
      {children}
      {tooltip}
    </button>
  );
}

export function QuotationsPage() {
  const { user } = useAuthStore();
  const [searchParams] = useSearchParams();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [showBuilder, setShowBuilder] = useState(searchParams.get('add') === '1' || Boolean(searchParams.get('leadId')));
  const [builderTab, setBuilderTab] = useState<'form' | 'preview'>('form');
  const [previewQuoteId, setPreviewQuoteId] = useState<string | null>(null);
  const [confirmDeleteQuote, setConfirmDeleteQuote] = useState<{ id: string; number: string } | null>(null);
  const [toastMsg, setToastMsg] = useState('');
  const [errMsg, setErrMsg] = useState('');

  const downloadQuotationPdf = async (id: string, quotationNumber?: string) => {
    try {
      const token = getToken();
      const res = await fetch(`/api/quotations/${id}/pdf`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        credentials: 'include',
      });
      if (!res.ok) {
        throw new Error('Could not download quotation PDF');
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `${quotationNumber || 'quotation'}.pdf`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (err: any) {
      setErrMsg(err?.message || 'Failed to download PDF');
    }
  };

  const savedFrom = loadSavedFromDetails(user?.id);
  const [form, setForm] = useState({
    quotation_number: '',
    quotation_date: '',
    valid_until: '',
    from_name: savedFrom.from_name,
    from_business: savedFrom.from_business,
    from_phone: savedFrom.from_phone,
    from_email: savedFrom.from_email,
    from_address: savedFrom.from_address,
    from_gstin: savedFrom.from_gstin,
    customer_name: '',
    business_name: '',
    phone: '',
    email: '',
    billing_address: '',
    customer_gstin: '',
    currency: 'INR',
    gst_mode: 'cgst_sgst' as 'cgst_sgst' | 'igst' | 'none',
    overall_discount: '',
    additional_charges: '',
    payment_terms: '',
    status: 'draft' as 'draft' | 'sent',
    items: [emptyItem()],
    termsList: [''],
  });

  const { data: quotesData, isLoading: loadingQuotes } = useQuery({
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

  const buildFromDetails = () => formatFromDetails(form);

  const buildTermsString = () =>
    form.termsList
      .map((t) => t.trim())
      .filter(Boolean)
      .join('\n');

  const buildPayload = () => ({
    quotation_number: form.quotation_number.trim() || undefined,
    quotation_date: form.quotation_date,
    valid_until: form.valid_until,
    from_details: buildFromDetails() || undefined,
    customer_name: form.customer_name,
    business_name: form.business_name,
    phone: form.phone,
    email: form.email,
    billing_address: form.billing_address,
    customer_gstin: form.customer_gstin,
    currency: form.currency,
    gst_mode: form.gst_mode,
    overall_discount: Number(form.overall_discount || 0),
    additional_charges: Number(form.additional_charges || 0),
    payment_terms: form.payment_terms,
    terms_and_conditions: buildTermsString(),
    status: form.status,
    items: form.items.map((it) => ({
      item_name: it.item_name,
      description: it.description,
      quantity: Number(it.quantity || 0),
      unit_price: Number(it.unit_price || 0),
      discount_amount: Number(it.discount_amount || 0),
      tax_rate: Number(it.tax_rate || 0),
    })),
  });

  const resetForm = () => {
    const defaults = loadSavedFromDetails(user?.id);
    setForm({
      quotation_number: '',
      quotation_date: '',
      valid_until: '',
      from_name: defaults.from_name,
      from_business: defaults.from_business,
      from_phone: defaults.from_phone,
      from_email: defaults.from_email,
      from_address: defaults.from_address,
      from_gstin: defaults.from_gstin,
      customer_name: '',
      business_name: '',
      phone: '',
      email: '',
      billing_address: '',
      customer_gstin: '',
      currency: 'INR',
      gst_mode: 'cgst_sgst',
      overall_discount: '',
      additional_charges: '',
      payment_terms: '',
      status: 'draft',
      items: [emptyItem()],
      termsList: [''],
    });
  };

  const [editingQuoteId, setEditingQuoteId] = useState<string | null>(null);
  const createMut = useMutation({
    mutationFn: (payload: any) =>
      editingQuoteId
        ? api<{ quotation: any }>(`/quotations/${editingQuoteId}`, { method: 'PUT', body: JSON.stringify(payload) })
        : api<{ quotation: any }>('/quotations', { method: 'POST', body: JSON.stringify(payload) }),
    onSuccess: (res) => {
      const wasEditing = Boolean(editingQuoteId);
      setEditingQuoteId(null);
      saveFromDetails(form, user?.id);
      setErrMsg('');
      setShowBuilder(false);
      setBuilderTab('form');
      resetForm();
      if (res?.quotation) {
        queryClient.setQueryData<{ quotations: any[] }>(['quotations'], (old) => ({
          quotations: [res.quotation, ...(old?.quotations || []).filter((q) => q.id !== res.quotation.id)],
        }));
      }
      void queryClient.invalidateQueries({ queryKey: ['quotations'] });
      void queryClient.invalidateQueries({ queryKey: ['quotation-stats'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      const num = res?.quotation?.quotation_number;
      const msg = wasEditing
        ? (num ? `Quotation ${num} updated!` : 'Quotation updated!')
        : (num ? `Quotation ${num} created!` : 'Quotation created!');
      setToastMsg(msg);
      void showOsNotification('Quotation Created', msg, '/quotations', { tag: `quote-${res?.quotation?.id || Date.now()}` });
      window.setTimeout(() => setToastMsg(''), 4000);
    },
    onError: (err: any) => {
      setErrMsg(err?.message || 'Could not save quotation');
    },
  });

  const sendMut = useMutation({
    mutationFn: (id: string) => api(`/quotations/${id}/send`, { method: 'POST', body: JSON.stringify({ sendEmail: true }) }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['quotations'] });
      queryClient.invalidateQueries({ queryKey: ['quotation-stats'] });
    },
  });

  const [proformaTarget, setProformaTarget] = useState<{ id: string; number: string } | null>(null);
  const [hsnCode, setHsnCode] = useState('');
  const [statusSlice, setStatusSlice] = useState<'all' | 'not_sent' | 'sent' | 'agreed' | 'disagreed'>('all');
  const [sendTargetQuote, setSendTargetQuote] = useState<{ id: string; number: string; customer_name?: string } | null>(null);

  const sendViaAppMut = useMutation({
    mutationFn: ({ id, recipient_user_id }: { id: string; recipient_user_id: string; recipient_name?: string }) =>
      api<{ shareUrl: string; message: string }>(`/quotations/${id}/send`, {
        method: 'POST',
        body: JSON.stringify({ recipient_user_id }),
      }),
    onSuccess: (_res, vars) => {
      setSendTargetQuote(null);
      queryClient.invalidateQueries({ queryKey: ['quotations'] });
      queryClient.invalidateQueries({ queryKey: ['quotation-stats'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      setToastMsg(`Quotation sent to ${vars.recipient_name || 'connected member'}!`);
      window.setTimeout(() => setToastMsg(''), 3500);
    },
    onError: (err: any) => {
      setErrMsg(err?.message || 'Could not send quotation');
    },
  });

  const convertToProformaMut = useMutation({
    mutationFn: ({ id, hsn_code }: { id: string; hsn_code?: string }) =>
      api<{ invoice: any }>(`/invoices/from-quotation/${id}`, {
        method: 'POST',
        body: JSON.stringify({
          document_type: 'proforma',
          hsn_code: hsn_code?.trim() || null,
        }),
      }),
    onSuccess: (res) => {
      setProformaTarget(null);
      setHsnCode('');
      queryClient.invalidateQueries({ queryKey: ['quotations'] });
      queryClient.invalidateQueries({ queryKey: ['invoices'] });
      const num = res?.invoice?.invoice_number;
      const msg = num ? `ProForma Invoice ${num} created!` : 'ProForma Invoice created!';
      void showOsNotification('ProForma Invoice Created', msg, '/invoices', {
        tag: `proforma-${res?.invoice?.id || Date.now()}`,
      });
      navigate('/invoices', { state: { toast: msg } });
    },
    onError: (err: any) => {
      setErrMsg(err?.message || 'Could not convert quotation to ProForma Invoice');
    },
  });

  const convertToInvoiceMut = useMutation({
    mutationFn: (id: string) =>
      api<{ invoice: any }>(`/invoices/from-quotation/${id}`, {
        method: 'POST',
        body: JSON.stringify({ document_type: 'invoice' }),
      }),
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ['quotations'] });
      queryClient.invalidateQueries({ queryKey: ['invoices'] });
      const num = res?.invoice?.invoice_number;
      const msg = num ? `Invoice ${num} created!` : 'Invoice created!';
      void showOsNotification('Invoice Created', msg, '/invoices', {
        tag: `invoice-${res?.invoice?.id || Date.now()}`,
      });
      navigate('/invoices', { state: { toast: msg } });
    },
    onError: (err: any) => {
      setErrMsg(err?.message || 'Could not convert quotation to Invoice');
    },
  });

  const openEditQuotation = async (id: string) => {
    try {
      setErrMsg('');
      const detail = await api<{ quotation: any; items: any[] }>(`/quotations/${id}`);
      const q = detail.quotation;
      if (!q) return;
      const defaults = loadSavedFromDetails(user?.id);
      setForm({
        quotation_number: q.quotation_number || '',
        quotation_date: q.quotation_date || '',
        valid_until: q.valid_until || '',
        from_name: defaults.from_name,
        from_business: defaults.from_business,
        from_phone: defaults.from_phone,
        from_email: defaults.from_email,
        from_address: defaults.from_address,
        from_gstin: defaults.from_gstin,
        customer_name: q.customer_name || '',
        business_name: q.business_name || '',
        phone: q.phone || '',
        email: q.email || '',
        billing_address: q.billing_address || '',
        customer_gstin: q.customer_gstin || '',
        currency: q.currency || 'INR',
        gst_mode: (q.gst_mode || 'cgst_sgst') as any,
        overall_discount: q.overall_discount ? String(q.overall_discount) : '',
        additional_charges: q.additional_charges ? String(q.additional_charges) : '',
        payment_terms: q.payment_terms || '',
        status: (q.status === 'sent' ? 'sent' : 'draft'),
        items: (detail.items || []).length > 0
          ? detail.items.map((it) => ({
              item_name: it.item_name || '',
              description: it.description || '',
              quantity: String(it.quantity ?? 1),
              unit_price: String(it.unit_price ?? ''),
              discount_amount: String(it.discount_amount ?? ''),
              tax_rate: String(it.tax_rate ?? ''),
            }))
          : [emptyItem()],
        termsList: q.terms_and_conditions ? String(q.terms_and_conditions).split('\n').filter(Boolean) : [''],
      });
      setEditingQuoteId(q.id);
      setBuilderTab('form');
      setShowBuilder(true);
    } catch (err: any) {
      setErrMsg(err?.message || 'Could not load quotation for editing');
    }
  };

  const deleteMut = useMutation({
    mutationFn: (id: string) => api(`/quotations/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      setConfirmDeleteQuote(null);
      queryClient.invalidateQueries({ queryKey: ['quotations'] });
      queryClient.invalidateQueries({ queryKey: ['quotation-stats'] });
    },
  });

  const addItemRow = () => {
    setForm((prev) => ({
      ...prev,
      items: [...prev.items, emptyItem()],
    }));
  };

  const removeItemRow = (idx: number) => {
    setForm((prev) => ({
      ...prev,
      items: prev.items.length > 1 ? prev.items.filter((_, i) => i !== idx) : [emptyItem()],
    }));
  };

  const updateItem = (idx: number, patch: Partial<ItemDraft>) => {
    setForm((prev) => ({
      ...prev,
      items: prev.items.map((it, i) => (i === idx ? { ...it, ...patch } : it)),
    }));
  };

  const addTermRow = () => {
    setForm((prev) => ({ ...prev, termsList: [...prev.termsList, ''] }));
  };

  const removeTermRow = (idx: number) => {
    setForm((prev) => ({
      ...prev,
      termsList: prev.termsList.length > 1 ? prev.termsList.filter((_, i) => i !== idx) : [''],
    }));
  };

  const updateTermRow = (idx: number, val: string) => {
    setForm((prev) => ({
      ...prev,
      termsList: prev.termsList.map((t, i) => (i === idx ? val : t)),
    }));
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    setErrMsg('');
    createMut.mutate(buildPayload());
  };

  const quotations = quotesData?.quotations || [];
  const stats = statsData || {};

  // Live preview calculation (exact match with server calculateGstTotals)
  const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
  const previewBaseItems = form.items.map((it) => {
    const qty = Math.max(0, Number(it.quantity || 0));
    const price = Math.max(0, Number(it.unit_price || 0));
    const gross = round2(qty * price);
    const itemDisc = Math.min(gross, Math.max(0, Number(it.discount_amount || 0)));
    const netBeforeOverall = round2(gross - itemDisc);
    const taxRate = form.gst_mode === 'none' ? 0 : Math.max(0, Number(it.tax_rate || 0));
    return { gross, itemDisc, netBeforeOverall, taxRate };
  });
  const previewSubtotal = round2(previewBaseItems.reduce((s, it) => s + it.gross, 0));
  const previewItemDisc = round2(previewBaseItems.reduce((s, it) => s + it.itemDisc, 0));
  const totalNetBeforeOverall = round2(previewBaseItems.reduce((s, it) => s + it.netBeforeOverall, 0));
  const appliedOverallDiscount = Math.min(totalNetBeforeOverall, Math.max(0, Number(form.overall_discount || 0)));
  const totalDiscount = round2(previewItemDisc + appliedOverallDiscount);
  const previewTaxable = round2(
    previewBaseItems.reduce((s, it) => {
      const share = totalNetBeforeOverall > 0 ? (it.netBeforeOverall / totalNetBeforeOverall) * appliedOverallDiscount : 0;
      return s + round2(Math.max(0, it.netBeforeOverall - share));
    }, 0)
  );
  const previewTax =
    form.gst_mode === 'none'
      ? 0
      : round2(
          previewBaseItems.reduce((s, it) => {
            const share = totalNetBeforeOverall > 0 ? (it.netBeforeOverall / totalNetBeforeOverall) * appliedOverallDiscount : 0;
            const itemTaxable = round2(Math.max(0, it.netBeforeOverall - share));
            return s + round2((itemTaxable * it.taxRate) / 100);
          }, 0)
        );
  const previewCgst = form.gst_mode === 'cgst_sgst' ? round2(previewTax / 2) : 0;
  const previewSgst = form.gst_mode === 'cgst_sgst' ? round2(previewTax - previewCgst) : 0;
  const previewIgst = form.gst_mode === 'igst' ? previewTax : 0;
  const previewAdditionalCharges = Math.max(0, round2(Number(form.additional_charges || 0)));
  const previewGrandTotal = round2(previewTaxable + previewTax + previewAdditionalCharges);

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900">Quotations & GST Estimates</h1>
          <p className="text-xs sm:text-sm text-slate-500">Generate itemized quotations with optional fields & multi-page PDF</p>
        </div>
        <button
          type="button"
          onClick={() => {
            setErrMsg('');
            setBuilderTab('form');
            setShowBuilder(true);
          }}
          className="btn-primary px-4 py-2.5 text-xs inline-flex items-center gap-1.5 cursor-pointer self-start sm:self-auto"
        >
          <Plus className="h-4 w-4" /> Create Quotation
        </button>
      </div>

      {toastMsg && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold flex items-center gap-2">
          <CheckCircle2 className="h-4 w-4 shrink-0" /> {toastMsg}
        </div>
      )}

      {/* Quotation Dashboard Stats */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        <div className="card p-4">
          <p className="text-xs text-slate-500">Total</p>
          <p className="text-xl font-extrabold text-slate-900">{stats.total ?? 0}</p>
        </div>
        <div className="card p-4">
          <p className="text-xs text-slate-500">Sent in App</p>
          <p className="text-xl font-extrabold text-blue-700">{stats.sentViaApp ?? stats.sent ?? 0}</p>
        </div>
        <div className="card p-4">
          <p className="text-xs text-slate-500">Not Sent</p>
          <p className="text-xl font-extrabold text-slate-700">{stats.notSent ?? stats.draft ?? 0}</p>
        </div>
        <div className="card p-4">
          <p className="text-xs text-slate-500">Agreed</p>
          <p className="text-xl font-extrabold text-emerald-700">{stats.agreed ?? stats.accepted ?? 0}</p>
        </div>
        <div className="card p-4">
          <p className="text-xs text-slate-500">Disagreed</p>
          <p className="text-xl font-extrabold text-red-600">{stats.disagreed ?? stats.rejected ?? 0}</p>
        </div>
        <div className="card p-4">
          <p className="text-xs text-slate-500">Sent Value</p>
          <p className="text-xl font-extrabold text-blue-800">₹{Number(stats.sentViaAppValue || 0).toLocaleString()}</p>
        </div>
      </div>

      {/* Slice Chips */}
      <div className="flex flex-wrap items-center gap-2">
        {[
          { key: 'all', label: `All (${quotations.length})` },
          { key: 'not_sent', label: `Not Sent (${quotations.filter((q) => q.status === 'draft').length})` },
          { key: 'sent', label: `Sent (${quotations.filter((q) => ['sent', 'viewed'].includes(q.status)).length})` },
          { key: 'agreed', label: `Agreed (${quotations.filter((q) => q.status === 'accepted').length})` },
          { key: 'disagreed', label: `Disagreed (${quotations.filter((q) => q.status === 'rejected').length})` },
        ].map((chip) => (
          <button
            key={chip.key}
            type="button"
            onClick={() => setStatusSlice(chip.key as any)}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-bold cursor-pointer transition-colors ${
              statusSlice === chip.key
                ? 'bg-blue-700 text-white shadow-sm'
                : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
            }`}
          >
            {chip.label}
          </button>
        ))}
      </div>

      {/* Quotation List (all generated quotations visible) */}
      <div className="space-y-3">
        {loadingQuotes ? (
          <div className="card p-8 text-center text-sm text-slate-500">Loading quotations...</div>
        ) : quotations.length === 0 ? (
          <div className="card p-10 text-center text-sm text-slate-500">No quotations yet. Create your first quotation!</div>
        ) : (
          quotations
            .filter((q) => {
              if (statusSlice === 'not_sent') return q.status === 'draft';
              if (statusSlice === 'sent') return ['sent', 'viewed'].includes(q.status);
              if (statusSlice === 'agreed') return q.status === 'accepted';
              if (statusSlice === 'disagreed') return q.status === 'rejected';
              return true;
            })
            .map((q) => {
            const shareUrl = `${window.location.origin}/q/${q.share_token}`;
            const waText = encodeURIComponent(
              `Hi${q.customer_name ? ` ${q.customer_name}` : ''}, here is your quotation ${q.quotation_number} (${q.currency} ${q.grand_total}): ${shareUrl}`
            );
            const trackingLabel =
              q.status === 'accepted'
                ? 'Agreed'
                : q.status === 'rejected'
                ? 'Disagreed'
                : q.status === 'draft'
                ? 'Not Sent'
                : q.status === 'viewed'
                ? 'Viewed'
                : q.status === 'sent'
                ? 'Sent'
                : q.status;
            const trackingClass =
              q.status === 'accepted'
                ? 'bg-emerald-100 text-emerald-800'
                : q.status === 'rejected'
                ? 'bg-red-100 text-red-800'
                : q.status === 'draft'
                ? 'bg-slate-100 text-slate-700'
                : 'bg-blue-100 text-blue-800';
            return (
              <div key={q.id} className="card p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <FileText className="h-4 w-4 text-blue-700 shrink-0" />
                    <span className="font-bold text-base text-slate-900">{q.quotation_number}</span>
                    <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold uppercase ${trackingClass}`}>{trackingLabel}</span>
                    {Number(q.proforma_count || 0) > 0 && (
                      <button
                        type="button"
                        onClick={() => navigate(`/invoices?type=proforma&quotationId=${encodeURIComponent(q.id)}`)}
                        className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-100 text-indigo-800 hover:bg-indigo-200 cursor-pointer transition-colors"
                      >
                        {q.proforma_count} ProForma
                      </button>
                    )}
                    {Number(q.invoice_count || 0) > 0 && (
                      <button
                        type="button"
                        onClick={() => navigate(`/invoices?type=invoice&quotationId=${encodeURIComponent(q.id)}`)}
                        className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 hover:bg-emerald-200 cursor-pointer transition-colors"
                      >
                        {q.invoice_count} Invoice{Number(q.invoice_count) > 1 ? 's' : ''}
                      </button>
                    )}
                  </div>
                  {(q.customer_name || q.business_name) && (
                    <p className="text-sm font-medium text-slate-700 truncate">
                      {q.customer_name || ''} {q.business_name ? `• ${q.business_name}` : ''}
                    </p>
                  )}
                  <p className="text-xs text-slate-500">
                    {q.quotation_date ? `Issued: ${formatDateDMY(q.quotation_date)} • ` : ''}
                    {q.valid_until ? `Valid: ${formatDateDMY(q.valid_until)} • ` : ''}
                    Total: <strong className="text-slate-900">{q.currency} {Number(q.grand_total).toLocaleString()}</strong>
                  </p>
                </div>

                {/* Icon-only actions with hover details */}
                <div className="flex flex-wrap items-center gap-1.5">
                  <IconActionBtn
                    label="Send via App to Connection"
                    onClick={() => setSendTargetQuote({ id: q.id, number: q.quotation_number, customer_name: q.customer_name })}
                    className="bg-blue-50 text-blue-700 hover:bg-blue-100"
                  >
                    <Send className="h-4 w-4" />
                  </IconActionBtn>
                  <IconActionBtn
                    label="Share Quotation"
                    onClick={() => {
                      const text = `Quotation ${q.quotation_number} (${q.currency} ${Number(q.grand_total).toLocaleString()}): ${shareUrl}`;
                      if (navigator.share) {
                        void navigator.share({ title: `Quotation ${q.quotation_number}`, text, url: shareUrl }).catch(() => {});
                      } else {
                        navigator.clipboard.writeText(shareUrl).catch(() => {});
                        setToastMsg('Quotation link copied for sharing!');
                        window.setTimeout(() => setToastMsg(''), 3000);
                      }
                    }}
                    className="bg-slate-100 text-slate-700 hover:bg-slate-200"
                  >
                    <Share2 className="h-4 w-4" />
                  </IconActionBtn>
                  <IconActionBtn label="Preview Quotation" onClick={() => setPreviewQuoteId(q.id)}>
                    <Eye className="h-4 w-4" />
                  </IconActionBtn>

                  <IconActionBtn label="Edit Quotation" onClick={() => void openEditQuotation(q.id)}>
                    <Pencil className="h-4 w-4" />
                  </IconActionBtn>

                  <IconActionBtn label="Download PDF" onClick={() => void downloadQuotationPdf(q.id, q.quotation_number)}>
                    <Download className="h-4 w-4" />
                  </IconActionBtn>

                  <IconActionBtn
                    label="Convert to ProForma Invoice (multiple allowed)"
                    onClick={() => {
                      setProformaTarget({ id: q.id, number: q.quotation_number });
                      setHsnCode('');
                    }}
                    className="bg-indigo-600 text-white hover:bg-indigo-700"
                  >
                    <FileSpreadsheet className="h-4 w-4" />
                  </IconActionBtn>
                  <IconActionBtn
                    label="Convert to Invoice (multiple allowed)"
                    onClick={() => convertToInvoiceMut.mutate(q.id)}
                    className="bg-blue-700 text-white hover:bg-blue-800"
                  >
                    <Receipt className="h-4 w-4" />
                  </IconActionBtn>

                  <IconActionBtn
                    label="Share via WhatsApp"
                    href={`https://wa.me/${(q.phone || '').replace(/\D/g, '')}?text=${waText}`}
                    className="bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                  >
                    <MessageCircle className="h-4 w-4" />
                  </IconActionBtn>

                  <IconActionBtn
                    label="Delete Quotation"
                    onClick={() => setConfirmDeleteQuote({ id: q.id, number: q.quotation_number })}
                    className="text-slate-400 hover:text-red-600 hover:bg-red-50"
                  >
                    <Trash2 className="h-4 w-4" />
                  </IconActionBtn>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Create Quotation Modal */}
      {showBuilder && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-start sm:items-center justify-center p-2 sm:p-4 overflow-y-auto">
          <div className="w-full max-w-4xl bg-white rounded-2xl my-auto p-4 sm:p-6 max-h-[94dvh] overflow-y-auto space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100">
              <div>
                <h2 className="font-bold text-base sm:text-lg text-slate-900">Create Quotation</h2>
                <p className="text-[11px] text-slate-500">All fields are optional — leave Quotation No. blank for auto-number</p>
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
                <button type="button" onClick={() => setShowBuilder(false)} className="p-1.5 rounded-lg bg-slate-100 cursor-pointer" title="Close">
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {errMsg && (
              <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-semibold">
                {errMsg}
              </div>
            )}

            {builderTab === 'preview' ? (
              <div className="space-y-4">
                <QuotationDocumentView
                  quotationNumber={form.quotation_number.trim() || 'Auto-generated'}
                  issuedDate={form.quotation_date}
                  validDate={form.valid_until}
                  fromDetails={buildFromDetails()}
                  billToName={form.customer_name}
                  billToBusiness={form.business_name}
                  billToPhone={form.phone}
                  billToEmail={form.email}
                  billToAddress={form.billing_address}
                  billToGstin={form.customer_gstin}
                  currency={form.currency}
                  gstMode={form.gst_mode}
                  items={form.items.map((it) => ({
                    item_name: it.item_name,
                    description: it.description,
                    quantity: Number(it.quantity || 0),
                    unit_price: Number(it.unit_price || 0),
                    discount_amount: Number(it.discount_amount || 0),
                    tax_rate: Number(it.tax_rate || 0),
                  }))}
                  subtotal={previewSubtotal}
                  cgstAmount={previewCgst}
                  sgstAmount={previewSgst}
                  igstAmount={previewIgst}
                  discountAmount={totalDiscount}
                  additionalCharges={Number(form.additional_charges || 0)}
                  grandTotal={previewGrandTotal}
                  termsAndConditions={buildTermsString()}
                />
                <div className="flex flex-wrap justify-end gap-2 pt-2">
                  <button type="button" onClick={() => setBuilderTab('form')} className="px-4 py-2.5 rounded-xl border text-xs font-semibold cursor-pointer">
                    Back to Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => createMut.mutate(buildPayload())}
                    disabled={createMut.isPending}
                    className="btn-primary px-6 py-2.5 text-xs cursor-pointer"
                  >
                    {createMut.isPending ? 'Creating...' : 'Save Quotation'}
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
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs font-bold text-blue-700 uppercase">FROM (Optional)</p>
                      <button
                        type="button"
                        onClick={() => {
                          saveFromDetails(form, user?.id);
                          setToastMsg('Default From details saved!');
                          window.setTimeout(() => setToastMsg(''), 3000);
                        }}
                        title="Save From Details as Default"
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-blue-50 text-blue-700 hover:bg-blue-100 text-[11px] font-semibold cursor-pointer"
                      >
                        <Save className="h-3 w-3" /> Save Default
                      </button>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <input
                        value={form.from_name}
                        onChange={(e) => setForm({ ...form, from_name: e.target.value })}
                        placeholder="Your Name"
                        className="input-field bg-white text-xs"
                      />
                      <input
                        value={form.from_business}
                        onChange={(e) => setForm({ ...form, from_business: e.target.value })}
                        placeholder="Company / Business Name"
                        className="input-field bg-white text-xs"
                      />
                      <input
                        value={form.from_phone}
                        onChange={(e) => setForm({ ...form, from_phone: e.target.value })}
                        placeholder="Phone"
                        className="input-field bg-white text-xs"
                      />
                      <input
                        type="email"
                        value={form.from_email}
                        onChange={(e) => setForm({ ...form, from_email: e.target.value })}
                        placeholder="Email"
                        className="input-field bg-white text-xs"
                      />
                      <input
                        value={form.from_address}
                        onChange={(e) => setForm({ ...form, from_address: e.target.value })}
                        placeholder="Address"
                        className="input-field bg-white text-xs sm:col-span-2"
                      />
                      <input
                        value={form.from_gstin}
                        onChange={(e) => setForm({ ...form, from_gstin: e.target.value })}
                        placeholder="GSTIN"
                        className="input-field bg-white text-xs sm:col-span-2"
                      />
                    </div>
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

                {/* Line Items with + and - */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <h3 className="font-bold text-sm text-slate-900">Line Items (Optional)</h3>
                    <button
                      type="button"
                      onClick={addItemRow}
                      title="Add Line Item"
                      className="px-2.5 py-1 rounded-lg bg-blue-50 text-blue-700 hover:bg-blue-100 text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Plus className="h-3.5 w-3.5" /> Add
                    </button>
                  </div>
                  {form.items.map((it, idx) => (
                    <div key={idx} className="grid grid-cols-12 gap-2 items-end bg-slate-50 p-3 rounded-xl border border-slate-100">
                      <div className="col-span-12 sm:col-span-4">
                        <label className="block text-[10px] font-medium text-slate-500 mb-1">Service / Item Name</label>
                        <input
                          value={it.item_name}
                          onChange={(e) => updateItem(idx, { item_name: e.target.value })}
                          placeholder="Services / Item Name"
                          className="input-field text-xs"
                        />
                      </div>
                      <div className="col-span-12 sm:col-span-3">
                        <label className="block text-[10px] font-medium text-slate-500 mb-1">Deliverables</label>
                        <input
                          value={it.description}
                          onChange={(e) => updateItem(idx, { description: e.target.value })}
                          placeholder="Deliverables / scope"
                          className="input-field text-xs"
                        />
                      </div>
                      <div className="col-span-4 sm:col-span-1">
                        <label className="block text-[10px] font-medium text-slate-500 mb-1">Qty</label>
                        <input
                          type="number"
                          min={0}
                          placeholder="0"
                          value={it.quantity}
                          onChange={(e) => updateItem(idx, { quantity: e.target.value })}
                          className="input-field text-xs"
                        />
                      </div>
                      <div className="col-span-4 sm:col-span-2">
                        <label className="block text-[10px] font-medium text-slate-500 mb-1">Amount / Price</label>
                        <input
                          type="number"
                          min={0}
                          placeholder="0"
                          value={it.unit_price}
                          onChange={(e) => updateItem(idx, { unit_price: e.target.value })}
                          className="input-field text-xs"
                        />
                      </div>
                      <div className="col-span-4 sm:col-span-1">
                        <label className="block text-[10px] font-medium text-slate-500 mb-1">GST %</label>
                        <input
                          type="number"
                          min={0}
                          max={28}
                          placeholder="0"
                          value={it.tax_rate}
                          onChange={(e) => updateItem(idx, { tax_rate: e.target.value })}
                          className="input-field text-xs"
                        />
                      </div>
                      <div className="col-span-12 sm:col-span-1 flex justify-end">
                        <button
                          type="button"
                          onClick={() => removeItemRow(idx)}
                          className="h-[38px] w-full sm:w-[38px] flex items-center justify-center rounded-lg bg-white border border-slate-200 text-slate-500 hover:text-red-600 hover:border-red-200 cursor-pointer"
                          title="Remove line item"
                        >
                          <Minus className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>

                {/* Tax Mode & Discount */}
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
                      placeholder="0"
                      value={form.overall_discount}
                      onChange={(e) => setForm({ ...form, overall_discount: e.target.value })}
                      className="input-field"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold mb-1 text-slate-700">Extra Charges (₹)</label>
                    <input
                      type="number"
                      min={0}
                      placeholder="0"
                      value={form.additional_charges}
                      onChange={(e) => setForm({ ...form, additional_charges: e.target.value })}
                      className="input-field"
                    />
                  </div>
                </div>

                {/* Terms & Conditions with + and - */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="block text-xs font-semibold text-slate-700">Terms & Conditions (Optional)</label>
                    <button
                      type="button"
                      onClick={addTermRow}
                      title="Add Term"
                      className="px-2.5 py-1 rounded-lg bg-blue-50 text-blue-700 hover:bg-blue-100 text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Plus className="h-3.5 w-3.5" /> Add
                    </button>
                  </div>
                  <div className="space-y-2">
                    {form.termsList.map((term, idx) => (
                      <div key={idx} className="flex items-center gap-2">
                        <input
                          value={term}
                          onChange={(e) => updateTermRow(idx, e.target.value)}
                          placeholder={`Term ${idx + 1} (optional)`}
                          className="input-field text-xs flex-1"
                        />
                        <button
                          type="button"
                          onClick={() => removeTermRow(idx)}
                          title="Remove term"
                          className="p-2 rounded-lg bg-white border border-slate-200 text-slate-500 hover:text-red-600 hover:border-red-200 cursor-pointer shrink-0"
                        >
                          <Minus className="h-4 w-4" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 pt-3 border-t border-slate-200">
                  <div className="text-sm space-y-0.5">
                    <p className="text-xs text-slate-500">
                      Subtotal: ₹{previewSubtotal.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      {totalDiscount > 0 && ` • Disc: -₹${totalDiscount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}
                      {previewTax > 0 && ` • GST: ₹${previewTax.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}
                      {previewAdditionalCharges > 0 && ` • Extra: ₹${previewAdditionalCharges.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}
                    </p>
                    <p className="text-lg font-extrabold text-blue-800">
                      Total Price: ₹{previewGrandTotal.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2 w-full sm:w-auto justify-end">
                    <button type="button" onClick={() => setShowBuilder(false)} className="px-4 py-2.5 rounded-xl border text-xs font-semibold cursor-pointer">
                      Cancel
                    </button>
                    <button type="button" onClick={() => setBuilderTab('preview')} className="px-4 py-2.5 rounded-xl bg-blue-50 text-blue-700 text-xs font-semibold cursor-pointer">
                      Preview Format
                    </button>
                    <button type="submit" disabled={createMut.isPending} className="btn-primary px-6 py-2.5 text-xs cursor-pointer">
                      {createMut.isPending ? 'Creating...' : 'Save Quotation'}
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
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-start sm:items-center justify-center p-2 sm:p-4 overflow-y-auto">
          <div className="w-full max-w-4xl bg-slate-50 rounded-2xl my-auto p-3 sm:p-6 max-h-[94dvh] overflow-y-auto space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-base text-slate-900">Quotation Preview</h3>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void downloadQuotationPdf(previewQuoteId, previewDetail?.quotation?.quotation_number)}
                  className="btn-primary px-3.5 py-2 text-xs inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Download className="h-3.5 w-3.5" /> Download PDF
                </button>
                <button type="button" onClick={() => setPreviewQuoteId(null)} className="p-2 rounded-xl bg-white border border-slate-200 cursor-pointer" title="Close">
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
      {proformaTarget && (
        <div className="fixed inset-0 z-[90] bg-slate-900/60 flex items-start sm:items-center justify-center ios-modal-overlay">
          <div className="w-full max-w-md bg-white rounded-2xl my-auto p-4 sm:p-6 ios-modal-card space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <h2 className="font-bold text-base sm:text-lg text-slate-900">
                Convert to ProForma Invoice
              </h2>
              <button
                type="button"
                onClick={() => setProformaTarget(null)}
                className="p-2 rounded-xl bg-slate-100 text-slate-600 hover:bg-slate-200 cursor-pointer"
                title="Close"
                aria-label="Close"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                convertToProformaMut.mutate({ id: proformaTarget.id, hsn_code: hsnCode });
              }}
              className="space-y-4"
            >
              <p className="text-xs text-slate-500">
                Converting quotation <strong className="text-slate-800">{proformaTarget.number}</strong> to a ProForma Invoice.
              </p>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  HSN Code <span className="text-slate-400 font-normal">(Optional)</span>
                </label>
                <input
                  value={hsnCode}
                  onChange={(e) => setHsnCode(e.target.value)}
                  className="input-field"
                  placeholder="e.g. 998314"
                  maxLength={40}
                />
              </div>
              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setProformaTarget(null)}
                  className="h-10 w-10 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-100 inline-flex items-center justify-center cursor-pointer"
                  title="Cancel"
                  aria-label="Cancel"
                >
                  <X className="h-4 w-4" />
                </button>
                <button
                  type="submit"
                  disabled={convertToProformaMut.isPending}
                  className="h-10 px-4 rounded-xl bg-blue-700 text-white hover:bg-blue-800 inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                  title="Convert to ProForma Invoice"
                  aria-label="Convert to ProForma Invoice"
                >
                  <Receipt className="h-4 w-4" />
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      <SendToConnectionModal
        open={Boolean(sendTargetQuote)}
        title="Send Quotation via App"
        subtitle={sendTargetQuote ? `${sendTargetQuote.number}${sendTargetQuote.customer_name ? ` • ${sendTargetQuote.customer_name}` : ''}` : ''}
        sending={sendViaAppMut.isPending}
        onClose={() => setSendTargetQuote(null)}
        onSend={(recipientUserId, recipientName) => {
          if (!sendTargetQuote) return;
          sendViaAppMut.mutate({ id: sendTargetQuote.id, recipient_user_id: recipientUserId, recipient_name: recipientName });
        }}
      />

      <ConfirmDeleteModal
        open={Boolean(confirmDeleteQuote)}
        title="Delete Quotation"
        itemName={confirmDeleteQuote?.number}
        loading={deleteMut.isPending}
        onCancel={() => setConfirmDeleteQuote(null)}
        onConfirm={() => confirmDeleteQuote && deleteMut.mutate(confirmDeleteQuote.id)}
      />
    </div>
  );
}
