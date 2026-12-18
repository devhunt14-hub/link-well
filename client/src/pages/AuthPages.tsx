import { FormEvent, ReactNode, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../lib/api';
import { useAuthStore } from '../store/authStore';
import { ArrowRight, BellRing, Eye, EyeOff, Lock, Mail, Phone, QrCode, TrendingUp, User } from 'lucide-react';

function ShowcaseCollage({ compact = false }: { compact?: boolean }) {
  return (
    <div
      className={`relative flex items-center justify-center mx-auto animate-fade-up-d2 ${
        compact ? 'h-48 w-64 scale-90' : 'h-64 w-80'
      }`}
    >
      {/* Left Tilted Card: Smart QR */}
      <div className="absolute left-1 top-5 w-36 h-48 sm:w-40 sm:h-52 rounded-3xl bg-white border border-slate-200 shadow-lg p-3.5 -rotate-12 flex flex-col justify-between transition-transform hover:-rotate-6">
        <div className="h-8 w-8 rounded-xl bg-red-50 text-red-600 flex items-center justify-center">
          <QrCode className="h-4 w-4" />
        </div>
        <div className="text-left">
          <p className="text-[10px] font-bold uppercase text-red-600">Smart QR</p>
          <p className="text-xs font-bold text-slate-900 mt-0.5">Instant Connect</p>
          <p className="text-[10px] text-slate-500">Scan & save in 1 tap</p>
        </div>
      </div>

      {/* Right Tilted Card: Lead Pipeline */}
      <div className="absolute right-1 top-5 w-36 h-48 sm:w-40 sm:h-52 rounded-3xl bg-white border border-slate-200 shadow-lg p-3.5 rotate-12 flex flex-col justify-between transition-transform hover:rotate-6">
        <div className="h-8 w-8 rounded-xl bg-blue-50 text-blue-700 flex items-center justify-center ml-auto">
          <TrendingUp className="h-4 w-4" />
        </div>
        <div className="text-left">
          <p className="text-[10px] font-bold uppercase text-blue-700">CRM Pipeline</p>
          <p className="text-xs font-bold text-slate-900 mt-0.5">Quote to Invoice</p>
          <p className="text-[10px] text-slate-500">Convert deals faster</p>
        </div>
      </div>

      {/* Center Front Card: Meeting Alarm */}
      <div className="relative z-10 w-40 h-52 sm:w-44 sm:h-56 rounded-3xl bg-gradient-to-b from-blue-700 to-blue-900 text-white shadow-2xl shadow-blue-900/25 p-4 flex flex-col justify-between animate-float-slow">
        <div className="flex items-center justify-between">
          <span className="px-2 py-0.5 rounded-full bg-red-600 text-[10px] font-bold uppercase">Live</span>
          <BellRing className="h-4 w-4 text-blue-100" />
        </div>
        <div className="text-left space-y-0.5">
          <p className="text-[10px] text-blue-200 font-medium">10:00 AM Meeting</p>
          <p className="text-sm font-extrabold leading-snug">Rajesh Textiles</p>
          <p className="text-[10px] text-blue-100">Ecommerce Proposal</p>
        </div>
        <div className="py-1.5 rounded-xl bg-white/15 text-[10px] font-bold text-center">
          Snooze • Dismiss
        </div>
      </div>
    </div>
  );
}

function AuthSplitShell({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-screen bg-white lg:grid lg:grid-cols-2">
      {/* Left Desktop Showcase Panel (50/50 split in Red-Blue-White) */}
      <div className="hidden lg:flex flex-col justify-between p-10 xl:p-14 bg-slate-50 border-r border-slate-200 relative overflow-hidden">
        <div className="pointer-events-none absolute -top-24 -left-24 h-80 w-80 rounded-full bg-red-500/10 blur-3xl animate-float-slow" />
        <div className="pointer-events-none absolute -bottom-24 -right-24 h-96 w-96 rounded-full bg-blue-600/10 blur-3xl animate-float-slow" style={{ animationDelay: '2s' }} />

        <div className="relative z-10 flex items-center gap-2.5 animate-fade-up">
          <div className="h-10 w-10 rounded-xl bg-gradient-to-tr from-red-600 to-blue-700 text-white flex items-center justify-center font-extrabold text-xl shadow-md shadow-blue-600/20">
            L
          </div>
          <span className="font-bold text-xl text-slate-900 tracking-tight">LinkWell</span>
        </div>

        <div className="relative z-10 my-auto flex flex-col items-center text-center max-w-lg mx-auto space-y-8">
          <h2 className="text-3xl xl:text-4xl font-extrabold text-slate-900 leading-tight tracking-tight animate-fade-up-d1">
            Grow every connection into{' '}
            <span className="bg-gradient-to-r from-red-600 to-blue-700 bg-clip-text text-transparent">
              real business.
            </span>
          </h2>
          <ShowcaseCollage />
        </div>

        <p className="relative z-10 text-xs text-slate-400 text-center">
          Every Connection Counts. Every Opportunity Matters.
        </p>
      </div>

      {/* Right Auth Column */}
      <div className="relative flex flex-col justify-center items-center px-5 py-7 sm:p-10 bg-white overflow-hidden">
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
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();
  const setAuth = useAuthStore((s) => s.setAuth);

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
      if (res.user.role === 'admin') {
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
          <div className="h-9 w-9 rounded-xl bg-gradient-to-tr from-red-600 to-blue-700 text-white flex items-center justify-center font-extrabold text-lg shadow-md shadow-blue-600/20">
            L
          </div>
          <span className="font-bold text-xl text-slate-900 tracking-tight">LinkWell</span>
        </div>

        <h2 className="text-[22px] font-extrabold text-slate-900 leading-snug tracking-tight text-center">
          Grow every connection <br />
          into{' '}
          <span className="bg-gradient-to-r from-red-600 to-blue-700 bg-clip-text text-transparent">
            real business.
          </span>
        </h2>

        <ShowcaseCollage compact />
      </div>

      {/* Centered Pill & Welcome Heading */}
      <div className="flex flex-col items-center text-center space-y-1.5 animate-fade-up-d1">
        <span className="inline-flex items-center justify-center px-3.5 py-1 rounded-full bg-blue-50 border border-blue-100 text-[10px] font-bold uppercase tracking-wider text-blue-700">
          Log into LinkWell
        </span>
        <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight text-center">Welcome Back</h1>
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
              placeholder="admin or you@company.com"
            />
          </div>
        </div>

        <div>
          <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1.5">
            Password
          </label>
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
          to="/register"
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
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();
  const setAuth = useAuthStore((s) => s.setAuth);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    if (form.password !== form.confirmPassword) {
      setError('Passwords do not match');
      return;
    }
    setLoading(true);
    try {
      const res = await api<{ token: string; user: any }>('/auth/register', {
        method: 'POST',
        body: JSON.stringify(form),
      });
      setAuth(res.user, res.token);
      navigate('/onboarding');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Registration failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthSplitShell>
      <div className="flex flex-col items-center text-center space-y-1.5">
        <div className="lg:hidden inline-flex items-center justify-center gap-2 mb-1">
          <div className="h-10 w-10 rounded-xl bg-gradient-to-tr from-red-600 to-blue-700 text-white flex items-center justify-center font-extrabold text-xl">L</div>
          <span className="font-bold text-2xl text-slate-900">LinkWell</span>
        </div>
        <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight text-center">Create new account</h1>
        <p className="text-xs text-slate-500 text-center">Every Connection Counts. Every Opportunity Matters.</p>
      </div>

      {error && <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 text-center">{error}</div>}

      <form onSubmit={handleSubmit} className="space-y-3">
        <div>
          <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">Full Name</label>
          <div className="relative">
            <User className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input required value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} className="input-field pl-10 rounded-2xl bg-slate-50 focus:bg-white" placeholder="Rajesh Kumar" />
          </div>
        </div>

        <div>
          <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">Email Address</label>
          <div className="relative">
            <Mail className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input type="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className="input-field pl-10 rounded-2xl bg-slate-50 focus:bg-white" placeholder="you@business.com" />
          </div>
        </div>

        <div>
          <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">Mobile Number</label>
          <div className="relative">
            <Phone className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input required value={form.mobile} onChange={(e) => setForm({ ...form, mobile: e.target.value })} className="input-field pl-10 rounded-2xl bg-slate-50 focus:bg-white" placeholder="+91 98765 43210" />
          </div>
        </div>

        <div>
          <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">Password</label>
          <div className="relative">
            <Lock className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input type="password" required minLength={8} value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} className="input-field pl-10 rounded-2xl bg-slate-50 focus:bg-white" placeholder="Min 8 characters" />
          </div>
        </div>

        <div>
          <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">Confirm Password</label>
          <div className="relative">
            <Lock className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input type="password" required value={form.confirmPassword} onChange={(e) => setForm({ ...form, confirmPassword: e.target.value })} className="input-field pl-10 rounded-2xl bg-slate-50 focus:bg-white" placeholder="Re-enter password" />
          </div>
        </div>

        <button type="submit" disabled={loading} className="btn-primary w-full py-3.5 rounded-full text-sm font-bold cursor-pointer">
          {loading ? 'Creating account...' : 'Create Account'}
        </button>
      </form>

      <div className="pt-1 space-y-3">
        <div className="border-t border-slate-100" />
        <Link
          to="/login"
          className="w-full py-3 rounded-full border border-slate-300 text-slate-700 hover:bg-slate-50 text-xs font-bold flex items-center justify-center transition"
        >
          Already have an account? Log in
        </Link>
      </div>
    </AuthSplitShell>
  );
}
