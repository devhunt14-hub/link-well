import { FormEvent, useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Database, Edit2, Globe, Image as ImageIcon, Plus, RotateCcw, Save, Search, Shield, Trash2, Upload, Users, CreditCard, X } from 'lucide-react';
import { api } from '../lib/api';
import { DEFAULT_SITE_CONFIG, SiteConfig } from '../lib/siteConfig';

async function fileToLogoDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const maxDim = 400;
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(String(reader.result));
          return;
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/png', 0.92));
      };
      img.onerror = () => resolve(String(reader.result));
      img.src = String(reader.result);
    };
    reader.onerror = () => reject(new Error('Could not read image file'));
    reader.readAsDataURL(file);
  });
}

export function AdminPage() {
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<'users' | 'content' | 'plans' | 'data'>('users');
  const [userSearch, setUserSearch] = useState('');
  const [selectedEntity, setSelectedEntity] = useState('contacts');
  const [siteForm, setSiteForm] = useState<SiteConfig>({ ...DEFAULT_SITE_CONFIG });
  const [contentMsg, setContentMsg] = useState('');

  // Modals
  const [userModal, setUserModal] = useState<any>(null);
  const [planModal, setPlanModal] = useState<any>(null);
  const [recordModal, setRecordModal] = useState<any>(null);
  const [confirmAction, setConfirmAction] = useState<{ title: string; message: string; onConfirm: () => void } | null>(null);
  const [error, setError] = useState('');

  const { data: overview } = useQuery({
    queryKey: ['admin-overview'],
    queryFn: () => api<any>('/admin/overview'),
  });

  const { data: usersData } = useQuery({
    queryKey: ['admin-users'],
    queryFn: () => api<{ users: any[] }>('/admin/users'),
  });

  const { data: recordsData } = useQuery({
    queryKey: ['admin-records', selectedEntity],
    queryFn: () => api<{ records: any[]; config: any }>(`/admin/records/${selectedEntity}`),
    enabled: tab === 'data',
  });

  const { data: siteConfigData } = useQuery({
    queryKey: ['admin-site-config'],
    queryFn: () => api<{ config: SiteConfig }>('/admin/site-config'),
  });

  useEffect(() => {
    if (siteConfigData?.config) {
      setSiteForm({ ...DEFAULT_SITE_CONFIG, ...siteConfigData.config });
    }
  }, [siteConfigData]);

  const refreshAll = () => {
    queryClient.invalidateQueries({ queryKey: ['admin-overview'] });
    queryClient.invalidateQueries({ queryKey: ['admin-users'] });
    queryClient.invalidateQueries({ queryKey: ['admin-records'] });
    queryClient.invalidateQueries({ queryKey: ['admin-site-config'] });
    queryClient.invalidateQueries({ queryKey: ['site-config'] });
  };

  const saveSiteConfigMut = useMutation({
    mutationFn: (updates: Record<string, string>) =>
      api<{ config: SiteConfig; message: string }>('/admin/site-config', {
        method: 'PUT',
        body: JSON.stringify({ updates }),
      }),
    onSuccess: (res) => {
      refreshAll();
      setContentMsg(res.message || 'Site content & logos saved!');
      setError('');
      setTimeout(() => setContentMsg(''), 4000);
    },
    onError: (err: any) => setError(err.message || 'Failed to save site content'),
  });

  const resetSiteConfigMut = useMutation({
    mutationFn: () => api<{ config: SiteConfig; message: string }>('/admin/site-config/reset', { method: 'POST' }),
    onSuccess: (res) => {
      setSiteForm({ ...DEFAULT_SITE_CONFIG, ...res.config });
      refreshAll();
      setContentMsg(res.message || 'Site content reset to defaults');
      setTimeout(() => setContentMsg(''), 4000);
    },
  });

  const saveUserMut = useMutation({
    mutationFn: (payload: any) =>
      payload.id
        ? api(`/admin/users/${payload.id}`, { method: 'PUT', body: JSON.stringify(payload) })
        : api('/admin/users', { method: 'POST', body: JSON.stringify(payload) }),
    onSuccess: () => {
      refreshAll();
      setUserModal(null);
      setError('');
    },
    onError: (err: any) => setError(err.message || 'Failed to save user'),
  });

  const deleteUserMut = useMutation({
    mutationFn: (id: string) => api(`/admin/users/${id}`, { method: 'DELETE' }),
    onSuccess: refreshAll,
    onError: (err: any) => setError(err?.message || 'Failed to delete user'),
  });

  const suspendMut = useMutation({
    mutationFn: ({ id, suspended }: { id: string; suspended: boolean }) =>
      api(`/admin/users/${id}/suspend`, { method: 'POST', body: JSON.stringify({ suspended }) }),
    onSuccess: refreshAll,
  });

  const savePlanMut = useMutation({
    mutationFn: (payload: any) =>
      payload.id
        ? api(`/admin/plans/${payload.id}`, { method: 'PUT', body: JSON.stringify(payload) })
        : api('/admin/plans', { method: 'POST', body: JSON.stringify(payload) }),
    onSuccess: () => {
      refreshAll();
      setPlanModal(null);
      setError('');
    },
    onError: (err: any) => setError(err.message || 'Failed to save plan'),
  });

  const deletePlanMut = useMutation({
    mutationFn: (id: string) => api(`/admin/plans/${id}`, { method: 'DELETE' }),
    onSuccess: refreshAll,
  });

  const saveRecordMut = useMutation({
    mutationFn: (payload: any) =>
      payload.id
        ? api(`/admin/records/${selectedEntity}/${payload.id}`, { method: 'PUT', body: JSON.stringify(payload) })
        : api(`/admin/records/${selectedEntity}`, { method: 'POST', body: JSON.stringify(payload) }),
    onSuccess: () => {
      refreshAll();
      setRecordModal(null);
      setError('');
    },
    onError: (err: any) => setError(err.message || 'Failed to save record'),
  });

  const deleteRecordMut = useMutation({
    mutationFn: (id: string) => api(`/admin/records/${selectedEntity}/${id}`, { method: 'DELETE' }),
    onSuccess: refreshAll,
  });

  const plans = overview?.plans || [];
  const entities = overview?.entities || [];
  const users = (usersData?.users || []).filter((u) =>
    [u.full_name, u.email, u.username, u.user_code].some((v) =>
      String(v || '').toLowerCase().includes(userSearch.toLowerCase())
    )
  );
  const records = recordsData?.records || [];
  const activeConfig = recordsData?.config || entities.find((e: any) => e.key === selectedEntity);

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="h-10 w-10 rounded-xl bg-blue-700 text-white flex items-center justify-center shrink-0">
            <Shield className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-xl sm:text-2xl font-bold text-slate-900">Admin Control Center</h1>
            <p className="text-xs text-slate-500">Full CRUD control over users, subscription plans, and all website data</p>
          </div>
        </div>
      </div>

      {/* Admin Tabs */}
      <div className="flex flex-wrap gap-2">
        {[
          { key: 'users', label: `Users (${usersData?.users?.length ?? 0})`, icon: Users },
          { key: 'content', label: 'Site Content & Logos', icon: Globe },
          { key: 'plans', label: `Plans (${plans.length})`, icon: CreditCard },
          { key: 'data', label: 'All Data (Full CRUD)', icon: Database },
        ].map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.key}
              type="button"
              onClick={() => { setTab(t.key as any); setError(''); }}
              className={`px-3.5 sm:px-4 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition ${
                tab === t.key ? 'bg-blue-700 text-white' : 'bg-white border border-slate-200 text-slate-700 hover:border-blue-300'
              }`}
            >
              <Icon className="h-3.5 w-3.5" /> {t.label}
            </button>
          );
        })}
      </div>

      {error && tab !== 'content' && !userModal && !planModal && !recordModal && (
        <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-semibold">
          {error}
        </div>
      )}

      {/* TAB: SITE CONTENT, BRANDING & LOGOS */}
      {tab === 'content' && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            saveSiteConfigMut.mutate(siteForm);
          }}
          className="space-y-5"
        >
          {contentMsg && (
            <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold">
              {contentMsg}
            </div>
          )}
          {error && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-semibold">
              {error}
            </div>
          )}

          {/* Section 1: Logos & Brand Identity */}
          <div className="card p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <ImageIcon className="h-4 w-4 text-blue-700" />
                <h2 className="text-sm font-bold text-slate-900">Brand Identity & Logos</h2>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    setConfirmAction({
                      title: 'Reset Site Content',
                      message: 'Reset all site contents and logos back to defaults?',
                      onConfirm: () => resetSiteConfigMut.mutate(),
                    })
                  }
                  className="px-3 py-1.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <RotateCcw className="h-3.5 w-3.5" /> Reset Defaults
                </button>
                <button
                  type="submit"
                  disabled={saveSiteConfigMut.isPending}
                  className="btn-primary px-4 py-1.5 text-xs inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Save className="h-3.5 w-3.5" /> {saveSiteConfigMut.isPending ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </div>

            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">App / Website Name</label>
                <input
                  value={siteForm.app_name}
                  onChange={(e) => setSiteForm({ ...siteForm, app_name: e.target.value })}
                  className="input-field"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Sidebar Subtitle</label>
                <input
                  value={siteForm.app_subtitle}
                  onChange={(e) => setSiteForm({ ...siteForm, app_subtitle: e.target.value })}
                  className="input-field"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Primary Brand Color</label>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={siteForm.primary_color || '#1d4ed8'}
                    onChange={(e) => setSiteForm({ ...siteForm, primary_color: e.target.value })}
                    className="h-10 w-12 rounded-lg border border-slate-200 cursor-pointer"
                  />
                  <input
                    value={siteForm.primary_color}
                    onChange={(e) => setSiteForm({ ...siteForm, primary_color: e.target.value })}
                    className="input-field flex-1"
                  />
                </div>
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-600 mb-1">Full Tagline</label>
                <input
                  value={siteForm.tagline}
                  onChange={(e) => setSiteForm({ ...siteForm, tagline: e.target.value })}
                  className="input-field"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Short Tagline (Splash)</label>
                <input
                  value={siteForm.short_tagline}
                  onChange={(e) => setSiteForm({ ...siteForm, short_tagline: e.target.value })}
                  className="input-field"
                />
              </div>
            </div>

            <div className="grid sm:grid-cols-2 gap-4 pt-2 border-t border-slate-100">
              {/* App Logo Upload / URL */}
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-800">Main App Logo</span>
                  {siteForm.app_logo_url && (
                    <button
                      type="button"
                      onClick={() => setSiteForm({ ...siteForm, app_logo_url: '' })}
                      className="text-[11px] font-semibold text-red-600 hover:underline cursor-pointer"
                    >
                      Remove Logo
                    </button>
                  )}
                </div>
                <div className="flex items-center gap-3">
                  {siteForm.app_logo_url ? (
                    <img
                      src={siteForm.app_logo_url}
                      alt="App Logo Preview"
                      className="h-14 w-14 rounded-xl object-cover border border-slate-200 bg-white shrink-0"
                    />
                  ) : (
                    <div
                      style={{ backgroundColor: siteForm.primary_color || '#1d4ed8' }}
                      className="h-14 w-14 rounded-xl text-white flex items-center justify-center font-extrabold text-xl border-2 border-red-600 shrink-0"
                    >
                      {siteForm.app_name?.charAt(0)?.toUpperCase() || 'L'}
                    </div>
                  )}
                  <div className="flex-1 space-y-2">
                    <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-slate-300 text-xs font-semibold text-slate-700 hover:border-blue-400 cursor-pointer">
                      <Upload className="h-3.5 w-3.5" /> Upload Logo Image
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={async (e) => {
                          const file = e.target.files?.[0];
                          if (!file) return;
                          const dataUrl = await fileToLogoDataUrl(file);
                          setSiteForm((prev) => ({ ...prev, app_logo_url: dataUrl }));
                        }}
                      />
                    </label>
                    <input
                      value={siteForm.app_logo_url}
                      onChange={(e) => setSiteForm({ ...siteForm, app_logo_url: e.target.value })}
                      placeholder="Or paste logo image URL..."
                      className="input-field text-xs"
                    />
                  </div>
                </div>
              </div>

              {/* Partner Logo Upload / URL */}
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-800">Partner / Splash Logo ("from ...")</span>
                  <input
                    value={siteForm.partner_name}
                    onChange={(e) => setSiteForm({ ...siteForm, partner_name: e.target.value })}
                    placeholder="Partner Name"
                    className="px-2 py-1 rounded-lg border border-slate-200 bg-white text-xs w-36"
                  />
                </div>
                <div className="flex items-center gap-3">
                  {siteForm.partner_logo_url ? (
                    <img
                      src={siteForm.partner_logo_url}
                      alt="Partner Logo Preview"
                      className="h-14 w-20 rounded-xl object-contain border border-slate-200 bg-white p-1 shrink-0"
                    />
                  ) : (
                    <div className="h-14 w-20 rounded-xl bg-slate-200 text-slate-500 flex items-center justify-center text-[10px] font-semibold shrink-0">
                      No Logo
                    </div>
                  )}
                  <div className="flex-1 space-y-2">
                    <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-slate-300 text-xs font-semibold text-slate-700 hover:border-blue-400 cursor-pointer">
                      <Upload className="h-3.5 w-3.5" /> Upload Partner Logo
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={async (e) => {
                          const file = e.target.files?.[0];
                          if (!file) return;
                          const dataUrl = await fileToLogoDataUrl(file);
                          setSiteForm((prev) => ({ ...prev, partner_logo_url: dataUrl }));
                        }}
                      />
                    </label>
                    <input
                      value={siteForm.partner_logo_url}
                      onChange={(e) => setSiteForm({ ...siteForm, partner_logo_url: e.target.value })}
                      placeholder="Or paste partner logo URL..."
                      className="input-field text-xs"
                    />
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Section 2: Landing, Login & Register Content */}
          <div className="card p-5 space-y-4">
            <h2 className="text-sm font-bold text-slate-900">Landing, Login & Support Content</h2>
            <div className="grid sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Hero Badge</label>
                <input value={siteForm.hero_badge} onChange={(e) => setSiteForm({ ...siteForm, hero_badge: e.target.value })} className="input-field" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Footer Text</label>
                <input value={siteForm.footer_text} onChange={(e) => setSiteForm({ ...siteForm, footer_text: e.target.value })} className="input-field" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Hero Title Line 1</label>
                <input value={siteForm.hero_title_line1} onChange={(e) => setSiteForm({ ...siteForm, hero_title_line1: e.target.value })} className="input-field" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Hero Title Line 2 (Highlighted)</label>
                <input value={siteForm.hero_title_line2} onChange={(e) => setSiteForm({ ...siteForm, hero_title_line2: e.target.value })} className="input-field" />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-600 mb-1">Hero Subtitle</label>
                <textarea rows={2} value={siteForm.hero_subtitle} onChange={(e) => setSiteForm({ ...siteForm, hero_subtitle: e.target.value })} className="input-field" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Primary CTA Button</label>
                <input value={siteForm.hero_cta_primary} onChange={(e) => setSiteForm({ ...siteForm, hero_cta_primary: e.target.value })} className="input-field" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Secondary CTA Button</label>
                <input value={siteForm.hero_cta_secondary} onChange={(e) => setSiteForm({ ...siteForm, hero_cta_secondary: e.target.value })} className="input-field" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Login Badge</label>
                <input value={siteForm.login_badge} onChange={(e) => setSiteForm({ ...siteForm, login_badge: e.target.value })} className="input-field" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Login Headline</label>
                <input value={siteForm.login_headline} onChange={(e) => setSiteForm({ ...siteForm, login_headline: e.target.value })} className="input-field" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Register Headline</label>
                <input value={siteForm.register_headline} onChange={(e) => setSiteForm({ ...siteForm, register_headline: e.target.value })} className="input-field" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Support Email</label>
                <input value={siteForm.support_email} onChange={(e) => setSiteForm({ ...siteForm, support_email: e.target.value })} className="input-field" />
              </div>
            </div>
          </div>

          {/* Section 3: Public Pages Content */}
          <div className="card p-5 space-y-4">
            <h2 className="text-sm font-bold text-slate-900">Public Pages Content (About, Features, Privacy, Terms)</h2>
            <div className="grid md:grid-cols-2 gap-4">
              {[
                { prefix: 'about', label: 'About Page' },
                { prefix: 'features', label: 'Features Page' },
                { prefix: 'privacy', label: 'Privacy Policy Page' },
                { prefix: 'terms', label: 'Terms & Conditions Page' },
              ].map((pg) => (
                <div key={pg.prefix} className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
                  <p className="text-xs font-bold text-slate-800">{pg.label}</p>
                  <input
                    value={siteForm[`${pg.prefix}_title`] || ''}
                    onChange={(e) => setSiteForm({ ...siteForm, [`${pg.prefix}_title`]: e.target.value })}
                    placeholder="Title"
                    className="input-field text-xs"
                  />
                  <input
                    value={siteForm[`${pg.prefix}_subtitle`] || ''}
                    onChange={(e) => setSiteForm({ ...siteForm, [`${pg.prefix}_subtitle`]: e.target.value })}
                    placeholder="Subtitle"
                    className="input-field text-xs"
                  />
                  <textarea
                    rows={3}
                    value={siteForm[`${pg.prefix}_body`] || ''}
                    onChange={(e) => setSiteForm({ ...siteForm, [`${pg.prefix}_body`]: e.target.value })}
                    placeholder="Page body (one paragraph per line)"
                    className="input-field text-xs"
                  />
                </div>
              ))}
            </div>
            <div className="flex justify-end pt-2">
              <button
                type="submit"
                disabled={saveSiteConfigMut.isPending}
                className="btn-primary px-6 py-2.5 text-xs inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Save className="h-4 w-4" /> {saveSiteConfigMut.isPending ? 'Saving...' : 'Save All Site Content & Logos'}
              </button>
            </div>
          </div>
        </form>
      )}

      {/* TAB 2: USERS CRUD */}
      {tab === 'users' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row gap-3 justify-between">
            <div className="relative flex-1 max-w-md">
              <Search className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input value={userSearch} onChange={(e) => setUserSearch(e.target.value)} placeholder="Search users by name, @username, email..." className="input-field pl-10" />
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={async () => {
                  try {
                    const res = await api<{ users: any[]; totalUsers: number }>('/admin/users-with-data');
                    const blob = new Blob([JSON.stringify(res, null, 2)], { type: 'application/json' });
                    const url = URL.createObjectURL(blob);
                    const a = document.createElement('a');
                    a.href = url;
                    a.download = `linkwell-all-users-data-${new Date().toISOString().slice(0, 10)}.json`;
                    a.click();
                    URL.revokeObjectURL(url);
                  } catch (err: any) {
                    setError(err?.message || 'Failed to export users data');
                  }
                }}
                className="btn-secondary px-4 py-2.5 text-xs inline-flex items-center gap-1.5 cursor-pointer"
              >
                Export All Users Data
              </button>
              <button
                type="button"
                onClick={() => { setError(''); setUserModal({ full_name: '', email: '', username: '', mobile: '', password: '', role: 'user', plan_id: 'plan_free' }); }}
                className="btn-primary px-4 py-2.5 text-xs inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="h-4 w-4" /> Create User
              </button>
            </div>
          </div>

          {/* Mobile Users Cards */}
          <div className="md:hidden space-y-2.5">
            {users.map((u) => (
              <div key={u.id} className="card p-4 space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-semibold text-sm text-slate-900 truncate">{u.full_name}</p>
                    <p className="text-xs text-slate-500 truncate">{u.email}</p>
                    <p className="text-[11px] font-semibold text-blue-700 truncate">
                      @{u.username || '—'} {u.user_code ? `• ${u.user_code}` : ''}
                    </p>
                  </div>
                  <div className="flex flex-col items-end gap-1 shrink-0">
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${u.role === 'admin' ? 'bg-red-100 text-red-700' : 'bg-blue-50 text-blue-700'}`}>
                      {u.role}
                    </span>
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${u.is_suspended ? 'bg-red-100 text-red-700' : 'bg-emerald-100 text-emerald-700'}`}>
                      {u.is_suspended ? 'Suspended' : 'Active'}
                    </span>
                  </div>
                </div>
                <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100">
                  <span className="text-xs text-slate-500 font-medium">{u.plan_name || 'Starter'}</span>
                  <div className="flex items-center gap-2">
                    <button type="button" onClick={() => { setError(''); setUserModal({ ...u, password: '' }); }} className="px-2.5 py-1 rounded-lg bg-blue-50 text-xs font-semibold text-blue-700 cursor-pointer">
                      Edit
                    </button>
                    <button type="button" onClick={() => suspendMut.mutate({ id: u.id, suspended: !u.is_suspended })} className="px-2.5 py-1 rounded-lg bg-amber-50 text-xs font-semibold text-amber-700 cursor-pointer">
                      {u.is_suspended ? 'Activate' : 'Suspend'}
                    </button>
                    {u.username !== 'admin' && (
                      <button
                        type="button"
                        onClick={() =>
                          setConfirmAction({
                            title: 'Delete User',
                            message: `Permanently delete ${u.full_name}?`,
                            onConfirm: () => deleteUserMut.mutate(u.id),
                          })
                        }
                        className="px-2.5 py-1 rounded-lg bg-red-50 text-xs font-semibold text-red-600 cursor-pointer"
                      >
                        Delete
                      </button>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>

          <div className="hidden md:block card overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 text-[11px] uppercase text-slate-500">
                <tr>
                  <th className="p-3.5">User</th>
                  <th className="p-3.5">Username / ID</th>
                  <th className="p-3.5">Role</th>
                  <th className="p-3.5">Plan</th>
                  <th className="p-3.5">Status</th>
                  <th className="p-3.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {users.map((u) => (
                  <tr key={u.id}>
                    <td className="p-3.5">
                      <p className="font-semibold text-slate-900">{u.full_name}</p>
                      <p className="text-xs text-slate-500">{u.email}</p>
                    </td>
                    <td className="p-3.5 text-xs">
                      <p className="font-semibold text-blue-700">@{u.username || '—'}</p>
                      <p className="text-slate-400">{u.user_code}</p>
                    </td>
                    <td className="p-3.5">
                      <span className={`px-2 py-0.5 rounded-full text-[11px] font-bold uppercase ${u.role === 'admin' ? 'bg-red-100 text-red-700' : 'bg-blue-50 text-blue-700'}`}>
                        {u.role}
                      </span>
                    </td>
                    <td className="p-3.5 text-xs font-medium">{u.plan_name || 'Starter'}</td>
                    <td className="p-3.5">
                      <span className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${u.is_suspended ? 'bg-red-100 text-red-700' : 'bg-emerald-100 text-emerald-700'}`}>
                        {u.is_suspended ? 'Suspended' : 'Active'}
                      </span>
                    </td>
                    <td className="p-3.5 text-right space-x-2 whitespace-nowrap">
                      <button type="button" onClick={() => { setError(''); setUserModal({ ...u, password: '' }); }} className="text-xs font-semibold text-blue-700 hover:underline cursor-pointer">
                        Edit
                      </button>
                      <button type="button" onClick={() => suspendMut.mutate({ id: u.id, suspended: !u.is_suspended })} className="text-xs font-semibold text-amber-700 hover:underline cursor-pointer">
                        {u.is_suspended ? 'Activate' : 'Suspend'}
                      </button>
                      {u.username !== 'admin' && (
                        <button
                          type="button"
                          onClick={() =>
                            setConfirmAction({
                              title: 'Delete User',
                              message: `Permanently delete ${u.full_name}?`,
                              onConfirm: () => deleteUserMut.mutate(u.id),
                            })
                          }
                          className="text-xs font-semibold text-red-600 hover:underline cursor-pointer"
                        >
                          Delete
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 3: PLANS CRUD */}
      {tab === 'plans' && (
        <div className="space-y-4">
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => { setError(''); setPlanModal({ name: '', price_monthly: 0, price_yearly: 0, max_contacts: 100, max_quotations: 20, ai_enabled: false }); }}
              className="btn-primary px-4 py-2.5 text-xs inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="h-4 w-4" /> Add Plan
            </button>
          </div>
          <div className="grid sm:grid-cols-3 gap-4">
            {plans.map((p: any) => (
              <div key={p.id} className="card p-5 space-y-3">
                <div className="flex items-start justify-between">
                  <div>
                    <h3 className="font-bold text-base text-slate-900">{p.name}</h3>
                    <p className="text-xl font-extrabold text-blue-700 tabular-nums">₹{p.price_monthly}/mo</p>
                  </div>
                  <div className="flex gap-1.5">
                    <button type="button" onClick={() => setPlanModal(p)} className="p-1.5 rounded-lg bg-slate-100 text-slate-700 hover:text-blue-700 cursor-pointer"><Edit2 className="h-3.5 w-3.5" /></button>
                    <button
                      type="button"
                      onClick={() =>
                        setConfirmAction({
                          title: 'Delete Plan',
                          message: `Delete plan "${p.name}"?`,
                          onConfirm: () => deletePlanMut.mutate(p.id),
                        })
                      }
                      className="p-1.5 rounded-lg bg-red-50 text-red-600 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
                <div className="text-xs text-slate-600 space-y-1">
                  <p>Max Contacts: <strong>{p.max_contacts}</strong></p>
                  <p>Max Quotations: <strong>{p.max_quotations}</strong></p>
                  <p>AI Enabled: <strong>{p.ai_enabled ? 'Yes' : 'No'}</strong></p>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 4: WEBSITE DATA FULL CRUD */}
      {tab === 'data' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex flex-wrap gap-1.5">
              {entities.map((ent: any) => (
                <button
                  key={ent.key}
                  type="button"
                  onClick={() => setSelectedEntity(ent.key)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-semibold cursor-pointer ${
                    selectedEntity === ent.key ? 'bg-blue-700 text-white' : 'bg-white border border-slate-200 text-slate-700'
                  }`}
                >
                  {ent.label}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => {
                setError('');
                const blank: Record<string, any> = { user_id: usersData?.users?.[0]?.id || '' };
                (activeConfig?.columns || []).forEach((c: string) => {
                  if (c !== 'user_id') blank[c] = '';
                });
                setRecordModal(blank);
              }}
              className="btn-primary px-4 py-2 text-xs inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
            >
              <Plus className="h-4 w-4" /> Add {activeConfig?.label}
            </button>
          </div>

          {/* Mobile Records Cards */}
          <div className="md:hidden space-y-2.5">
            {records.length === 0 ? (
              <div className="card p-6 text-center text-xs text-slate-400">No records in {activeConfig?.label}</div>
            ) : (
              records.map((rec: any) => (
                <div key={rec.id} className="card p-4 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-semibold text-sm text-slate-900 truncate">{rec[activeConfig?.titleCol || 'id'] || rec.id}</p>
                      <p className="text-[11px] text-slate-500 truncate">
                        Owner: {rec.owner_username ? `@${rec.owner_username}` : rec.owner_email || rec.user_id}
                      </p>
                    </div>
                  </div>
                  <p className="text-xs text-slate-600 break-words">
                    {(activeConfig?.columns || [])
                      .filter((c: string) => c !== 'user_id' && c !== activeConfig?.titleCol && rec[c] !== null && rec[c] !== undefined && rec[c] !== '')
                      .slice(0, 4)
                      .map((c: string) => `${c}: ${rec[c]}`)
                      .join(' • ')}
                  </p>
                  <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                    <button type="button" onClick={() => { setError(''); setRecordModal({ ...rec }); }} className="px-3 py-1 rounded-lg bg-blue-50 text-xs font-semibold text-blue-700 cursor-pointer">Edit</button>
                    <button
                      type="button"
                      onClick={() =>
                        setConfirmAction({
                          title: `Delete ${activeConfig?.label || 'Record'}`,
                          message: 'Permanently delete this record?',
                          onConfirm: () => deleteRecordMut.mutate(rec.id),
                        })
                      }
                      className="px-3 py-1 rounded-lg bg-red-50 text-xs font-semibold text-red-600 cursor-pointer"
                    >
                      Delete
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>

          <div className="hidden md:block card overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 uppercase text-slate-500">
                <tr>
                  <th className="p-3">Title / Primary</th>
                  <th className="p-3">Owner</th>
                  <th className="p-3">Details</th>
                  <th className="p-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {records.length === 0 ? (
                  <tr><td colSpan={4} className="p-8 text-center text-slate-400">No records in {activeConfig?.label}</td></tr>
                ) : (
                  records.map((rec: any) => (
                    <tr key={rec.id}>
                      <td className="p-3 font-semibold text-slate-900">{rec[activeConfig?.titleCol || 'id'] || rec.id}</td>
                      <td className="p-3 text-slate-500">{rec.owner_username ? `@${rec.owner_username}` : rec.owner_email || rec.user_id}</td>
                      <td className="p-3 text-slate-600 max-w-md truncate">
                        {(activeConfig?.columns || [])
                          .filter((c: string) => c !== 'user_id' && c !== activeConfig?.titleCol && rec[c] !== null && rec[c] !== undefined && rec[c] !== '')
                          .slice(0, 4)
                          .map((c: string) => `${c}: ${rec[c]}`)
                          .join(' • ')}
                      </td>
                      <td className="p-3 text-right space-x-2 whitespace-nowrap">
                        <button type="button" onClick={() => { setError(''); setRecordModal({ ...rec }); }} className="text-blue-700 font-semibold hover:underline cursor-pointer">Edit</button>
                        <button
                          type="button"
                          onClick={() =>
                            setConfirmAction({
                              title: `Delete ${activeConfig?.label || 'Record'}`,
                              message: 'Permanently delete this record?',
                              onConfirm: () => deleteRecordMut.mutate(rec.id),
                            })
                          }
                          className="text-red-600 font-semibold hover:underline cursor-pointer"
                        >
                          Delete
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* USER CRUD MODAL */}
      {userModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-start sm:items-center justify-center p-3 sm:p-4 overflow-y-auto">
          <div className="w-full max-w-lg bg-white rounded-2xl my-auto p-4 sm:p-6 max-h-[90dvh] overflow-y-auto space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <h2 className="font-bold text-lg">{userModal.id ? 'Edit User' : 'Create User'}</h2>
              <button type="button" onClick={() => setUserModal(null)} className="p-1.5 rounded-lg bg-slate-100"><X className="h-4 w-4" /></button>
            </div>
            {error && <div className="p-2.5 rounded-xl bg-red-50 text-red-700 text-xs">{error}</div>}
            <form
              onSubmit={(e: FormEvent) => {
                e.preventDefault();
                saveUserMut.mutate(userModal);
              }}
              className="grid sm:grid-cols-2 gap-3"
            >
              <div>
                <label className="block text-xs font-semibold mb-1">Full Name *</label>
                <input required value={userModal.full_name} onChange={(e) => setUserModal({ ...userModal, full_name: e.target.value })} className="input-field" />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Username *</label>
                <input required value={userModal.username || ''} onChange={(e) => setUserModal({ ...userModal, username: e.target.value })} className="input-field" />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Email *</label>
                <input type="email" required value={userModal.email} onChange={(e) => setUserModal({ ...userModal, email: e.target.value })} className="input-field" />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Mobile</label>
                <input value={userModal.mobile || ''} onChange={(e) => setUserModal({ ...userModal, mobile: e.target.value })} className="input-field" />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Role</label>
                <select value={userModal.role} onChange={(e) => setUserModal({ ...userModal, role: e.target.value })} className="input-field">
                  <option value="user">User</option>
                  <option value="admin">Admin</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Plan</label>
                <select value={userModal.plan_id || 'plan_free'} onChange={(e) => setUserModal({ ...userModal, plan_id: e.target.value })} className="input-field">
                  {plans.map((p: any) => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold mb-1">{userModal.id ? 'New Password (optional)' : 'Password *'}</label>
                <input type="password" required={!userModal.id} value={userModal.password || ''} onChange={(e) => setUserModal({ ...userModal, password: e.target.value })} className="input-field" />
              </div>
              <div className="sm:col-span-2 flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setUserModal(null)} className="px-4 py-2 rounded-xl border text-xs font-semibold">Cancel</button>
                <button type="submit" className="btn-primary px-5 py-2 text-xs cursor-pointer">Save User</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* PLAN CRUD MODAL */}
      {planModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-start sm:items-center justify-center p-3 sm:p-4 overflow-y-auto">
          <div className="w-full max-w-md bg-white rounded-2xl my-auto p-4 sm:p-6 max-h-[90dvh] overflow-y-auto space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <h2 className="font-bold text-lg">{planModal.id ? 'Edit Plan' : 'Add Plan'}</h2>
              <button type="button" onClick={() => setPlanModal(null)} className="p-1.5 rounded-lg bg-slate-100"><X className="h-4 w-4" /></button>
            </div>
            <form
              onSubmit={(e: FormEvent) => {
                e.preventDefault();
                savePlanMut.mutate(planModal);
              }}
              className="space-y-3"
            >
              <input required value={planModal.name} onChange={(e) => setPlanModal({ ...planModal, name: e.target.value })} className="input-field" placeholder="Plan Name *" />
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold mb-1">Monthly (₹)</label>
                  <input type="number" value={planModal.price_monthly} onChange={(e) => setPlanModal({ ...planModal, price_monthly: Number(e.target.value) })} className="input-field" />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Yearly (₹)</label>
                  <input type="number" value={planModal.price_yearly} onChange={(e) => setPlanModal({ ...planModal, price_yearly: Number(e.target.value) })} className="input-field" />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Max Contacts</label>
                  <input type="number" value={planModal.max_contacts} onChange={(e) => setPlanModal({ ...planModal, max_contacts: Number(e.target.value) })} className="input-field" />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Max Quotations</label>
                  <input type="number" value={planModal.max_quotations} onChange={(e) => setPlanModal({ ...planModal, max_quotations: Number(e.target.value) })} className="input-field" />
                </div>
              </div>
              <label className="flex items-center gap-2 text-xs font-semibold">
                <input type="checkbox" checked={Boolean(planModal.ai_enabled)} onChange={(e) => setPlanModal({ ...planModal, ai_enabled: e.target.checked })} /> AI Enabled
              </label>
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setPlanModal(null)} className="px-4 py-2 rounded-xl border text-xs font-semibold">Cancel</button>
                <button type="submit" className="btn-primary px-5 py-2 text-xs cursor-pointer">Save Plan</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* GENERIC WEBSITE RECORD CRUD MODAL */}
      {recordModal && activeConfig && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-start sm:items-center justify-center p-3 sm:p-4 overflow-y-auto">
          <div className="w-full max-w-lg bg-white rounded-2xl my-auto p-4 sm:p-6 max-h-[90dvh] overflow-y-auto space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <h2 className="font-bold text-lg">{recordModal.id ? `Edit ${activeConfig.label}` : `Create ${activeConfig.label}`}</h2>
              <button type="button" onClick={() => setRecordModal(null)} className="p-1.5 rounded-lg bg-slate-100"><X className="h-4 w-4" /></button>
            </div>
            {error && <div className="p-2.5 rounded-xl bg-red-50 text-red-700 text-xs">{error}</div>}
            <form
              onSubmit={(e: FormEvent) => {
                e.preventDefault();
                saveRecordMut.mutate(recordModal);
              }}
              className="space-y-3"
            >
              {activeConfig.columns.map((col: string) => (
                <div key={col}>
                  <label className="block text-xs font-semibold mb-1 capitalize">{col.replace(/_/g, ' ')}</label>
                  {col === 'user_id' ? (
                    <select value={recordModal[col] || ''} onChange={(e) => setRecordModal({ ...recordModal, [col]: e.target.value })} className="input-field">
                      {(usersData?.users || []).map((u: any) => (
                        <option key={u.id} value={u.id}>{u.full_name} (@{u.username || u.email})</option>
                      ))}
                    </select>
                  ) : (
                    <input
                      value={recordModal[col] ?? ''}
                      onChange={(e) => setRecordModal({ ...recordModal, [col]: e.target.value })}
                      required={activeConfig.required?.includes(col)}
                      className="input-field"
                    />
                  )}
                </div>
              ))}
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setRecordModal(null)} className="px-4 py-2 rounded-xl border text-xs font-semibold">Cancel</button>
                <button type="submit" className="btn-primary px-5 py-2 text-xs cursor-pointer">Save</button>
              </div>
            </form>
          </div>
        </div>
      )}
      {/* IN-APP CONFIRMATION MODAL */}
      {confirmAction && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-start sm:items-center justify-center p-3 sm:p-4 overflow-y-auto">
          <div className="w-full max-w-sm bg-white rounded-2xl my-auto p-5 space-y-4 animate-fade-up">
            <div className="space-y-1.5">
              <h3 className="text-base font-bold text-slate-900">{confirmAction.title}</h3>
              <p className="text-sm text-slate-600">{confirmAction.message}</p>
            </div>
            <div className="flex gap-2.5">
              <button
                type="button"
                onClick={() => setConfirmAction(null)}
                className="flex-1 py-2.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  const fn = confirmAction.onConfirm;
                  setConfirmAction(null);
                  fn();
                }}
                className="flex-1 py-2.5 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-semibold cursor-pointer"
              >
                Confirm
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
