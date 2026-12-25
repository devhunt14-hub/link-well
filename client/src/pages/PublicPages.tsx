import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api } from '../lib/api';
import { useAuthStore } from '../store/authStore';
import { BrandLogo, useSiteConfig } from '../lib/siteConfig';
import { Building2, CheckCircle2, Flag, Globe, Mail, Phone, UserPlus, XCircle } from 'lucide-react';
import { QuotationDocumentView } from '../components/QuotationDocumentView';
import { ReportUserModal } from '../components/ReportUserModal';

export function StaticInfoPage({ title, subtitle, body }: { title: string; subtitle: string; body: string[] }) {
  const siteConfig = useSiteConfig();
  return (
    <div className="min-h-dvh bg-slate-50">
      <header className="bg-white border-b border-slate-200 safe-top">
        <div className="max-w-5xl mx-auto px-4 h-16 flex items-center justify-between">
          <Link to="/" className="flex items-center gap-2 font-bold text-xl text-blue-700">
            <BrandLogo config={siteConfig} size="sm" />
            <span>{siteConfig.app_name}</span>
          </Link>
          <div className="flex gap-3">
            <Link to="/login" className="text-sm font-semibold text-slate-600 px-3 py-2">Sign In</Link>
            <Link to="/register" className="btn-primary text-sm px-4 py-2">Get Started</Link>
          </div>
        </div>
      </header>
      <main className="max-w-4xl mx-auto px-4 py-12 space-y-6">
        <div className="card p-8 space-y-4">
          <h1 className="text-3xl font-extrabold text-slate-900">{title}</h1>
          <p className="text-blue-700 font-medium">{subtitle}</p>
          <div className="space-y-3 text-slate-600 leading-relaxed pt-2">
            {body.map((p, i) => (
              <p key={i}>{p}</p>
            ))}
          </div>
        </div>
      </main>
    </div>
  );
}

export function PricingPage() {
  const siteConfig = useSiteConfig();
  const plans = [
    { name: 'Starter', price: '₹0', period: '/month', features: ['100 Contacts', 'Personal QR Business Card', 'Meeting Alarms & Snooze', '15 Quotations / month'] },
    { name: 'Growth Pro', price: '₹499', period: '/month', popular: true, features: ['5,000 Contacts', 'Unlimited Networking Events', 'GST Quotations & Revisions', 'Invoices & Payment Tracking', 'AI Assistant & Card OCR'] },
    { name: 'Enterprise', price: '₹1,499', period: '/month', features: ['Unlimited Contacts & Leads', 'Custom Quotation Branding', 'Full Analytics & Excel Exports', 'Priority Support & Admin Controls'] },
  ];
  return (
    <div className="min-h-dvh bg-slate-50">
      <header className="bg-white border-b border-slate-200 safe-top">
        <div className="max-w-6xl mx-auto px-4 h-16 flex items-center justify-between">
          <Link to="/" className="flex items-center gap-2 font-bold text-xl text-blue-700">
            <BrandLogo config={siteConfig} size="sm" />
            <span>{siteConfig.app_name}</span>
          </Link>
          <Link to="/register" className="btn-primary text-sm px-4 py-2">Start Free</Link>
        </div>
      </header>
      <main className="max-w-6xl mx-auto px-4 py-14">
        <div className="text-center mb-10">
          <h1 className="text-3xl font-extrabold text-slate-900">Simple, Transparent Pricing</h1>
          <p className="text-slate-600 mt-2">Start free and scale as your business network grows.</p>
        </div>
        <div className="grid md:grid-cols-3 gap-6">
          {plans.map((p) => (
            <div key={p.name} className={`card p-7 flex flex-col ${p.popular ? 'border-2 border-blue-700 shadow-lg' : ''}`}>
              {p.popular && <span className="self-start text-xs font-bold uppercase px-2.5 py-1 rounded-full bg-blue-100 text-blue-800 mb-3">Most Popular</span>}
              <h2 className="text-xl font-bold">{p.name}</h2>
              <p className="mt-3 text-3xl font-extrabold text-slate-900">{p.price}<span className="text-sm font-normal text-slate-500">{p.period}</span></p>
              <ul className="mt-6 space-y-2.5 flex-1">
                {p.features.map((f) => (
                  <li key={f} className="flex items-center gap-2 text-sm text-slate-700">
                    <CheckCircle2 className="h-4 w-4 text-blue-700 shrink-0" /> {f}
                  </li>
                ))}
              </ul>
              <Link to="/register" className="btn-primary text-center py-3 mt-6 text-sm">Get Started</Link>
            </div>
          ))}
        </div>
      </main>
    </div>
  );
}

export function PublicQrProfilePage() {
  const { token } = useParams();
  const user = useAuthStore((s) => s.user);
  const [profile, setProfile] = useState<any>(() => {
    if (!token) return null;
    try {
      const cached = sessionStorage.getItem(`lw_qr_${token}`);
      return cached ? JSON.parse(cached) : null;
    } catch {
      return null;
    }
  });
  const [error, setError] = useState('');
  const [sent, setSent] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [reportMsg, setReportMsg] = useState('');

  useEffect(() => {
    if (!token) return;
    let active = true;
    api<{ profile: any }>(`/qr/public/${token}`)
      .then((res) => {
        if (!active) return;
        setProfile(res.profile);
        setError('');
        try {
          sessionStorage.setItem(`lw_qr_${token}`, JSON.stringify(res.profile));
        } catch {}
      })
      .catch((err) => {
        if (!active) return;
        setError((prev) => (prev ? prev : err.message || 'Profile unavailable'));
      });
    return () => {
      active = false;
    };
  }, [token]);

  const handleConnect = async () => {
    if (!profile) return;
    try {
      await api('/network/requests', {
        method: 'POST',
        body: JSON.stringify({ recipientId: profile.user_id }),
      });
      setSent(true);
    } catch (err: any) {
      setError(err.message);
    }
  };

  return (
    <div className="min-h-dvh bg-slate-50 flex items-center justify-center p-4">
      <div className="relative overflow-hidden w-full max-w-md card p-7">
        {/* Transparent background Lead Note logo watermark */}
        <img
          src="/leadnote-watermark.png"
          alt=""
          aria-hidden="true"
          decoding="async"
          className="pointer-events-none select-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-64 h-64 object-contain opacity-[0.09]"
        />
        <div className="relative z-10 space-y-5">
        <div className="flex items-center justify-between">
          <span className="text-xs font-bold uppercase text-blue-700">Lead Note Digital Card</span>
          <Link to="/" className="text-xs text-slate-500 hover:text-blue-700">Lead Note</Link>
        </div>
        {error && !profile ? (
          <div className="p-4 rounded-xl bg-red-50 text-red-700 text-sm">{error}</div>
        ) : !profile ? (
          <div className="py-4 space-y-4 animate-pulse">
            <div className="h-24 w-24 rounded-full bg-slate-200 mx-auto" />
            <div className="h-6 w-44 rounded-lg bg-slate-200 mx-auto" />
            <div className="h-4 w-32 rounded-lg bg-slate-100 mx-auto" />
            <div className="h-14 w-full rounded-xl bg-slate-100 mt-4" />
            <div className="space-y-2.5 pt-2">
              <div className="h-4 w-3/4 rounded bg-slate-100" />
              <div className="h-4 w-2/3 rounded bg-slate-100" />
            </div>
            <div className="h-11 w-full rounded-xl bg-slate-200 mt-4" />
          </div>
        ) : (
          <>
            <div className="text-center space-y-2">
              <div className="h-24 w-24 rounded-full bg-blue-700 text-white text-3xl font-bold flex items-center justify-center mx-auto overflow-hidden border-4 border-white shadow-md">
                {profile.avatar_url ? (
                  <img
                    src={profile.avatar_url}
                    alt={profile.name || 'Profile photo'}
                    decoding="async"
                    fetchPriority="high"
                    className="h-full w-full object-cover"
                  />
                ) : (
                  profile.name?.charAt(0)?.toUpperCase()
                )}
              </div>
              <h1 className="text-2xl font-bold text-slate-900">{profile.name}</h1>
              {profile.designation && <p className="text-sm font-medium text-blue-700">{profile.designation}</p>}
              {profile.business_name && (
                <p className="inline-flex items-center gap-1.5 text-sm text-slate-600">
                  <Building2 className="h-4 w-4" /> {profile.business_name}
                </p>
              )}
            </div>

            {profile.services_offered && (
              <div className="p-3.5 rounded-xl bg-blue-50 text-xs text-blue-900">
                <strong className="block mb-1">Services Offered</strong>
                {profile.services_offered}
              </div>
            )}

            <div className="space-y-2 text-sm text-slate-700">
              {profile.email && <div className="flex items-center gap-2"><Mail className="h-4 w-4 text-blue-700" /> {profile.email}</div>}
              {profile.phone && <div className="flex items-center gap-2"><Phone className="h-4 w-4 text-blue-700" /> {profile.phone}</div>}
              {profile.website && <div className="flex items-center gap-2"><Globe className="h-4 w-4 text-blue-700" /> <a href={profile.website} target="_blank" rel="noreferrer" className="text-blue-700 underline">{profile.website}</a></div>}
            </div>

            {user ? (
              user.id !== profile.user_id && (
                <div className="space-y-2">
                  {sent ? (
                    <div className="p-3 rounded-xl bg-emerald-50 text-emerald-800 text-sm font-semibold text-center">
                      Connection Request Sent!
                    </div>
                  ) : (
                    <button type="button" onClick={handleConnect} className="btn-primary w-full py-3 text-sm flex items-center justify-center gap-2 cursor-pointer">
                      <UserPlus className="h-4 w-4" /> Connect on Lead Note
                    </button>
                  )}
                  {reportMsg ? (
                    <p className="text-xs text-emerald-700 text-center font-semibold">{reportMsg}</p>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setReportOpen(true)}
                      className="w-full py-2 text-xs font-semibold text-red-600 hover:bg-red-50 rounded-xl inline-flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Flag className="h-3.5 w-3.5" /> Report User
                    </button>
                  )}
                  <ReportUserModal
                    open={reportOpen}
                    reportedUserId={profile.user_id}
                    reportedName={profile.name}
                    onClose={() => setReportOpen(false)}
                    onSubmitted={(msg) => setReportMsg(msg)}
                  />
                </div>
              )
            ) : (
              <Link to="/register" className="btn-primary w-full py-3 text-sm flex items-center justify-center gap-2">
                <UserPlus className="h-4 w-4" /> Join Lead Note to Connect
              </Link>
            )}
              </>
            )}
        </div>
      </div>
    </div>
  );
}

export function PublicQuotationPage() {
  const { shareToken } = useParams();
  const user = useAuthStore((s) => s.user);
  const token = useAuthStore((s) => s.token);
  const [data, setData] = useState<any>(null);
  const [error, setError] = useState('');
  const [name, setName] = useState('');
  const [comments, setComments] = useState('');
  const [signature, setSignature] = useState('');
  const [done, setDone] = useState('');

  useEffect(() => {
    if (!shareToken || !user || !token) return;
    api(`/quotations/public/${shareToken}`)
      .then((res) => {
        setData(res);
        setName(res.quotation?.customer_name || user.full_name || '');
      })
      .catch((err) => setError(err.message || 'Quotation not found'));
  }, [shareToken, user, token]);

  const respond = async (decision: 'accepted' | 'rejected') => {
    try {
      await api(`/quotations/public/${shareToken}/respond`, {
        method: 'POST',
        body: JSON.stringify({ decision, customer_name: name, customer_comments: comments, signature_text: signature || name }),
      });
      setDone(decision);
    } catch (err: any) {
      setError(err.message);
    }
  };

  if (!user || !token) {
    const returnPath = `/q/${shareToken || ''}`;
    return (
      <div className="min-h-dvh bg-slate-50 flex items-center justify-center p-4">
        <div className="card w-full max-w-md p-7 text-center space-y-4">
          <div className="h-14 w-14 rounded-2xl bg-blue-100 text-blue-700 flex items-center justify-center mx-auto font-extrabold text-xl">
            LN
          </div>
          <h1 className="text-xl font-bold text-slate-900">Sign in to View Quotation</h1>
          <p className="text-sm text-slate-600 leading-relaxed">
            For security and response tracking, please register or sign in to Lead Note to view, agree, or disagree with this quotation.
          </p>
          <div className="flex flex-col sm:flex-row gap-2.5 pt-2">
            <Link
              to={`/register?next=${encodeURIComponent(returnPath)}`}
              onClick={() => sessionStorage.setItem('lw_redirect_after_auth', returnPath)}
              className="btn-primary flex-1 py-2.5 text-sm font-semibold"
            >
              Register Free
            </Link>
            <Link
              to={`/login?next=${encodeURIComponent(returnPath)}`}
              onClick={() => sessionStorage.setItem('lw_redirect_after_auth', returnPath)}
              className="flex-1 py-2.5 rounded-xl border border-slate-300 text-slate-700 font-semibold text-sm hover:bg-slate-50"
            >
              Sign In
            </Link>
          </div>
        </div>
      </div>
    );
  }

  if (error) return <div className="min-h-dvh flex items-center justify-center p-4 text-red-600">{error}</div>;
  if (!data) return <div className="min-h-dvh flex items-center justify-center p-4 text-slate-500">Loading quotation...</div>;

  const { quotation: q, items, business } = data;

  const fromDetails =
    q.from_details ||
    [
      business?.business_name || q.prepared_by,
      business?.address,
      [business?.business_phone, business?.business_email].filter(Boolean).join(' | '),
      business?.gstin ? `GSTIN: ${business.gstin}` : '',
    ]
      .filter(Boolean)
      .join('\n');

  return (
    <div className="min-h-dvh bg-slate-50 py-6 px-3 sm:px-4">
      <div className="max-w-3xl mx-auto space-y-5">
        <QuotationDocumentView
          quotationNumber={q.quotation_number}
          issuedDate={q.quotation_date}
          validDate={q.valid_until}
          fromDetails={fromDetails}
          billToName={q.customer_name}
          billToBusiness={q.business_name}
          billToPhone={q.phone}
          billToEmail={q.email}
          billToAddress={q.billing_address}
          billToGstin={q.customer_gstin}
          currency={q.currency}
          gstMode={q.gst_mode}
          items={items || []}
          subtotal={Number(q.subtotal || 0)}
          cgstAmount={Number(q.cgst_amount || 0)}
          sgstAmount={Number(q.sgst_amount || 0)}
          igstAmount={Number(q.igst_amount || 0)}
          discountAmount={Number(q.item_discount_total || 0) + Number(q.overall_discount || 0)}
          additionalCharges={Number(q.additional_charges || 0)}
          grandTotal={Number(q.grand_total || 0)}
          termsAndConditions={q.terms_and_conditions}
          footerAction={
            done || ['accepted', 'rejected'].includes(q.status) ? (
              <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm font-semibold text-center">
                Quotation status recorded as: {(done || q.status).toUpperCase()}
              </div>
            ) : (
              <div className="border-t border-slate-200 pt-5 space-y-3">
                <h3 className="font-bold text-sm">Customer Acceptance / Response</h3>
                <div className="grid sm:grid-cols-2 gap-3">
                  <input value={name} onChange={(e) => setName(e.target.value)} className="input-field" placeholder="Your Full Name" />
                  <input value={signature} onChange={(e) => setSignature(e.target.value)} className="input-field" placeholder="Digital Signature (Type Name)" />
                </div>
                <textarea rows={2} value={comments} onChange={(e) => setComments(e.target.value)} className="input-field" placeholder="Optional comments or notes..." />
                <div className="flex flex-col sm:flex-row gap-3">
                  <button type="button" onClick={() => respond('accepted')} className="btn-primary flex-1 py-3 text-sm flex items-center justify-center gap-2 cursor-pointer">
                    <CheckCircle2 className="h-4 w-4" /> Accept Quotation
                  </button>
                  <button type="button" onClick={() => respond('rejected')} className="flex-1 py-3 rounded-xl border border-red-300 text-red-700 font-semibold text-sm flex items-center justify-center gap-2 hover:bg-red-50 cursor-pointer">
                    <XCircle className="h-4 w-4" /> Reject
                  </button>
                </div>
              </div>
            )
          }
        />
      </div>
    </div>
  );
}
