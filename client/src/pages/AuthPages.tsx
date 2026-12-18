import { FormEvent, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../lib/api';
import { useAuthStore } from '../store/authStore';
import { ArrowRight, Eye, EyeOff, Lock, Mail, Phone, Sparkles, User } from 'lucide-react';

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
    <div className="relative min-h-screen bg-slate-50 flex flex-col justify-center items-center p-4 overflow-hidden">
      {/* Animated Door7-Inspired Geometric & Orbital Backdrop (Red / Blue / White) */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        <div className="animate-float-slow absolute -top-24 -left-24 h-80 w-80 rounded-full bg-red-500/15 blur-3xl" />
        <div className="animate-float-slow absolute -bottom-28 -right-24 h-96 w-96 rounded-full bg-blue-600/15 blur-3xl" style={{ animationDelay: '2.5s' }} />
        <div className="animate-orbit absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 h-[540px] w-[540px] rounded-full border border-dashed border-blue-200/70" />
        <div className="animate-orbit absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 h-[400px] w-[400px] rounded-full border border-red-200/60" style={{ animationDirection: 'reverse', animationDuration: '30s' }} />
      </div>

      {/* Main Auth Card */}
      <div className="relative z-10 w-full max-w-[420px] bg-white/95 backdrop-blur-md border border-slate-200/90 rounded-[28px] shadow-[0_20px_60px_-15px_rgba(29,78,216,0.18)] p-7 sm:p-8 space-y-6 animate-fade-up">
        {/* Top Brand Emblem */}
        <div className="flex flex-col items-center text-center space-y-3 animate-fade-up-d1">
          <div className="relative">
            <div className="animate-orbit absolute -inset-1.5 rounded-2xl border border-dashed border-red-400/60" />
            <div className="relative h-14 w-14 rounded-2xl bg-gradient-to-tr from-red-600 to-blue-700 text-white flex items-center justify-center font-extrabold text-2xl shadow-lg shadow-blue-600/25">
              L
            </div>
          </div>

          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-blue-50 border border-blue-100 text-[11px] font-bold uppercase tracking-wider text-blue-700">
            <Sparkles className="h-3 w-3 text-red-600" /> LinkWell Network
          </span>

          <div>
            <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight">Welcome Back</h1>
            <p className="text-xs text-slate-500 mt-1">Every Connection Counts. Every Opportunity Matters.</p>
          </div>
        </div>

        {/* Sleek Pill Mode Switcher */}
        <div className="grid grid-cols-2 p-1 rounded-2xl bg-slate-100 border border-slate-200/80 animate-fade-up-d1">
          <span className="py-2 rounded-xl bg-white text-slate-900 shadow-xs text-xs font-bold text-center">
            Sign In
          </span>
          <Link to="/register" className="py-2 rounded-xl text-slate-500 hover:text-slate-900 text-xs font-semibold text-center transition">
            Create Account
          </Link>
        </div>

        {error && (
          <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs font-medium text-red-700 animate-fade-up">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4 animate-fade-up-d2">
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
                className="input-field pl-10 py-3 rounded-2xl bg-slate-50/70 focus:bg-white"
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
                className="input-field pl-10 pr-10 py-3 rounded-2xl bg-slate-50/70 focus:bg-white"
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
            className="btn-primary w-full py-3.5 rounded-2xl text-sm font-bold shadow-lg shadow-blue-600/20 flex items-center justify-center gap-2 cursor-pointer transition-transform hover:-translate-y-0.5"
          >
            {loading ? 'Signing in...' : <>Sign In <ArrowRight className="h-4 w-4" /></>}
          </button>
        </form>

        <p className="text-center text-xs text-slate-500 animate-fade-up-d3">
          New to LinkWell?{' '}
          <Link to="/register" className="text-blue-700 font-bold hover:underline">
            Create an account
          </Link>
        </p>
      </div>
    </div>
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
    <div className="relative min-h-screen bg-slate-50 flex flex-col justify-center items-center p-4 overflow-hidden">
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        <div className="animate-float-slow absolute -top-24 -right-24 h-80 w-80 rounded-full bg-blue-600/15 blur-3xl" />
        <div className="animate-float-slow absolute -bottom-24 -left-24 h-80 w-80 rounded-full bg-red-500/15 blur-3xl" />
      </div>

      <div className="relative z-10 w-full max-w-[420px] bg-white/95 backdrop-blur-md border border-slate-200/90 rounded-[28px] shadow-[0_20px_60px_-15px_rgba(29,78,216,0.16)] p-7 space-y-5 animate-fade-up">
        <div className="text-center">
          <Link to="/" className="inline-flex items-center gap-2 mb-2">
            <div className="h-10 w-10 rounded-xl bg-gradient-to-tr from-red-600 to-blue-700 text-white flex items-center justify-center font-extrabold text-xl">L</div>
            <span className="font-bold text-2xl text-slate-900">LinkWell</span>
          </Link>
          <h1 className="text-xl font-bold text-slate-900">Create your account</h1>
          <p className="text-xs text-slate-500 mt-1">Every Connection Counts. Every Opportunity Matters.</p>
        </div>

        <div className="grid grid-cols-2 p-1 rounded-2xl bg-slate-100 border border-slate-200/80">
          <Link to="/login" className="py-2 rounded-xl text-slate-500 hover:text-slate-900 text-xs font-semibold text-center transition">
            Sign In
          </Link>
          <span className="py-2 rounded-xl bg-white text-slate-900 shadow-xs text-xs font-bold text-center">
            Create Account
          </span>
        </div>

        {error && <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">{error}</div>}

        <form onSubmit={handleSubmit} className="space-y-3">
          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">Full Name</label>
            <div className="relative">
              <User className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input required value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} className="input-field pl-10 rounded-2xl" placeholder="Rajesh Kumar" />
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">Email Address</label>
            <div className="relative">
              <Mail className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input type="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className="input-field pl-10 rounded-2xl" placeholder="you@business.com" />
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">Mobile Number</label>
            <div className="relative">
              <Phone className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input required value={form.mobile} onChange={(e) => setForm({ ...form, mobile: e.target.value })} className="input-field pl-10 rounded-2xl" placeholder="+91 98765 43210" />
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">Password</label>
            <div className="relative">
              <Lock className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input type="password" required minLength={8} value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} className="input-field pl-10 rounded-2xl" placeholder="Min 8 characters" />
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">Confirm Password</label>
            <div className="relative">
              <Lock className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input type="password" required value={form.confirmPassword} onChange={(e) => setForm({ ...form, confirmPassword: e.target.value })} className="input-field pl-10 rounded-2xl" placeholder="Re-enter password" />
            </div>
          </div>

          <button type="submit" disabled={loading} className="btn-primary w-full py-3.5 rounded-2xl text-sm font-bold cursor-pointer">
            {loading ? 'Creating account...' : 'Create Account'}
          </button>
        </form>
      </div>
    </div>
  );
}
