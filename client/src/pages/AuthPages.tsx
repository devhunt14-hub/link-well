import { FormEvent, ReactNode, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { api } from '../lib/api';
import { useAuthStore } from '../store/authStore';
import { COUNTRY_CODES } from '../lib/countryCodes';
import { validateOriginalEmail } from '../lib/share';
import { BrandLogo, useSiteConfig } from '../lib/siteConfig';
import { ArrowRight, BellRing, Eye, EyeOff, Lock, Mail, Phone, QrCode, TrendingUp, User } from 'lucide-react';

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
      </div>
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
