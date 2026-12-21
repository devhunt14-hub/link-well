import { FormEvent, useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Activity, Pencil, Plus, Save, Trash2, X } from 'lucide-react';
import { api } from '../../lib/api';

export function AdminSettings() {
  const queryClient = useQueryClient();
  const [toast, setToast] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const [otpExpiry, setOtpExpiry] = useState(5);
  const [otpMaxAttempts, setOtpMaxAttempts] = useState(5);

  const [planModal, setPlanModal] = useState(false);
  const [editingPlanId, setEditingPlanId] = useState<string | null>(null);
  const [planForm, setPlanForm] = useState({
    name: '',
    price_monthly: 0,
    price_yearly: 0,
    max_contacts: 100,
    max_quotations: 20,
    ai_enabled: false,
  });

  const notify = (m: string) => {
    setErrorMsg('');
    setToast(m);
    window.setTimeout(() => setToast(''), 3500);
  };

  const { data: overview } = useQuery({
    queryKey: ['admin-overview'],
    queryFn: () => api<any>('/admin/overview'),
  });

  const { data: settingsData } = useQuery({
    queryKey: ['admin-settings'],
    queryFn: () => api<{ otp_expiry_minutes: number; otp_max_attempts: number }>('/admin/settings'),
  });

  useEffect(() => {
    if (settingsData) {
      setOtpExpiry(settingsData.otp_expiry_minutes);
      setOtpMaxAttempts(settingsData.otp_max_attempts);
    }
  }, [settingsData]);

  const saveSettingsMut = useMutation({
    mutationFn: () =>
      api('/admin/settings', {
        method: 'PUT',
        body: JSON.stringify({ otp_expiry_minutes: otpExpiry, otp_max_attempts: otpMaxAttempts }),
      }),
    onSuccess: () => notify('OTP settings saved'),
    onError: (err: any) => setErrorMsg(err?.message || 'Save failed'),
  });

  const savePlanMut = useMutation({
    mutationFn: (payload: any) =>
      payload.id
        ? api(`/admin/plans/${payload.id}`, { method: 'PUT', body: JSON.stringify(payload) })
        : api('/admin/plans', { method: 'POST', body: JSON.stringify(payload) }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-overview'] });
      setPlanModal(false);
      setEditingPlanId(null);
      notify('Plan saved');
    },
    onError: (err: any) => setErrorMsg(err?.message || 'Could not save plan'),
  });

  const deletePlanMut = useMutation({
    mutationFn: (id: string) => api(`/admin/plans/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-overview'] });
      notify('Plan deleted');
    },
    onError: (err: any) => setErrorMsg(err?.message || 'Could not delete plan'),
  });

  const plans = overview?.plans || [];
  const system = overview?.system || {};

  return (
    <div className="space-y-6">
      {toast && <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold">{toast}</div>}
      {errorMsg && <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-semibold">{errorMsg}</div>}

      {/* Read-only System Status */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
        <h2 className="font-bold text-sm flex items-center gap-2">
          <Activity className="h-4 w-4 text-emerald-600" /> System Status
        </h2>
        <div className="grid grid-cols-3 gap-3 text-xs">
          <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950">
            <p className="text-slate-500">Uptime</p>
            <p className="font-extrabold text-base mt-0.5">{Math.round((system.uptimeSeconds || 0) / 60)} min</p>
          </div>
          <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950">
            <p className="text-slate-500">Node Version</p>
            <p className="font-extrabold text-base mt-0.5">{system.nodeVersion || '—'}</p>
          </div>
          <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950">
            <p className="text-slate-500">Memory (RSS)</p>
            <p className="font-extrabold text-base mt-0.5">{system.memoryMb || 0} MB</p>
          </div>
        </div>
      </div>

      {/* OTP Policy */}
      <form
        onSubmit={(e: FormEvent) => {
          e.preventDefault();
          saveSettingsMut.mutate();
        }}
        className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4 max-w-xl"
      >
        <h2 className="font-bold text-sm">OTP Security Settings</h2>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold mb-1">OTP Expiry (minutes)</label>
            <input type="number" min={1} max={60} value={otpExpiry} onChange={(e) => setOtpExpiry(Number(e.target.value))} className="input-field dark:bg-slate-950 dark:border-slate-700 dark:text-white" />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">Max Verification Attempts</label>
            <input type="number" min={1} max={20} value={otpMaxAttempts} onChange={(e) => setOtpMaxAttempts(Number(e.target.value))} className="input-field dark:bg-slate-950 dark:border-slate-700 dark:text-white" />
          </div>
        </div>
        <button type="submit" disabled={saveSettingsMut.isPending} className="btn-primary px-4 py-2 text-xs gap-1.5 cursor-pointer">
          <Save className="h-3.5 w-3.5" /> {saveSettingsMut.isPending ? 'Saving...' : 'Save OTP Settings'}
        </button>
      </form>

      {/* Subscription Plans */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="font-bold text-sm">Subscription Plans</h2>
          <button
            type="button"
            onClick={() => {
              setEditingPlanId(null);
              setPlanForm({ name: '', price_monthly: 0, price_yearly: 0, max_contacts: 100, max_quotations: 20, ai_enabled: false });
              setPlanModal(true);
            }}
            className="btn-primary px-3.5 py-2 text-xs gap-1.5 cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" /> Add Plan
          </button>
        </div>

        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {plans.map((p: any) => (
            <div key={p.id} className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-2.5">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="font-bold text-sm">{p.name}</h3>
                  <p className="text-xs text-blue-700 dark:text-blue-400 font-semibold">
                    ₹{p.price_monthly}/mo • ₹{p.price_yearly}/yr
                  </p>
                </div>
                <div className="flex gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      setEditingPlanId(p.id);
                      setPlanForm({
                        name: p.name,
                        price_monthly: Number(p.price_monthly || 0),
                        price_yearly: Number(p.price_yearly || 0),
                        max_contacts: Number(p.max_contacts || 100),
                        max_quotations: Number(p.max_quotations || 20),
                        ai_enabled: Boolean(p.ai_enabled),
                      });
                      setPlanModal(true);
                    }}
                    className="p-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 cursor-pointer"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => deletePlanMut.mutate(p.id)}
                    className="p-1.5 rounded-lg bg-red-50 text-red-600 cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
              <p className="text-xs text-slate-500">
                Contacts: {p.max_contacts} • Quotations: {p.max_quotations} • AI: {p.ai_enabled ? 'Enabled' : 'Disabled'}
              </p>
            </div>
          ))}
        </div>
      </div>

      {planModal && (
        <div className="fixed inset-0 z-[100] bg-slate-950/70 flex items-start sm:items-center justify-center ios-modal-overlay">
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 my-auto p-5 ios-modal-card space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100 dark:border-slate-800">
              <h3 className="font-bold text-base">{editingPlanId ? 'Edit Plan' : 'Add Plan'}</h3>
              <button type="button" onClick={() => setPlanModal(false)} className="p-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 cursor-pointer">
                <X className="h-4 w-4" />
              </button>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                savePlanMut.mutate(editingPlanId ? { id: editingPlanId, ...planForm } : planForm);
              }}
              className="space-y-3"
            >
              <input required placeholder="Plan Name *" value={planForm.name} onChange={(e) => setPlanForm({ ...planForm, name: e.target.value })} className="input-field dark:bg-slate-950 dark:border-slate-700 dark:text-white" />
              <div className="grid grid-cols-2 gap-2">
                <input type="number" placeholder="Monthly ₹" value={planForm.price_monthly} onChange={(e) => setPlanForm({ ...planForm, price_monthly: Number(e.target.value) })} className="input-field dark:bg-slate-950 dark:border-slate-700 dark:text-white" />
                <input type="number" placeholder="Yearly ₹" value={planForm.price_yearly} onChange={(e) => setPlanForm({ ...planForm, price_yearly: Number(e.target.value) })} className="input-field dark:bg-slate-950 dark:border-slate-700 dark:text-white" />
                <input type="number" placeholder="Max Contacts" value={planForm.max_contacts} onChange={(e) => setPlanForm({ ...planForm, max_contacts: Number(e.target.value) })} className="input-field dark:bg-slate-950 dark:border-slate-700 dark:text-white" />
                <input type="number" placeholder="Max Quotations" value={planForm.max_quotations} onChange={(e) => setPlanForm({ ...planForm, max_quotations: Number(e.target.value) })} className="input-field dark:bg-slate-950 dark:border-slate-700 dark:text-white" />
              </div>
              <label className="flex items-center gap-2 text-xs font-semibold cursor-pointer">
                <input type="checkbox" checked={planForm.ai_enabled} onChange={(e) => setPlanForm({ ...planForm, ai_enabled: e.target.checked })} className="h-4 w-4 accent-blue-700" />
                Enable AI Assistant
              </label>
              <div className="flex gap-2">
                <button type="button" onClick={() => setPlanModal(false)} className="btn-secondary flex-1 py-2.5 text-xs cursor-pointer">Cancel</button>
                <button type="submit" disabled={savePlanMut.isPending} className="btn-primary flex-1 py-2.5 text-xs cursor-pointer">Save Plan</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
