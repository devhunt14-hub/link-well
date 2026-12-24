import { FormEvent, ReactNode, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { api } from '../lib/api';
import { useAuthStore } from '../store/authStore';
import { COUNTRY_CODES } from '../lib/countryCodes';
import { validateOriginalEmail } from '../lib/share';
import { BrandLogo, useSiteConfig } from '../lib/siteConfig';
import { ArrowRight, BellRing, Camera, Compass, Download, Eye, EyeOff, Lock, Mail, Mic, Phone, QrCode, Share, ShieldCheck, TrendingUp, User, X } from 'lucide-react';

const SHOWCASE_CARDS = [
  {
    id: 'leads',
    badge: 'LEADS',
    subtitle: 'Sales Pipeline',
    title: 'New Lead → Won',
    desc: 'Convert contacts into customers',
    footer: 'Tap for next • 1 / 3',
    icon: TrendingUp,
  },
  {
    id: 'qr',
    badge: 'SMART QR',
    subtitle: 'Instant Connect',
    title: 'Digital Card',
    desc: 'Scan & save contacts in 1 tap',
    footer: 'Tap for next • 2 / 3',
    icon: QrCode,
  },
  {
    id: 'alarms',
    badge: 'ALARM',
    subtitle: '10:00 AM Reminder',
    title: 'Meeting Alerts',
    desc: 'Snooze & never miss a follow-up',
    footer: 'Tap for next • 3 / 3',
    icon: BellRing,
  },
];

function ShowcaseCollage({ compact = false }: { compact?: boolean }) {
  const [activeIndex, setActiveIndex] = useState(0);

  const handleCardClick = (idx: number) => {
    if (idx === activeIndex) {
      setActiveIndex((prev) => (prev + 1) % SHOWCASE_CARDS.length);
    } else {
      setActiveIndex(idx);
    }
  };

  return (
    <div className="flex flex-col items-center gap-2.5 animate-fade-up-d2 select-none">
      <div
        className={`relative flex items-center justify-center mx-auto ${
          compact ? 'h-48 w-64 scale-90' : 'h-64 w-80'
        }`}
      >
        {SHOWCASE_CARDS.map((card, idx) => {
          const offset = (idx - activeIndex + SHOWCASE_CARDS.length) % SHOWCASE_CARDS.length;
          const isCenter = offset === 0;
          const isRight = offset === 1;
          const Icon = card.icon;

          const positionClasses = isCenter
            ? 'z-20 translate-x-0 translate-y-0 rotate-0 scale-100 bg-blue-700 text-white shadow-2xl shadow-blue-900/25 border-transparent'
            : isRight
            ? 'z-10 translate-x-16 sm:translate-x-20 translate-y-3 rotate-12 scale-90 bg-white text-slate-900 border-slate-200 shadow-lg hover:rotate-6'
            : 'z-10 -translate-x-16 sm:-translate-x-20 translate-y-3 -rotate-12 scale-90 bg-white text-slate-900 border-slate-200 shadow-lg hover:-rotate-6';

          return (
            <button
              key={card.id}
              type="button"
              onClick={() => handleCardClick(idx)}
              className={`absolute w-40 h-52 sm:w-44 sm:h-56 rounded-3xl border p-4 flex flex-col justify-between text-left cursor-pointer transition-all duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] ${positionClasses}`}
            >
              <div className="flex items-center justify-between w-full">
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                    isCenter ? 'bg-red-600 text-white' : 'bg-blue-50 text-blue-700'
                  }`}
                >
                  {card.badge}
                </span>
                <Icon className={`h-4 w-4 ${isCenter ? 'text-blue-100' : 'text-red-600'}`} />
              </div>

              <div className="space-y-0.5">
                <p className={`text-[10px] font-semibold ${isCenter ? 'text-blue-200' : 'text-slate-400'}`}>
                  {card.subtitle}
                </p>
                <p className="text-sm font-extrabold leading-snug">{card.title}</p>
                <p className={`text-[10px] ${isCenter ? 'text-blue-100' : 'text-slate-500'}`}>{card.desc}</p>
              </div>

              <div
                className={`py-1.5 px-2 rounded-xl text-[10px] font-bold text-center ${
                  isCenter ? 'bg-white/15 text-white' : 'bg-slate-100 text-slate-600'
                }`}
              >
                {card.footer}
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}

function AuthSplitShell({ children }: { children: ReactNode }) {
  const siteConfig = useSiteConfig();
  return (
    <div className="min-h-dvh bg-white lg:grid lg:grid-cols-2">
      {/* Left Desktop Showcase Panel (50/50 split in Red-Blue-White) */}
      <div className="hidden lg:flex flex-col justify-between p-10 xl:p-14 bg-slate-50 border-r border-slate-200 relative overflow-hidden">
        <div className="pointer-events-none absolute -top-24 -left-24 h-80 w-80 rounded-full bg-red-500/10 blur-3xl animate-float-slow" />
        <div className="pointer-events-none absolute -bottom-24 -right-24 h-96 w-96 rounded-full bg-blue-600/10 blur-3xl animate-float-slow" style={{ animationDelay: '2s' }} />

        <div className="relative z-10 flex items-center gap-2.5 animate-fade-up">
          <BrandLogo config={siteConfig} size="lg" />
          <span className="font-bold text-xl text-slate-900 tracking-tight">{siteConfig.app_name}</span>
        </div>

        <div className="relative z-10 my-auto flex flex-col items-center text-center max-w-lg mx-auto space-y-8">
          <h2 className="text-3xl xl:text-4xl font-extrabold text-slate-900 leading-tight tracking-tight animate-fade-up-d1">
            Grow every connection into{' '}
            <span className="text-red-600">
              real business.
            </span>
          </h2>
          <ShowcaseCollage />
        </div>

        <p className="relative z-10 text-xs text-slate-400 text-center">
          {siteConfig.tagline}
        </p>
      </div>

      {/* Right Auth Column */}
      <div className="relative flex flex-col justify-center items-center px-5 py-[max(1.75rem,env(safe-area-inset-top))] pb-[max(2rem,env(safe-area-inset-bottom))] sm:p-10 bg-white overflow-hidden">
        <div className="lg:hidden pointer-events-none absolute -top-20 -left-20 h-64 w-64 rounded-full bg-red-500/10 blur-3xl animate-float-slow" />
        <div className="lg:hidden pointer-events-none absolute -bottom-20 -right-20 h-64 w-64 rounded-full bg-blue-600/10 blur-3xl animate-float-slow" />
        <div className="relative z-10 w-full max-w-[380px] space-y-5 animate-fade-up">
          {children}
        </div>
      </div>
    </div>
  );
}

export function LoginPage() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [downloadOpen, setDownloadOpen] = useState(false);
  const [downloadTab, setDownloadTab] = useState<'chrome' | 'ios'>(() =>
    /iPad|iPhone|iPod/i.test(navigator.userAgent) ? 'ios' : 'chrome'
  );
  const [installPrompt, setInstallPrompt] = useState<any>(null);
  const [guideOpen, setGuideOpen] = useState(false);
  const [guideTab, setGuideTab] = useState<'tour' | 'permissions'>('tour');

  useEffect(() => {
    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e);
    };
    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    return () => window.removeEventListener('beforeinstallprompt', onBeforeInstall);
  }, []);
  const [countryCode, setCountryCode] = useState('+91');
  const [showPass, setShowPass] = useState(false);
  const [showConfirmPass, setShowConfirmPass] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const nextUrl = searchParams.get('next');
  const setAuth = useAuthStore((s) => s.setAuth);
  const siteConfig = useSiteConfig();

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await api<{ token: string; user: any }>('/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      });
      setAuth(res.user, res.token);
      if (nextUrl && nextUrl.startsWith('/')) {
        navigate(nextUrl);
      } else if (res.user.role === 'admin') {
        navigate('/admin');
      } else {
        navigate(res.user.onboarding_completed ? '/dashboard' : '/onboarding');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Login failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthSplitShell>
      {/* Mobile Animated Header + Centered Headline + Fanned Collage */}
      <div className="lg:hidden flex flex-col items-center text-center space-y-3 animate-fade-up-d1">
        <div className="inline-flex items-center justify-center gap-2">
          <BrandLogo config={siteConfig} size="lg" />
          <span className="font-bold text-xl text-slate-900 tracking-tight">{siteConfig.app_name}</span>
        </div>

        <h2 className="text-[22px] font-extrabold text-slate-900 leading-snug tracking-tight text-center">
          Grow every connection <br />
          into{' '}
          <span className="text-red-600">
            real business.
          </span>
        </h2>

        <ShowcaseCollage compact />
      </div>

      {/* Centered Pill & Welcome Heading */}
      <div className="flex flex-col items-center text-center space-y-1.5 animate-fade-up-d1">
        <span className="inline-flex items-center justify-center px-3.5 py-1 rounded-full bg-blue-50 border border-blue-100 text-[10px] font-bold uppercase tracking-wider text-blue-700">
          {siteConfig.login_badge}
        </span>
        <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight text-center">{siteConfig.login_headline}</h1>
      </div>

      {error && (
        <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs font-medium text-red-700 text-center animate-fade-up">
          {error}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-3.5 animate-fade-up-d2">
        <div>
          <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1.5">
            Username or Email
          </label>
          <div className="relative group">
            <Mail className="h-4 w-4 text-slate-400 group-focus-within:text-blue-600 transition-colors absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="input-field pl-10 py-3 rounded-2xl bg-slate-50 focus:bg-white"
              placeholder="Enter your username"
            />
          </div>
        </div>

        <div>
          <div className="flex items-center justify-between mb-1.5">
            <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Password
            </label>
            <Link
              to="/reset-password"
              className="text-[11px] font-semibold text-blue-700 hover:underline"
            >
              Reset password?
            </Link>
          </div>
          <div className="relative group">
            <Lock className="h-4 w-4 text-slate-400 group-focus-within:text-blue-600 transition-colors absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type={showPassword ? 'text' : 'password'}
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="input-field pl-10 pr-10 py-3 rounded-2xl bg-slate-50 focus:bg-white"
              placeholder="••••••••"
            />
            <button
              type="button"
              onClick={() => setShowPassword(!showPassword)}
              className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
              aria-label="Toggle password visibility"
            >
              {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
        </div>

        <button
          type="submit"
          disabled={loading}
          className="btn-primary w-full py-3.5 rounded-full text-sm font-bold shadow-md shadow-blue-600/20 flex items-center justify-center gap-2 cursor-pointer transition-transform hover:-translate-y-0.5"
        >
          {loading ? 'Signing in...' : <>Log in <ArrowRight className="h-4 w-4" /></>}
        </button>
      </form>

      <div className="pt-1 space-y-3 animate-fade-up-d3">
        <div className="border-t border-slate-100" />
        <Link
          to={nextUrl ? `/register?next=${encodeURIComponent(nextUrl)}` : '/register'}
          className="w-full py-3 rounded-full border border-blue-600 text-blue-700 hover:bg-blue-50 text-xs font-bold flex items-center justify-center transition"
        >
          Create new account
        </Link>
        <button
          type="button"
          onClick={() => setDownloadOpen(true)}
          className="flex w-full items-center justify-center gap-2 rounded-xl bg-blue-50 px-4 py-3 text-sm font-semibold text-blue-800 hover:bg-blue-100 transition cursor-pointer"
        >
          <Download size={17} />
          Install Lead Note
        </button>
        <button
          type="button"
          onClick={() => {
            setGuideTab('tour');
            setGuideOpen(true);
          }}
          className="w-full py-3 rounded-full border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 text-xs font-bold flex items-center justify-center gap-2 transition cursor-pointer"
        >
          <Compass className="h-4 w-4 text-blue-700" />
          App Tour &amp; Permissions Guide
        </button>
      </div>

      {downloadOpen &&
        createPortal(
          <div className="fixed inset-0 z-[95] bg-slate-200/70 backdrop-blur-sm flex items-center justify-center p-4 ios-modal-overlay" onClick={() => setDownloadOpen(false)}>
            <div
              className="w-[min(92vw,410px)] bg-white border border-slate-200 rounded-3xl p-5 text-left text-slate-900 shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <header className="flex items-center gap-3">
                <img src="/leadnote-logo.png" alt="Lead Note" className="size-11 rounded-xl" />
                <h2 className="flex-1 text-lg font-bold text-slate-900">Install Lead Note</h2>
                <button
                  type="button"
                  onClick={() => setDownloadOpen(false)}
                  aria-label="Close"
                  className="p-2 text-slate-600 hover:text-slate-900 cursor-pointer"
                >
                  <X size={19} />
                </button>
              </header>

              <div className="my-5 flex rounded-xl bg-slate-100 p-1 text-sm font-semibold">
                <button
                  type="button"
                  aria-pressed={downloadTab === 'ios'}
                  onClick={() => setDownloadTab('ios')}
                  className={`flex-1 rounded-lg py-2 cursor-pointer transition ${
                    downloadTab === 'ios' ? 'bg-white text-blue-700 shadow-sm ring-1 ring-blue-500/60' : 'text-slate-700'
                  }`}
                >
                  iPhone &amp; iPad
                </button>
                <button
                  type="button"
                  aria-pressed={downloadTab === 'chrome'}
                  onClick={() => setDownloadTab('chrome')}
                  className={`flex-1 rounded-lg py-2 cursor-pointer transition ${
                    downloadTab === 'chrome' ? 'bg-white text-blue-700 shadow-sm ring-1 ring-blue-500/60' : 'text-slate-700'
                  }`}
                >
                  Android &amp; Chrome
                </button>
              </div>

              {downloadTab === 'chrome' && installPrompt && (
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await installPrompt.prompt();
                      setInstallPrompt(null);
                    } catch {}
                  }}
                  className="btn-primary mb-4 w-full py-2.5 cursor-pointer"
                >
                  Install now
                </button>
              )}

              <ol className="space-y-4 text-sm leading-6 text-slate-800">
                {(downloadTab === 'ios' ? [
                  <>Open this page in <b>Safari</b>. Tap <Share size={17} className="inline text-blue-700" /> <b>Share</b> in the toolbar or under More.</>,
                  <>Scroll down to <b>Add to Home Screen</b>. If missing, check Edit Actions.</>,
                  <>Turn on <b>Open as Web App</b> if shown, then tap <b>Add</b>.</>,
                ] : [
                  <>Open this page in <b>Chrome</b> and tap the <b>⋮</b> menu.</>,
                  <>Choose <b>Install app</b>, <b>Install and create shortcut</b> or <b>Add to Home screen</b>.</>,
                  <>Tap <b>Install</b> or <b>Add</b> to confirm.</>,
                ]).map((text, i) => (
                  <li key={i} className="flex gap-3">
                    <span className="size-6 shrink-0 rounded-full bg-blue-100 text-center font-bold text-blue-800">
                      {i + 1}
                    </span>
                    <span>{text}</span>
                  </li>
                ))}
              </ol>

              <p className="mt-5 rounded-xl bg-slate-50 p-3 text-xs leading-5 text-slate-600">
                Launch Lead Note from its new icon. You can enable reminders in Settings. An internet connection is required.
              </p>
            </div>
          </div>,
          document.body
        )}

      {guideOpen &&
        createPortal(
          <div className="fixed inset-0 z-[95] bg-slate-200/70 backdrop-blur-sm flex items-center justify-center p-4 ios-modal-overlay" onClick={() => setGuideOpen(false)}>
            <div
              className="w-full max-w-lg bg-white border border-slate-200 rounded-3xl p-5 sm:p-6 shadow-2xl max-h-[88dvh] flex flex-col space-y-4"
              onClick={(e) => e.stopPropagation()}
            >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3 shrink-0">
              <div>
                <h2 className="text-base sm:text-lg font-bold text-slate-900">How to Use Lead Note</h2>
                <p className="text-xs text-slate-500">Quick app tour &amp; required device permissions</p>
              </div>
              <button
                type="button"
                onClick={() => setGuideOpen(false)}
                aria-label="Close guide"
                className="p-2 rounded-xl bg-slate-100 text-slate-600 hover:bg-slate-200 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex rounded-xl bg-slate-100 p-1 text-xs font-semibold shrink-0">
              <button
                type="button"
                onClick={() => setGuideTab('tour')}
                className={`flex-1 rounded-lg py-2 cursor-pointer transition ${
                  guideTab === 'tour' ? 'bg-white text-blue-700 shadow-sm' : 'text-slate-600'
                }`}
              >
                App Tour
              </button>
              <button
                type="button"
                onClick={() => setGuideTab('permissions')}
                className={`flex-1 rounded-lg py-2 cursor-pointer transition ${
                  guideTab === 'permissions' ? 'bg-white text-blue-700 shadow-sm' : 'text-slate-600'
                }`}
              >
                Enable Permissions
              </button>
            </div>

            <div className="overflow-y-auto overscroll-contain space-y-3 pr-1 text-xs sm:text-sm text-slate-700">
              {guideTab === 'tour' ? (
                <>
                  <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-100 space-y-1">
                    <p className="font-bold text-slate-900">1. Add &amp; Scan Contacts</p>
                    <p className="text-xs text-slate-600 leading-5">
                      Save contacts manually, scan visiting cards live with OCR, and search anytime by name, company, or where you met.
                    </p>
                  </div>
                  <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-100 space-y-1">
                    <p className="font-bold text-slate-900">2. QR Networking &amp; Messaging</p>
                    <p className="text-xs text-slate-600 leading-5">
                      Share your personal QR code or scan someone&apos;s QR code to connect, chat, and make in-app audio calls.
                    </p>
                  </div>
                  <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-100 space-y-1">
                    <p className="font-bold text-slate-900">3. Meetings, Follow-ups &amp; Alarms</p>
                    <p className="text-xs text-slate-600 leading-5">
                      Schedule meetings and follow-ups with custom ringing alarms and notifications so you never miss a client follow-up.
                    </p>
                  </div>
                  <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-100 space-y-1">
                    <p className="font-bold text-slate-900">4. Leads, Quotations &amp; Invoices</p>
                    <p className="text-xs text-slate-600 leading-5">
                      Manage your leads pipeline, create multi-item GST quotations, convert them to ProForma Invoices (optional HSN) or Invoices, and download/share PDFs.
                    </p>
                  </div>
                </>
              ) : (
                <>
                  <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-100 space-y-1.5">
                    <p className="font-bold text-slate-900 flex items-center gap-1.5">
                      <Camera className="h-4 w-4 text-blue-700" /> Camera (QR Scanner &amp; Business Card OCR)
                    </p>
                    <p className="text-xs text-slate-600 leading-5">
                      <b>Chrome / Android:</b> Tap the lock/settings icon in the address bar → <b>Permissions</b> → set <b>Camera</b> to <b>Allow</b>.<br />
                      <b>iPhone / Safari:</b> Open iPhone <b>Settings → Safari → Camera → Allow</b> (or tap <b>aA / Page Settings</b> in Safari).
                    </p>
                  </div>
                  <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-100 space-y-1.5">
                    <p className="font-bold text-slate-900 flex items-center gap-1.5">
                      <BellRing className="h-4 w-4 text-blue-700" /> Notifications &amp; Meeting Alarms
                    </p>
                    <p className="text-xs text-slate-600 leading-5">
                      <b>Chrome / Android:</b> Tap <b>Allow</b> when prompted, or open address bar <b>Permissions → Notifications → Allow</b>.<br />
                      <b>iPhone / iOS:</b> First add Lead Note to Home Screen via Safari <b>Share → Add to Home Screen</b>, open the installed app, and tap <b>Allow</b> for notifications (or check <b>Settings → Notifications → Lead Note</b>).
                    </p>
                  </div>
                  <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-100 space-y-1.5">
                    <p className="font-bold text-slate-900 flex items-center gap-1.5">
                      <Mic className="h-4 w-4 text-blue-700" /> Microphone (Voice Calls &amp; Voice Notes)
                    </p>
                    <p className="text-xs text-slate-600 leading-5">
                      Allow Microphone access when starting a call or voice message, or enable it under <b>Site Settings → Microphone → Allow</b>.
                    </p>
                  </div>
                  <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-100 space-y-1.5">
                    <p className="font-bold text-slate-900 flex items-center gap-1.5">
                      <ShieldCheck className="h-4 w-4 text-blue-700" /> Photos / Storage (Profile, Cards &amp; Posters)
                    </p>
                    <p className="text-xs text-slate-600 leading-5">
                      Grant Photos/Media access when uploading profile pictures, event posters, or visiting card photos from your gallery.
                    </p>
                  </div>
                </>
              )}
            </div>
            </div>
          </div>,
          document.body
        )}
    </AuthSplitShell>
  );
}

export function RegisterPage() {
  const [form, setForm] = useState({
    fullName: '',
    email: '',
    mobile: '',
    password: '',
    confirmPassword: '',
  });
  const [countryCode, setCountryCode] = useState('+91');
  const [showPass, setShowPass] = useState(false);
  const [showConfirmPass, setShowConfirmPass] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const nextUrl = searchParams.get('next');
  const setAuth = useAuthStore((s) => s.setAuth);
  const siteConfig = useSiteConfig();

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    const emailErr = validateOriginalEmail(form.email);
    if (emailErr) {
      setError(emailErr);
      return;
    }
    if (form.password !== form.confirmPassword) {
      setError('Passwords do not match');
      return;
    }
    setLoading(true);
    try {
      const mobileVal = form.mobile.trim().startsWith('+')
        ? form.mobile.trim()
        : `${countryCode} ${form.mobile.trim()}`.trim();
      const res = await api<{ token: string; user: any }>('/auth/register', {
        method: 'POST',
        body: JSON.stringify({ ...form, email: form.email.trim().toLowerCase(), mobile: mobileVal }),
      });
      setAuth(res.user, res.token);
      if (nextUrl && nextUrl.startsWith('/')) {
        navigate(nextUrl);
      } else {
        navigate('/onboarding');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Registration failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthSplitShell>
      {/* Mobile Animated Header + Centered Headline + Fanned Collage */}
      <div className="lg:hidden flex flex-col items-center text-center space-y-3 animate-fade-up-d1">
        <div className="inline-flex items-center justify-center gap-2">
          <BrandLogo config={siteConfig} size="lg" />
          <span className="font-bold text-xl text-slate-900 tracking-tight">{siteConfig.app_name}</span>
        </div>

        <h2 className="text-[22px] font-extrabold text-slate-900 leading-snug tracking-tight text-center">
          Grow every connection <br />
          into{' '}
          <span className="text-red-600">
            real business.
          </span>
        </h2>

        <ShowcaseCollage compact />
      </div>

      <div className="flex flex-col items-center text-center space-y-1.5 animate-fade-up-d1">
        <span className="inline-flex items-center justify-center px-3.5 py-1 rounded-full bg-blue-50 border border-blue-100 text-[10px] font-bold uppercase tracking-wider text-blue-700">
          Join {siteConfig.app_name}
        </span>
        <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight text-center">{siteConfig.register_headline}</h1>
      </div>

      {error && <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 text-center">{error}</div>}

      <form onSubmit={handleSubmit} className="space-y-3">
        <div>
          <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">Full Name</label>
          <div className="relative">
            <User className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input required value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} className="input-field pl-10 rounded-2xl bg-slate-50 focus:bg-white" placeholder="Enter your name" />
          </div>
        </div>

        <div>
          <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">Email Address</label>
          <div className="relative">
            <Mail className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input type="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className="input-field pl-10 rounded-2xl bg-slate-50 focus:bg-white" placeholder="Enter your email" />
          </div>
        </div>

        <div>
          <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">Mobile Number</label>
          <div className="flex gap-2">
            <select
              value={countryCode}
              onChange={(e) => setCountryCode(e.target.value)}
              className="input-field w-28 shrink-0 rounded-2xl bg-slate-50 focus:bg-white text-xs font-semibold"
              aria-label="Country Code"
            >
              {COUNTRY_CODES.map((c) => (
                <option key={c.code} value={c.code}>{c.label}</option>
              ))}
            </select>
            <div className="relative flex-1">
              <Phone className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input required value={form.mobile} onChange={(e) => setForm({ ...form, mobile: e.target.value })} className="input-field pl-10 rounded-2xl bg-slate-50 focus:bg-white" placeholder="Enter your phone number" />
            </div>
          </div>
        </div>

        <div>
          <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">Password</label>
          <div className="relative">
            <Lock className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input type={showPass ? 'text' : 'password'} required minLength={8} value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} className="input-field pl-10 pr-10 rounded-2xl bg-slate-50 focus:bg-white" placeholder="Enter your password (min 8 characters)" />
            <button
              type="button"
              onClick={() => setShowPass(!showPass)}
              className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
              aria-label="Toggle password visibility"
            >
              {showPass ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
        </div>

        <div>
          <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">Confirm Password</label>
          <div className="relative">
            <Lock className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input type={showConfirmPass ? 'text' : 'password'} required value={form.confirmPassword} onChange={(e) => setForm({ ...form, confirmPassword: e.target.value })} className="input-field pl-10 pr-10 rounded-2xl bg-slate-50 focus:bg-white" placeholder="Confirm your password" />
            <button
              type="button"
              onClick={() => setShowConfirmPass(!showConfirmPass)}
              className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
              aria-label="Toggle confirm password visibility"
            >
              {showConfirmPass ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
        </div>

        <button type="submit" disabled={loading} className="btn-primary w-full py-3.5 rounded-full text-sm font-bold cursor-pointer">
          {loading ? 'Creating account...' : 'Create Account'}
        </button>
      </form>

      <div className="pt-1 space-y-3 animate-fade-up-d3">
        <div className="border-t border-slate-100" />
        <Link
          to={nextUrl ? `/login?next=${encodeURIComponent(nextUrl)}` : '/login'}
          className="w-full py-3 rounded-full border border-blue-600 text-blue-700 hover:bg-blue-50 text-xs font-bold flex items-center justify-center transition"
        >
          Already have an account? Log in
        </Link>
      </div>
    </AuthSplitShell>
  );
}

export function ResetPasswordPage() {
  const navigate = useNavigate();
  const [step, setStep] = useState<'email' | 'reset' | 'done'>('email');
  const [email, setEmail] = useState('');
  const [otp, setOtp] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [showConfirmPass, setShowConfirmPass] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');

  const handleSendOtp = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setInfo('');
    setLoading(true);
    try {
      const res = await api<{ message: string; devOtp?: string }>('/auth/forgot-password', {
        method: 'POST',
        body: JSON.stringify({ email: email.trim() }),
      });
      setInfo(res.devOtp ? `${res.message} (Dev OTP: ${res.devOtp})` : res.message);
      setStep('reset');
    } catch (err: any) {
      setError(err?.message || 'Could not send OTP');
    } finally {
      setLoading(false);
    }
  };

  const handleResetPassword = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    if (newPassword !== confirmPassword) {
      setError('Passwords do not match');
      return;
    }
    setLoading(true);
    try {
      const res = await api<{ message: string }>('/auth/reset-password', {
        method: 'POST',
        body: JSON.stringify({
          email: email.trim(),
          otp: otp.trim(),
          newPassword,
          confirmPassword,
        }),
      });
      setInfo(res.message);
      setStep('done');
    } catch (err: any) {
      setError(err?.message || 'Could not reset password');
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthSplitShell>
      <div className="space-y-1">
        <h1 className="text-xl font-bold text-slate-900">Reset Password</h1>
        <p className="text-xs text-slate-500">
          {step === 'email'
            ? 'Enter your registered email to receive a 6-digit OTP'
            : step === 'reset'
            ? `Enter the OTP sent to ${email}`
            : 'Your password has been updated'}
        </p>
      </div>
      {error && (
        <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-medium">
          {error}
        </div>
      )}
      {info && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-medium">
          {info}
        </div>
      )}

      {step === 'email' && (
        <form onSubmit={handleSendOtp} className="space-y-4">
          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1.5">
              Registered Email
            </label>
            <div className="relative group">
              <Mail className="h-4 w-4 text-slate-400 group-focus-within:text-blue-600 transition-colors absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="input-field pl-10 py-3 rounded-2xl bg-slate-50 focus:bg-white"
                placeholder="Enter your registered email"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="btn-primary w-full py-3.5 rounded-full text-sm font-bold shadow-md shadow-blue-600/20 flex items-center justify-center gap-2 cursor-pointer"
          >
            {loading ? 'Sending OTP...' : <>Send OTP <ArrowRight className="h-4 w-4" /></>}
          </button>
        </form>
      )}

      {step === 'reset' && (
        <form onSubmit={handleResetPassword} className="space-y-3.5">
          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">
              6-Digit OTP
            </label>
            <input
              type="text"
              inputMode="numeric"
              maxLength={6}
              required
              value={otp}
              onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
              className="input-field py-2.5 rounded-2xl bg-slate-50 focus:bg-white text-center tracking-[0.4em] font-bold text-base"
              placeholder="000000"
            />
          </div>

          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">
              New Password
            </label>
            <div className="relative group">
              <Lock className="h-4 w-4 text-slate-400 group-focus-within:text-blue-600 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type={showPass ? 'text' : 'password'}
                required
                minLength={8}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="input-field pl-10 pr-10 rounded-2xl bg-slate-50 focus:bg-white"
                placeholder="Enter new password (min 8 characters)"
              />
              <button
                type="button"
                onClick={() => setShowPass(!showPass)}
                className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                aria-label="Toggle new password visibility"
              >
                {showPass ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">
              Confirm New Password
            </label>
            <div className="relative group">
              <Lock className="h-4 w-4 text-slate-400 group-focus-within:text-blue-600 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type={showConfirmPass ? 'text' : 'password'}
                required
                minLength={8}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className="input-field pl-10 pr-10 rounded-2xl bg-slate-50 focus:bg-white"
                placeholder="Confirm new password"
              />
              <button
                type="button"
                onClick={() => setShowConfirmPass(!showConfirmPass)}
                className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                aria-label="Toggle confirm password visibility"
              >
                {showConfirmPass ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="btn-primary w-full py-3.5 rounded-full text-sm font-bold shadow-md shadow-blue-600/20 flex items-center justify-center gap-2 cursor-pointer"
          >
            {loading ? 'Resetting...' : <>Reset Password <ArrowRight className="h-4 w-4" /></>}
          </button>

          <div className="flex items-center justify-between text-xs pt-1">
            <button
              type="button"
              onClick={() => setStep('email')}
              className="text-slate-500 hover:text-slate-800 cursor-pointer"
            >
              Change email
            </button>
            <button
              type="button"
              disabled={loading}
              onClick={handleSendOtp}
              className="text-blue-700 font-semibold hover:underline cursor-pointer"
            >
              Resend OTP
            </button>
          </div>
        </form>
      )}

      {step === 'done' && (
        <div className="space-y-3">
          <button
            type="button"
            onClick={() => navigate('/login')}
            className="btn-primary w-full py-3.5 rounded-full text-sm font-bold shadow-md shadow-blue-600/20 flex items-center justify-center gap-2 cursor-pointer"
          >
            Log in with New Password <ArrowRight className="h-4 w-4" />
          </button>
        </div>
      )}

      <div className="pt-1 space-y-3 animate-fade-up-d3">
        <div className="border-t border-slate-100" />
        <Link
          to="/login"
          className="w-full py-3 rounded-full border border-blue-600 text-blue-700 hover:bg-blue-50 text-xs font-bold flex items-center justify-center transition"
        >
          Back to Log in
        </Link>
      </div>
    </AuthSplitShell>
  );
}
