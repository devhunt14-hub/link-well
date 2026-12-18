import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api } from '../lib/api';
import { useAuthStore } from '../store/authStore';
import { BrandLogo, useSiteConfig } from '../lib/siteConfig';
import { Building2, CheckCircle2, Globe, Mail, Phone, UserPlus, XCircle } from 'lucide-react';

export function StaticInfoPage({ title, subtitle, body }: { title: string; subtitle: string; body: string[] }) {
  const siteConfig = useSiteConfig();
  return (
    <div className="min-h-screen bg-slate-50">
      <header className="bg-white border-b border-slate-200">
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
    <div className="min-h-screen bg-slate-50">
      <header className="bg-white border-b border-slate-200">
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
  const [profile, setProfile] = useState<any>(null);
  const [error, setError] = useState('');
  const [sent, setSent] = useState(false);

  useEffect(() => {
    if (!token) return;
    api<{ profile: any }>(`/qr/public/${token}`)
      .then((res) => setProfile(res.profile))
      .catch((err) => setError(err.message || 'Profile unavailable'));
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
    <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
      <div className="w-full max-w-md card p-7 space-y-5">
        <div className="flex items-center justify-between">
          <span className="text-xs font-bold uppercase text-blue-700">LinkWell Digital Card</span>
          <Link to="/" className="text-xs text-slate-500 hover:text-blue-700">LinkWell</Link>
        </div>
        {error ? (
          <div className="p-4 rounded-xl bg-red-50 text-red-700 text-sm">{error}</div>
        ) : !profile ? (
          <p className="text-sm text-slate-500 py-8 text-center">Loading profile...</p>
        ) : (
          <>
            <div className="text-center space-y-2">
              <div className="h-20 w-20 rounded-2xl bg-blue-700 text-white text-3xl font-bold flex items-center justify-center mx-auto">
                {profile.name?.charAt(0)?.toUpperCase()}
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
                sent ? (
                  <div className="p-3 rounded-xl bg-emerald-50 text-emerald-800 text-sm font-semibold text-center">
                    Connection Request Sent!
                  </div>
                ) : (
                  <button type="button" onClick={handleConnect} className="btn-primary w-full py-3 text-sm flex items-center justify-center gap-2 cursor-pointer">
                    <UserPlus className="h-4 w-4" /> Connect on LinkWell
                  </button>
                )
              )
            ) : (
              <Link to="/register" className="btn-primary w-full py-3 text-sm flex items-center justify-center gap-2">
                <UserPlus className="h-4 w-4" /> Join LinkWell to Connect
              </Link>
            )}
          </>
        )}
      </div>
    </div>
  );
}

export function PublicQuotationPage() {
  const { shareToken } = useParams();
  const [data, setData] = useState<any>(null);
  const [error, setError] = useState('');
  const [name, setName] = useState('');
  const [comments, setComments] = useState('');
  const [signature, setSignature] = useState('');
  const [done, setDone] = useState('');

  useEffect(() => {
    if (!shareToken) return;
    api(`/quotations/public/${shareToken}`)
      .then((res) => {
        setData(res);
        setName(res.quotation?.customer_name || '');
      })
      .catch((err) => setError(err.message || 'Quotation not found'));
  }, [shareToken]);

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

  if (error) return <div className="min-h-screen flex items-center justify-center p-4 text-red-600">{error}</div>;
  if (!data) return <div className="min-h-screen flex items-center justify-center p-4 text-slate-500">Loading quotation...</div>;

  const { quotation: q, items, business } = data;

  return (
    <div className="min-h-screen bg-slate-50 py-8 px-4">
      <div className="max-w-3xl mx-auto card p-6 sm:p-8 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-5">
          <div>
            <h1 className="text-2xl font-bold text-blue-800">{business?.business_name || 'LinkWell Business'}</h1>
            {business?.gstin && <p className="text-xs text-slate-500">GSTIN: {business.gstin}</p>}
          </div>
          <div className="sm:text-right">
            <p className="text-lg font-bold text-slate-900">{q.quotation_number}</p>
            <p className="text-xs text-slate-500">Date: {q.quotation_date} • Valid Until: {q.valid_until}</p>
            <span className="inline-block mt-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-blue-100 text-blue-800 uppercase">{done || q.status}</span>
          </div>
        </div>

        <div className="text-sm">
          <p className="text-xs font-semibold text-slate-500 uppercase">Prepared For</p>
          <p className="font-bold text-slate-900">{q.customer_name}</p>
          {q.business_name && <p className="text-slate-600">{q.business_name}</p>}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500">
              <tr>
                <th className="p-3">Item</th>
                <th className="p-3 text-right">Qty</th>
                <th className="p-3 text-right">Price</th>
                <th className="p-3 text-right">Tax</th>
                <th className="p-3 text-right">Total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {items.map((it: any) => (
                <tr key={it.id}>
                  <td className="p-3 font-medium">{it.item_name}</td>
                  <td className="p-3 text-right">{it.quantity}</td>
                  <td className="p-3 text-right">{q.currency} {it.unit_price}</td>
                  <td className="p-3 text-right">{it.tax_rate}%</td>
                  <td className="p-3 text-right font-semibold">{q.currency} {it.line_total}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="flex flex-col items-end space-y-1 text-sm border-t border-slate-200 pt-4">
          <p>Subtotal: <strong>{q.currency} {q.subtotal}</strong></p>
          {Number(q.cgst_amount) > 0 && <p>CGST: {q.currency} {q.cgst_amount}</p>}
          {Number(q.sgst_amount) > 0 && <p>SGST: {q.currency} {q.sgst_amount}</p>}
          {Number(q.igst_amount) > 0 && <p>IGST: {q.currency} {q.igst_amount}</p>}
          <p className="text-lg font-extrabold text-blue-800 pt-1">Grand Total: {q.currency} {q.grand_total}</p>
        </div>

        {done || ['accepted', 'rejected'].includes(q.status) ? (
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
        )}
      </div>
    </div>
  );
}
