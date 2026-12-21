import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, RotateCcw, Save } from 'lucide-react';
import { api } from '../../lib/api';
import { DEFAULT_SITE_CONFIG, SiteConfig } from '../../lib/siteConfig';
import { LogoUploader } from '../../components/admin/LogoUploader';

const SECTIONS: { title: string; fields: { key: string; label: string; multiline?: boolean; type?: string }[] }[] = [
  {
    title: 'Branding',
    fields: [
      { key: 'app_name', label: 'App Name' },
      { key: 'app_subtitle', label: 'App Subtitle' },
      { key: 'partner_name', label: 'Partner Name' },
      { key: 'primary_color', label: 'Primary Color', type: 'color' },
    ],
  },
  {
    title: 'Landing Page',
    fields: [
      { key: 'hero_badge', label: 'Hero Badge' },
      { key: 'hero_title_line1', label: 'Hero Title Line 1' },
      { key: 'hero_title_line2', label: 'Hero Title Line 2' },
      { key: 'hero_subtitle', label: 'Hero Subtitle', multiline: true },
      { key: 'hero_cta_primary', label: 'Primary CTA' },
      { key: 'hero_cta_secondary', label: 'Secondary CTA' },
    ],
  },
  {
    title: 'Login & Register Text',
    fields: [
      { key: 'login_badge', label: 'Login Badge' },
      { key: 'login_headline', label: 'Login Headline' },
      { key: 'register_headline', label: 'Register Headline' },
    ],
  },
  {
    title: 'About',
    fields: [
      { key: 'about_title', label: 'About Title' },
      { key: 'about_subtitle', label: 'About Subtitle' },
      { key: 'about_body', label: 'About Body', multiline: true },
    ],
  },
  {
    title: 'Features',
    fields: [
      { key: 'features_title', label: 'Features Title' },
      { key: 'features_subtitle', label: 'Features Subtitle' },
      { key: 'features_body', label: 'Features Body', multiline: true },
    ],
  },
  {
    title: 'Privacy',
    fields: [
      { key: 'privacy_title', label: 'Privacy Title' },
      { key: 'privacy_subtitle', label: 'Privacy Subtitle' },
      { key: 'privacy_body', label: 'Privacy Body', multiline: true },
    ],
  },
  {
    title: 'Terms',
    fields: [
      { key: 'terms_title', label: 'Terms Title' },
      { key: 'terms_subtitle', label: 'Terms Subtitle' },
      { key: 'terms_body', label: 'Terms Body', multiline: true },
    ],
  },
  {
    title: 'Footer & Support',
    fields: [
      { key: 'footer_text', label: 'Footer Text' },
      { key: 'support_email', label: 'Support Email' },
      { key: 'support_hours', label: 'Support Hours' },
    ],
  },
];

export function AdminAppContent() {
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState<SiteConfig>({ ...DEFAULT_SITE_CONFIG });
  const [toast, setToast] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const { data } = useQuery({
    queryKey: ['admin-site-config'],
    queryFn: () => api<{ config: SiteConfig }>('/admin/site-config'),
  });

  useEffect(() => {
    if (data?.config) {
      setDraft({ ...DEFAULT_SITE_CONFIG, ...data.config });
    }
  }, [data]);

  const notify = (m: string) => {
    setErrorMsg('');
    setToast(m);
    window.setTimeout(() => setToast(''), 3500);
  };

  const saveMut = useMutation({
    mutationFn: (updates: Record<string, string>) =>
      api<{ config: SiteConfig }>('/admin/site-config', { method: 'PUT', body: JSON.stringify({ updates }) }),
    onSuccess: (res) => {
      if (res?.config) setDraft({ ...DEFAULT_SITE_CONFIG, ...res.config });
      queryClient.invalidateQueries({ queryKey: ['admin-site-config'] });
      queryClient.invalidateQueries({ queryKey: ['site-config'] });
      notify('App content & branding saved live!');
    },
    onError: (err: any) => setErrorMsg(err?.message || 'Save failed'),
  });

  const resetMut = useMutation({
    mutationFn: () => api<{ config: SiteConfig }>('/admin/site-config/reset', { method: 'POST' }),
    onSuccess: (res) => {
      if (res?.config) setDraft({ ...DEFAULT_SITE_CONFIG, ...res.config });
      queryClient.invalidateQueries({ queryKey: ['admin-site-config'] });
      queryClient.invalidateQueries({ queryKey: ['site-config'] });
      notify('Reset to default content');
    },
    onError: (err: any) => setErrorMsg(err?.message || 'Reset failed'),
  });

  const primary = draft.primary_color || '#1d4ed8';

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-slate-600 dark:text-slate-400">
          Edit branding, logos, landing page, auth text, legal pages, and support details.
        </p>
        <div className="flex gap-2">
          <button
            type="button"
            disabled={resetMut.isPending}
            onClick={() => resetMut.mutate()}
            className="btn-secondary px-3.5 py-2 text-xs gap-1.5 cursor-pointer dark:bg-slate-900 dark:border-slate-700 dark:text-slate-200"
          >
            <RotateCcw className="h-3.5 w-3.5" /> Reset to default
          </button>
          <button
            type="button"
            disabled={saveMut.isPending}
            onClick={() => saveMut.mutate(draft)}
            className="btn-primary px-4 py-2 text-xs gap-1.5 cursor-pointer"
            style={{ backgroundColor: primary }}
          >
            <Save className="h-3.5 w-3.5" /> {saveMut.isPending ? 'Saving...' : 'Save Changes'}
          </button>
        </div>
      </div>

      {toast && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold flex items-center gap-2">
          <CheckCircle2 className="h-4 w-4 shrink-0" /> {toast}
        </div>
      )}
      {errorMsg && <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-semibold">{errorMsg}</div>}

      {/* Logo Uploaders */}
      <div className="grid md:grid-cols-2 gap-4">
        <LogoUploader
          label="App Logo"
          target="app_logo_url"
          value={draft.app_logo_url || ''}
          onChange={(url) => setDraft((prev) => ({ ...prev, app_logo_url: url }))}
          onUploaded={() => {
            queryClient.invalidateQueries({ queryKey: ['site-config'] });
            notify('App logo uploaded!');
          }}
        />
        <LogoUploader
          label="Partner Logo"
          target="partner_logo_url"
          value={draft.partner_logo_url || ''}
          onChange={(url) => setDraft((prev) => ({ ...prev, partner_logo_url: url }))}
          onUploaded={() => {
            queryClient.invalidateQueries({ queryKey: ['site-config'] });
            notify('Partner logo uploaded!');
          }}
        />
      </div>

      {/* Live Preview: Landing Hero + Login Card */}
      <div className="grid lg:grid-cols-2 gap-4">
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
          <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Live Landing Hero Preview</p>
          <div className="rounded-xl p-5 text-white space-y-2.5" style={{ backgroundColor: primary }}>
            <span className="inline-block px-2.5 py-0.5 rounded-full bg-white/20 text-[10px] font-bold uppercase">
              {draft.hero_badge}
            </span>
            <h3 className="text-lg font-extrabold leading-tight">
              {draft.hero_title_line1}
              <br />
              {draft.hero_title_line2}
            </h3>
            <p className="text-xs text-white/85 line-clamp-3">{draft.hero_subtitle}</p>
            <div className="flex flex-wrap gap-2 pt-1">
              <span className="px-3 py-1.5 rounded-lg bg-white text-slate-900 text-[11px] font-bold">
                {draft.hero_cta_primary}
              </span>
              <span className="px-3 py-1.5 rounded-lg bg-white/20 text-white text-[11px] font-semibold">
                {draft.hero_cta_secondary}
              </span>
            </div>
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
          <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Live Login Preview</p>
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-5 text-center space-y-2.5 text-slate-900">
            <div className="flex items-center justify-center gap-2">
              {draft.app_logo_url ? (
                <img src={draft.app_logo_url} alt="Logo" className="h-8 w-8 rounded-lg object-contain bg-white border border-slate-200" />
              ) : (
                <div className="h-8 w-8 rounded-lg text-white font-bold flex items-center justify-center" style={{ backgroundColor: primary }}>
                  {draft.app_name?.charAt(0) || 'L'}
                </div>
              )}
              <span className="font-extrabold text-base">{draft.app_name}</span>
            </div>
            <span className="inline-block px-2.5 py-0.5 rounded-full bg-blue-50 text-[10px] font-bold uppercase" style={{ color: primary }}>
              {draft.login_badge}
            </span>
            <p className="font-extrabold text-lg">{draft.login_headline}</p>
            <div className="max-w-[220px] mx-auto space-y-2">
              <div className="h-8 rounded-lg bg-white border border-slate-200" />
              <div className="h-8 rounded-full text-white text-xs font-bold flex items-center justify-center" style={{ backgroundColor: primary }}>
                Log in
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Field Sections */}
      <div className="space-y-4">
        {SECTIONS.map((sec) => (
          <div key={sec.title} className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3.5">
            <h3 className="font-bold text-sm border-b border-slate-100 dark:border-slate-800 pb-2">{sec.title}</h3>
            <div className="grid sm:grid-cols-2 gap-3.5">
              {sec.fields.map((f) => (
                <div key={f.key} className={f.multiline ? 'sm:col-span-2' : ''}>
                  <label className="block text-xs font-semibold mb-1">{f.label}</label>
                  {f.multiline ? (
                    <textarea
                      rows={3}
                      value={draft[f.key] || ''}
                      onChange={(e) => setDraft((prev) => ({ ...prev, [f.key]: e.target.value }))}
                      className="input-field dark:bg-slate-950 dark:border-slate-700 dark:text-white"
                    />
                  ) : f.type === 'color' ? (
                    <div className="flex items-center gap-2">
                      <input
                        type="color"
                        value={draft[f.key] || '#1d4ed8'}
                        onChange={(e) => setDraft((prev) => ({ ...prev, [f.key]: e.target.value }))}
                        className="h-10 w-14 rounded-lg border border-slate-200 cursor-pointer"
                      />
                      <input
                        value={draft[f.key] || ''}
                        onChange={(e) => setDraft((prev) => ({ ...prev, [f.key]: e.target.value }))}
                        className="input-field flex-1 dark:bg-slate-950 dark:border-slate-700 dark:text-white"
                      />
                    </div>
                  ) : (
                    <input
                      value={draft[f.key] || ''}
                      onChange={(e) => setDraft((prev) => ({ ...prev, [f.key]: e.target.value }))}
                      className="input-field dark:bg-slate-950 dark:border-slate-700 dark:text-white"
                    />
                  )}
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
