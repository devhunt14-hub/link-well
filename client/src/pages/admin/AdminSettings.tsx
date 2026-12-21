import { FormEvent, useEffect, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { KeyRound, Save } from 'lucide-react';
import { api } from '../../lib/api';
import { useAuthStore } from '../../store/authStore';

export function AdminSettings() {
  const user = useAuthStore((s) => s.user);
  const setUser = useAuthStore((s) => s.setUser);
  const [toast, setToast] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const [creds, setCreds] = useState({
    full_name: user?.full_name || '',
    email: user?.email || '',
    username: user?.username || '',
    password: '',
    confirmPassword: '',
  });

  const notify = (m: string) => {
    setErrorMsg('');
    setToast(m);
    window.setTimeout(() => setToast(''), 3500);
  };

  useEffect(() => {
    if (user) {
      setCreds((prev) => ({
        ...prev,
        full_name: prev.full_name || user.full_name || '',
        email: prev.email || user.email || '',
        username: prev.username || user.username || '',
      }));
    }
  }, [user]);

  const saveCredsMut = useMutation({
    mutationFn: (payload: any) =>
      api<{ message: string; user?: any }>('/admin/account', {
        method: 'PUT',
        body: JSON.stringify(payload),
      }),
    onSuccess: (res) => {
      if (res?.user && user) {
        setUser({ ...user, ...res.user });
      }
      setCreds((prev) => ({ ...prev, password: '', confirmPassword: '' }));
      notify(res?.message || 'Admin username & password updated!');
    },
    onError: (err: any) => setErrorMsg(err?.message || 'Could not update admin credentials'),
  });

  return (
    <div className="space-y-6">
      {toast && <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold">{toast}</div>}
      {errorMsg && <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-semibold">{errorMsg}</div>}

      {/* Change Admin Username & Password */}
      <form
        onSubmit={(e: FormEvent) => {
          e.preventDefault();
          if (creds.password && creds.password !== creds.confirmPassword) {
            setErrorMsg('Passwords do not match.');
            return;
          }
          saveCredsMut.mutate({
            full_name: creds.full_name,
            email: creds.email,
            username: creds.username,
            ...(creds.password ? { password: creds.password } : {}),
          });
        }}
        className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4 max-w-xl"
      >
        <div>
          <h2 className="font-bold text-sm flex items-center gap-2">
            <KeyRound className="h-4 w-4 text-blue-700" /> Admin Username &amp; Password
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">Change your administrator login username, email, or password.</p>
        </div>
        <div className="grid sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold mb-1">Display Name</label>
            <input value={creds.full_name} onChange={(e) => setCreds({ ...creds, full_name: e.target.value })} className="input-field" />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">Username</label>
            <input
              required
              minLength={3}
              value={creds.username}
              onChange={(e) => setCreds({ ...creds, username: e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, '') })}
              className="input-field"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold mb-1">Email</label>
            <input type="email" required value={creds.email} onChange={(e) => setCreds({ ...creds, email: e.target.value })} className="input-field" />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">New Password (optional)</label>
            <input type="password" minLength={6} value={creds.password} onChange={(e) => setCreds({ ...creds, password: e.target.value })} placeholder="Leave blank to keep current" className="input-field" />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">Confirm New Password</label>
            <input type="password" value={creds.confirmPassword} onChange={(e) => setCreds({ ...creds, confirmPassword: e.target.value })} placeholder="Re-enter new password" className="input-field" />
          </div>
        </div>
        <button type="submit" disabled={saveCredsMut.isPending} className="btn-primary px-4 py-2 text-xs gap-1.5 cursor-pointer">
          <Save className="h-3.5 w-3.5" /> {saveCredsMut.isPending ? 'Updating...' : 'Update Credentials'}
        </button>
      </form>
    </div>
  );
}
