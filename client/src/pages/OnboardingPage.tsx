import { FormEvent, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../lib/api';
import { useAuthStore } from '../store/authStore';
import { Building2, BellRing, CheckCircle2, User } from 'lucide-react';

export function OnboardingPage() {
  const user = useAuthStore((s) => s.user);
  const setUser = useAuthStore((s) => s.setUser);
  const navigate = useNavigate();

  const [step, setStep] = useState(1);
  const [loading, setLoading] = useState(false);
  const [form, setForm] = useState({
    fullName: user?.full_name || '',
    designation: '',
    city: '',
    state: '',
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Kolkata',
    businessName: '',
    businessCategory: 'IT & Software Services',
    website: '',
    servicesOffered: '',
    notificationEmail: true,
    notificationPush: true,
    notificationBrowser: true,
    alarmSound: 'chime',
    defaultSnoozeMinutes: 10,
    defaultReminderIntervals: ['60', '15'],
  });

  const handleFinish = async (e: FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      await api('/onboarding/complete', {
        method: 'POST',
        body: JSON.stringify(form),
      });
      if (user) {
        setUser({ ...user, full_name: form.fullName || user.full_name, onboarding_completed: 1 });
      }
      if ('Notification' in window && form.notificationBrowser && Notification.permission === 'default') {
        void Notification.requestPermission();
      }
      navigate('/dashboard');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-dvh bg-slate-50 flex items-start sm:items-center justify-center p-4 overflow-y-auto">
      <div className="w-full max-w-xl card my-auto p-5 sm:p-8 space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-xs font-bold uppercase text-blue-700">Step {step} of 3</p>
            <h1 className="text-2xl font-bold text-slate-900">Set up your Lead Note workspace</h1>
          </div>
          <button
            type="button"
            onClick={() => navigate('/dashboard')}
            className="text-xs font-semibold text-slate-500 hover:text-blue-700"
          >
            Skip for now
          </button>
        </div>

        <div className="grid grid-cols-3 gap-2">
          {[1, 2, 3].map((s) => (
            <div key={s} className={`h-1.5 rounded-full ${s <= step ? 'bg-blue-700' : 'bg-slate-200'}`} />
          ))}
        </div>

        <form onSubmit={handleFinish} className="space-y-4">
          {step === 1 && (
            <div className="space-y-4">
              <div className="flex items-center gap-2 text-blue-700 font-semibold text-sm">
                <User className="h-4 w-4" /> Personal Details
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Full Name</label>
                <input value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} className="input-field" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Designation / Role</label>
                <input value={form.designation} onChange={(e) => setForm({ ...form, designation: e.target.value })} className="input-field" placeholder="Founder / Sales Director / Consultant" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">City</label>
                  <input value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} className="input-field" placeholder="Coimbatore" />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">State</label>
                  <input value={form.state} onChange={(e) => setForm({ ...form, state: e.target.value })} className="input-field" placeholder="Tamil Nadu" />
                </div>
              </div>
              <button type="button" onClick={() => setStep(2)} className="btn-primary w-full py-3 text-sm cursor-pointer">
                Continue to Business Details
              </button>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-4">
              <div className="flex items-center gap-2 text-blue-700 font-semibold text-sm">
                <Building2 className="h-4 w-4" /> Business Profile (Optional)
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Business Name</label>
                <input value={form.businessName} onChange={(e) => setForm({ ...form, businessName: e.target.value })} className="input-field" placeholder="Acme Digital Solutions" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Business Category</label>
                <input value={form.businessCategory} onChange={(e) => setForm({ ...form, businessCategory: e.target.value })} className="input-field" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Business Website</label>
                <input value={form.website} onChange={(e) => setForm({ ...form, website: e.target.value })} className="input-field" placeholder="https://example.com" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Services Offered</label>
                <textarea rows={2} value={form.servicesOffered} onChange={(e) => setForm({ ...form, servicesOffered: e.target.value })} className="input-field" placeholder="Web Development, Ecommerce, Digital Marketing" />
              </div>
              <div className="flex gap-3">
                <button type="button" onClick={() => setStep(1)} className="w-1/3 py-3 rounded-xl border border-slate-300 font-semibold text-sm">Back</button>
                <button type="button" onClick={() => setStep(3)} className="btn-primary w-2/3 py-3 text-sm cursor-pointer">Continue to Alarm & Notifications</button>
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="space-y-4">
              <div className="flex items-center gap-2 text-blue-700 font-semibold text-sm">
                <BellRing className="h-4 w-4" /> Notifications & Default Alarm Settings
              </div>
              <div className="space-y-2.5">
                <label className="flex items-center justify-between p-3 rounded-xl border border-slate-200 cursor-pointer">
                  <span className="text-sm font-medium">Email Notifications</span>
                  <input type="checkbox" checked={form.notificationEmail} onChange={(e) => setForm({ ...form, notificationEmail: e.target.checked })} className="h-4 w-4 accent-blue-700" />
                </label>
                <label className="flex items-center justify-between p-3 rounded-xl border border-slate-200 cursor-pointer">
                  <span className="text-sm font-medium">Browser & PWA Push Alarms</span>
                  <input type="checkbox" checked={form.notificationBrowser} onChange={(e) => setForm({ ...form, notificationBrowser: e.target.checked })} className="h-4 w-4 accent-blue-700" />
                </label>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Default Snooze</label>
                  <select value={form.defaultSnoozeMinutes} onChange={(e) => setForm({ ...form, defaultSnoozeMinutes: Number(e.target.value) })} className="input-field">
                    <option value={5}>5 Minutes</option>
                    <option value={10}>10 Minutes</option>
                    <option value={15}>15 Minutes</option>
                    <option value={20}>20 Minutes</option>
                    <option value={30}>30 Minutes</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Alarm Sound</label>
                  <select value={form.alarmSound} onChange={(e) => setForm({ ...form, alarmSound: e.target.value })} className="input-field">
                    <option value="chime">Crisp Chime</option>
                    <option value="bell">Classic Bell</option>
                    <option value="pulse">Digital Pulse</option>
                  </select>
                </div>
              </div>

              <div className="flex gap-3 pt-2">
                <button type="button" onClick={() => setStep(2)} className="w-1/3 py-3 rounded-xl border border-slate-300 font-semibold text-sm">Back</button>
                <button type="submit" disabled={loading} className="btn-primary w-2/3 py-3 text-sm flex items-center justify-center gap-2 cursor-pointer">
                  <CheckCircle2 className="h-4 w-4" /> {loading ? 'Saving...' : 'Complete Setup'}
                </button>
              </div>
            </div>
          )}
        </form>
      </div>
    </div>
  );
}
