import { FormEvent, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Activity,
  Ban,
  CheckCircle2,
  CreditCard,
  Database,
  ExternalLink,
  Globe,
  ImagePlus,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Megaphone,
  Menu,
  Pencil,
  Plus,
  RotateCcw,
  Save,
  Search,
  Shield,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { api } from '../lib/api';
import { fileToCompressedDataUrl, unregisterDevicePushOnLogout } from '../lib/pushNotifications';
import { DEFAULT_SITE_CONFIG, SiteConfig } from '../lib/siteConfig';
import { useAuthStore } from '../store/authStore';

type AdminTab = 'overview' | 'users' | 'content' | 'records' | 'plans' | 'broadcast' | 'security';

const CMS_GROUPS: { title: string; fields: { key: string; label: string; multiline?: boolean; type?: string }[] }[] = [
  {
    title: 'App Identity & Branding',
    fields: [
      { key: 'app_name', label: 'App Name' },
      { key: 'app_subtitle', label: 'App Subtitle' },
      { key: 'tagline', label: 'Full Tagline' },
      { key: 'short_tagline', label: 'Short Tagline' },
      { key: 'primary_color', label: 'Primary Color (Hex)', type: 'color' },
    ],
  },
  {
    title: 'Index / Landing Page',
    fields: [
      { key: 'hero_badge', label: 'Hero Badge' },
      { key: 'hero_title_line1', label: 'Hero Title Line 1' },
      { key: 'hero_title_line2', label: 'Hero Title Line 2' },
      { key: 'hero_subtitle', label: 'Hero Subtitle', multiline: true },
      { key: 'hero_cta_primary', label: 'Primary CTA Button' },
      { key: 'hero_cta_secondary', label: 'Secondary CTA Button' },
      { key: 'footer_text', label: 'Footer Text' },
    ],
  },
  {
    title: 'Login & Register Screens',
    fields: [
      { key: 'login_badge', label: 'Login Badge' },
      { key: 'login_headline', label: 'Login Headline' },
      { key: 'register_headline', label: 'Register Headline' },
    ],
  },
  {
    title: 'Support & Static Pages',
    fields: [
      { key: 'support_email', label: 'Support Email' },
      { key: 'support_hours', label: 'Support Hours' },
      { key: 'about_title', label: 'About Title' },
      { key: 'about_subtitle', label: 'About Subtitle' },
      { key: 'about_body', label: 'About Body', multiline: true },
      { key: 'features_title', label: 'Features Title' },
      { key: 'features_subtitle', label: 'Features Subtitle' },
      { key: 'features_body', label: 'Features Body', multiline: true },
      { key: 'privacy_title', label: 'Privacy Title' },
      { key: 'privacy_subtitle', label: 'Privacy Subtitle' },
      { key: 'privacy_body', label: 'Privacy Body', multiline: true },
      { key: 'terms_title', label: 'Terms Title' },
      { key: 'terms_subtitle', label: 'Terms Subtitle' },
      { key: 'terms_body', label: 'Terms Body', multiline: true },
    ],
  },
];

export function AdminPortalPage() {
  const user = useAuthStore((s) => s.user);
  const setUser = useAuthStore((s) => s.setUser);
  const logout = useAuthStore((s) => s.logout);
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [tab, setTab] = useState<AdminTab>('overview');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [toast, setToast] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  // Users state
  const [userSearch, setUserSearch] = useState('');
  const [userFilter, setUserFilter] = useState<'all' | 'active' | 'suspended' | 'admin'>('all');
  const [userModal, setUserModal] = useState<'add' | 'edit' | 'reset' | null>(null);
  const [selectedUser, setSelectedUser] = useState<any | null>(null);
  const [confirmDeleteUser, setConfirmDeleteUser] = useState<any | null>(null);
  const [userForm, setUserForm] = useState({
    full_name: '',
    email: '',
    username: '',
    mobile: '',
    password: '',
    role: 'user',
    plan_id: 'plan_free',
    is_verified: true,
  });

  // Content CMS state
  const [cmsDraft, setCmsDraft] = useState<SiteConfig>({ ...DEFAULT_SITE_CONFIG });

  // Records state
  const [selectedEntity, setSelectedEntity] = useState('contacts');
  const [recordSearch, setRecordSearch] = useState('');

  // Plans state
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

  // Broadcast state
  const [broadcastForm, setBroadcastForm] = useState({
    title: '',
    message: '',
    target: 'all' as 'all' | 'single',
    userId: '',
  });
  const [broadcasting, setBroadcasting] = useState(false);

  // Admin Security state
  const [adminCreds, setAdminCreds] = useState({
    full_name: user?.full_name || '',
    email: user?.email || '',
    username: user?.username || '',
    password: '',
    confirmPassword: '',
  });

  const notify = (msg: string) => {
    setErrorMsg('');
    setToast(msg);
    window.setTimeout(() => setToast(''), 3500);
  };

  const fail = (err: any) => {
    setToast('');
    setErrorMsg(err?.message || 'Action failed');
  };

  const { data: overviewData } = useQuery({
    queryKey: ['admin-overview'],
    queryFn: () => api<any>('/admin/overview'),
  });

  const { data: usersData } = useQuery({
    queryKey: ['admin-users'],
    queryFn: () => api<{ users: any[] }>('/admin/users'),
  });

  const { data: cmsData } = useQuery({
    queryKey: ['admin-site-config'],
    queryFn: () => api<{ config: SiteConfig }>('/admin/site-config'),
  });

  const { data: recordsData } = useQuery({
    queryKey: ['admin-records', selectedEntity],
    queryFn: () => api<{ records: any[]; config: any }>(`/admin/records/${selectedEntity}`),
    enabled: tab === 'records',
  });

  useEffect(() => {
    if (cmsData?.config) {
      setCmsDraft({ ...DEFAULT_SITE_CONFIG, ...cmsData.config });
    }
  }, [cmsData]);

  useEffect(() => {
    if (user) {
      setAdminCreds((prev) => ({
        ...prev,
        full_name: prev.full_name || user.full_name || '',
        email: prev.email || user.email || '',
        username: prev.username || user.username || '',
      }));
    }
  }, [user]);

  const stats = overviewData?.stats || {};
  const system = overviewData?.system || {};
  const plans = overviewData?.plans || [];
  const entities = overviewData?.entities || [];
  const users = usersData?.users || [];

  const filteredUsers = users.filter((u) => {
    const q = userSearch.trim().toLowerCase();
    const matchesSearch =
      !q ||
      String(u.full_name || '').toLowerCase().includes(q) ||
      String(u.email || '').toLowerCase().includes(q) ||
      String(u.username || '').toLowerCase().includes(q) ||
      String(u.mobile || '').toLowerCase().includes(q);
    if (!matchesSearch) return false;
    if (userFilter === 'active') return !u.is_suspended;
    if (userFilter === 'suspended') return Boolean(u.is_suspended);
    if (userFilter === 'admin') return u.role === 'admin';
    return true;
  });

  const filteredRecords = (recordsData?.records || []).filter((r: any) => {
    const q = recordSearch.trim().toLowerCase();
    if (!q) return true;
    return JSON.stringify(r).toLowerCase().includes(q);
  });

  const saveUserMut = useMutation({
    mutationFn: (payload: any) =>
      payload.id
        ? api(`/admin/users/${payload.id}`, { method: 'PUT', body: JSON.stringify(payload) })
        : api('/admin/users', { method: 'POST', body: JSON.stringify(payload) }),
    onSuccess: (_res, vars) => {
      queryClient.invalidateQueries({ queryKey: ['admin-users'] });
      queryClient.invalidateQueries({ queryKey: ['admin-overview'] });
      setUserModal(null);
      setSelectedUser(null);
      notify(vars.id ? 'User updated successfully' : 'New user created successfully');
    },
    onError: fail,
  });

  const suspendMut = useMutation({
    mutationFn: ({ id, suspended }: { id: string; suspended: boolean }) =>
      api(`/admin/users/${id}/suspend`, { method: 'POST', body: JSON.stringify({ suspended }) }),
    onSuccess: (_res, vars) => {
      queryClient.invalidateQueries({ queryKey: ['admin-users'] });
      queryClient.invalidateQueries({ queryKey: ['admin-overview'] });
      notify(vars.suspended ? 'User suspended' : 'User reactivated');
    },
    onError: fail,
  });

  const deleteUserMut = useMutation({
    mutationFn: (id: string) => api(`/admin/users/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      setConfirmDeleteUser(null);
      queryClient.invalidateQueries({ queryKey: ['admin-users'] });
      queryClient.invalidateQueries({ queryKey: ['admin-overview'] });
      notify('User deleted');
    },
    onError: fail,
  });

  const saveCmsMut = useMutation({
    mutationFn: (updates: Record<string, string>) =>
      api<{ config: SiteConfig; message: string }>('/admin/site-config', {
        method: 'PUT',
        body: JSON.stringify({ updates }),
      }),
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ['admin-site-config'] });
      queryClient.invalidateQueries({ queryKey: ['site-config'] });
      if (res?.config) setCmsDraft({ ...DEFAULT_SITE_CONFIG, ...res.config });
      notify('Site content, logo & branding saved live!');
    },
    onError: fail,
  });

  const resetCmsMut = useMutation({
    mutationFn: () => api<{ config: SiteConfig }>('/admin/site-config/reset', { method: 'POST' }),
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ['admin-site-config'] });
      queryClient.invalidateQueries({ queryKey: ['site-config'] });
      if (res?.config) setCmsDraft({ ...DEFAULT_SITE_CONFIG, ...res.config });
      notify('Site content reset to defaults');
    },
    onError: fail,
  });

  const deleteRecordMut = useMutation({
    mutationFn: (id: string) => api(`/admin/records/${selectedEntity}/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-records', selectedEntity] });
      queryClient.invalidateQueries({ queryKey: ['admin-overview'] });
      notify('Record deleted');
    },
    onError: fail,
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
    onError: fail,
  });

  const deletePlanMut = useMutation({
    mutationFn: (id: string) => api(`/admin/plans/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-overview'] });
      notify('Plan deleted');
    },
    onError: fail,
  });

  const updateAdminSelfMut = useMutation({
    mutationFn: (payload: any) => api<{ user: any; message: string }>('/admin/account', { method: 'PUT', body: JSON.stringify(payload) }),
    onSuccess: (res) => {
      if (res?.user && user) {
        setUser({ ...user, ...res.user });
      }
      setAdminCreds((prev) => ({ ...prev, password: '', confirmPassword: '' }));
      queryClient.invalidateQueries({ queryKey: ['admin-users'] });
      notify(res?.message || 'Admin credentials updated');
    },
    onError: fail,
  });

  const handleBroadcast = async (e: FormEvent) => {
    e.preventDefault();
    if (!broadcastForm.title.trim() || !broadcastForm.message.trim()) return;
    setBroadcasting(true);
    setErrorMsg('');
    try {
      const targets =
        broadcastForm.target === 'single'
          ? users.filter((u) => u.id === broadcastForm.userId)
          : users;
      if (targets.length === 0) {
        fail({ message: 'Select at least one recipient user' });
        return;
      }
      await Promise.all(
        targets.map((t) =>
          api('/admin/records/notifications', {
            method: 'POST',
            body: JSON.stringify({
              user_id: t.id,
              type: 'system',
              title: broadcastForm.title.trim(),
              message: broadcastForm.message.trim(),
              is_read: 0,
            }),
          })
        )
      );
      setBroadcastForm({ title: '', message: '', target: 'all', userId: '' });
      notify(`Announcement sent to ${targets.length} user(s)!`);
    } catch (err) {
      fail(err);
    } finally {
      setBroadcasting(false);
    }
  };

  if (user?.role !== 'admin') {
    return (
      <div className="card p-8 text-center max-w-md mx-auto my-8 space-y-2">
        <Shield className="h-8 w-8 text-red-600 mx-auto" />
        <h2 className="font-bold text-lg text-slate-900">Admin Access Required</h2>
        <p className="text-xs text-slate-500">Sign in with an administrator account to access the Admin Portal.</p>
      </div>
    );
  }

  const tabs: { key: AdminTab; label: string; icon: any }[] = [
    { key: 'overview', label: 'Overview', icon: LayoutDashboard },
    { key: 'users', label: `Users (${users.length})`, icon: Users },
    { key: 'content', label: 'Content & Logo', icon: Globe },
    { key: 'records', label: 'All Data', icon: Database },
    { key: 'plans', label: 'Plans', icon: CreditCard },
    { key: 'broadcast', label: 'Broadcast', icon: Megaphone },
    { key: 'security', label: 'Admin Credentials', icon: KeyRound },
  ];

  const handleLogout = async () => {
    await unregisterDevicePushOnLogout().catch(() => {});
    queryClient.clear();
    logout();
    navigate('/login');
  };

  const activeTabMeta = tabs.find((t) => t.key === tab) || tabs[0];

  return (
    <div className="min-h-dvh flex bg-slate-100 text-slate-900 overflow-x-clip">
      {/* Standalone Dark Admin Sidebar (Desktop) */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:fixed lg:inset-y-0 bg-slate-950 text-slate-200 border-r border-slate-800 z-30">
        <div className="h-16 px-5 flex items-center gap-3 border-b border-slate-800">
          <div className="h-9 w-9 rounded-xl bg-red-600 text-white flex items-center justify-center shrink-0">
            <Shield className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <p className="font-extrabold text-sm text-white tracking-tight truncate">LinkWell Admin</p>
            <p className="text-[10px] text-slate-400 font-semibold uppercase tracking-wider">Control Console</p>
          </div>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
          {tabs.map((t) => {
            const Icon = t.icon;
            const active = tab === t.key;
            return (
              <button
                key={t.key}
                type="button"
                onClick={() => setTab(t.key)}
                className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-[13px] font-semibold transition cursor-pointer ${
                  active
                    ? 'bg-red-600 text-white shadow-sm'
                    : 'text-slate-300 hover:bg-slate-800/80 hover:text-white'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span className="truncate">{t.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-3 border-t border-slate-800 space-y-2">
          <div className="px-3 py-2 rounded-xl bg-slate-900 border border-slate-800">
            <p className="text-xs font-bold text-white truncate">{user.full_name}</p>
            <p className="text-[11px] text-slate-400 truncate">@{user.username || 'admin'}</p>
          </div>
          <Link
            to="/dashboard"
            className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold text-slate-300 hover:bg-slate-800 hover:text-white transition"
          >
            <ExternalLink className="h-4 w-4" /> Open User Site
          </Link>
          <button
            type="button"
            onClick={handleLogout}
            className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold text-red-400 hover:bg-red-950/60 hover:text-red-300 transition cursor-pointer"
          >
            <LogOut className="h-4 w-4" /> Sign Out
          </button>
        </div>
      </aside>

      {/* Mobile Admin Drawer */}
      {sidebarOpen && (
        <div className="lg:hidden fixed inset-0 z-[95] bg-black/60 flex" onClick={() => setSidebarOpen(false)}>
          <div
            className="w-72 max-w-[82vw] bg-slate-950 text-slate-200 h-full flex flex-col safe-top safe-bottom shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="h-16 px-4 flex items-center justify-between border-b border-slate-800">
              <div className="flex items-center gap-2.5">
                <div className="h-8 w-8 rounded-lg bg-red-600 text-white flex items-center justify-center">
                  <Shield className="h-4 w-4" />
                </div>
                <span className="font-extrabold text-sm text-white">LinkWell Admin</span>
              </div>
              <button type="button" onClick={() => setSidebarOpen(false)} className="p-2 rounded-lg bg-slate-800 text-slate-300 cursor-pointer">
                <X className="h-4 w-4" />
              </button>
            </div>
            <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
              {tabs.map((t) => {
                const Icon = t.icon;
                const active = tab === t.key;
                return (
                  <button
                    key={t.key}
                    type="button"
                    onClick={() => {
                      setTab(t.key);
                      setSidebarOpen(false);
                    }}
                    className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-semibold cursor-pointer ${
                      active ? 'bg-red-600 text-white' : 'text-slate-300 hover:bg-slate-800'
                    }`}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    <span>{t.label}</span>
                  </button>
                );
              })}
            </nav>
            <div className="p-3 border-t border-slate-800 space-y-2">
              <Link
                to="/dashboard"
                className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-xs font-semibold text-slate-300 bg-slate-900"
              >
                <ExternalLink className="h-4 w-4" /> Open User Site
              </Link>
              <button
                type="button"
                onClick={handleLogout}
                className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-xs font-semibold text-red-400 bg-red-950/40 cursor-pointer"
              >
                <LogOut className="h-4 w-4" /> Sign Out
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main Admin Workspace */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
        <header className="sticky top-0 z-20 safe-top min-h-16 bg-slate-900 text-white border-b border-slate-800 px-4 lg:px-8 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden p-2 rounded-xl bg-slate-800 text-slate-200 cursor-pointer"
              aria-label="Open admin menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="min-w-0">
              <h1 className="font-extrabold text-base sm:text-lg tracking-tight truncate">{activeTabMeta.label}</h1>
              <p className="text-[11px] text-slate-400 hidden sm:block">Administrator Console • @{user.username || 'admin'}</p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <Link
              to="/dashboard"
              className="hidden sm:inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold"
            >
              <ExternalLink className="h-3.5 w-3.5" /> User Site
            </Link>
            <button
              type="button"
              onClick={() => {
                setSelectedUser(null);
                setUserForm({ full_name: '', email: '', username: '', mobile: '', password: '', role: 'user', plan_id: 'plan_free', is_verified: true });
                setUserModal('add');
              }}
              className="px-3.5 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <UserPlus className="h-4 w-4" /> <span className="hidden sm:inline">Add User</span>
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 lg:p-8 max-w-7xl w-full min-w-0 mx-auto space-y-5 safe-bottom">
          {toast && (
            <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold flex items-center gap-2 animate-fade-up">
              <CheckCircle2 className="h-4 w-4 shrink-0" /> {toast}
            </div>
          )}
          {errorMsg && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-semibold animate-fade-up">
              {errorMsg}
            </div>
          )}

      {/* 1. OVERVIEW */}
      {tab === 'overview' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
            {[
              { label: 'Total Users', value: stats.totalUsers ?? 0 },
              { label: 'Active Users', value: stats.activeUsers ?? 0 },
              { label: 'Suspended', value: stats.suspendedUsers ?? 0, warn: (stats.suspendedUsers ?? 0) > 0 },
              { label: 'Verified', value: stats.verifiedUsers ?? 0 },
              { label: 'Contacts', value: stats.totalContacts ?? 0 },
              { label: 'Leads', value: stats.totalLeads ?? 0 },
              { label: 'Quotations', value: stats.totalQuotations ?? 0 },
              { label: 'Invoices', value: stats.totalInvoices ?? 0 },
              { label: 'Events', value: stats.totalEvents ?? 0 },
              { label: 'Plans', value: plans.length },
            ].map((s) => (
              <div key={s.label} className="card p-4">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">{s.label}</p>
                <p className={`text-2xl font-extrabold tabular-nums mt-1 ${s.warn ? 'text-red-600' : 'text-slate-900'}`}>
                  {s.value}
                </p>
              </div>
            ))}
          </div>

          <div className="grid lg:grid-cols-2 gap-4">
            <div className="card p-5 space-y-3">
              <h2 className="font-bold text-sm text-slate-900 flex items-center gap-2">
                <Activity className="h-4 w-4 text-blue-700" /> System Health
              </h2>
              <div className="grid grid-cols-3 gap-3 text-xs">
                <div className="p-3 rounded-xl bg-slate-50">
                  <p className="text-slate-500">Uptime</p>
                  <p className="font-bold text-slate-900 mt-0.5">{Math.round((system.uptimeSeconds || 0) / 60)} min</p>
                </div>
                <div className="p-3 rounded-xl bg-slate-50">
                  <p className="text-slate-500">Node</p>
                  <p className="font-bold text-slate-900 mt-0.5">{system.nodeVersion || '—'}</p>
                </div>
                <div className="p-3 rounded-xl bg-slate-50">
                  <p className="text-slate-500">Memory</p>
                  <p className="font-bold text-slate-900 mt-0.5">{system.memoryMb || 0} MB</p>
                </div>
              </div>
            </div>

            <div className="card p-5 space-y-3">
              <h2 className="font-bold text-sm text-slate-900">Quick Admin Actions</h2>
              <div className="grid grid-cols-2 gap-2">
                <button type="button" onClick={() => setTab('users')} className="btn-secondary py-2.5 px-3 text-xs gap-1.5 cursor-pointer">
                  <Users className="h-3.5 w-3.5" /> Manage Users
                </button>
                <button type="button" onClick={() => setTab('content')} className="btn-secondary py-2.5 px-3 text-xs gap-1.5 cursor-pointer">
                  <Globe className="h-3.5 w-3.5" /> Edit Logo &amp; Content
                </button>
                <button type="button" onClick={() => setTab('broadcast')} className="btn-secondary py-2.5 px-3 text-xs gap-1.5 cursor-pointer">
                  <Megaphone className="h-3.5 w-3.5" /> Send Announcement
                </button>
                <button type="button" onClick={() => setTab('security')} className="btn-secondary py-2.5 px-3 text-xs gap-1.5 cursor-pointer">
                  <KeyRound className="h-3.5 w-3.5" /> Reset Admin Login
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 2. USERS MANAGEMENT */}
      {tab === 'users' && (
        <div className="space-y-4">
          <div className="card p-3.5 flex flex-col sm:flex-row gap-2.5">
            <div className="relative flex-1">
              <Search className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                value={userSearch}
                onChange={(e) => setUserSearch(e.target.value)}
                placeholder="Search name, email, username, or mobile..."
                className="input-field pl-10"
              />
            </div>
            <select value={userFilter} onChange={(e) => setUserFilter(e.target.value as any)} className="input-field sm:w-40">
              <option value="all">All Users</option>
              <option value="active">Active</option>
              <option value="suspended">Suspended</option>
              <option value="admin">Admins</option>
            </select>
          </div>

          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
            {filteredUsers.map((u) => (
              <div key={u.id} className={`card p-4 space-y-3 ${u.is_suspended ? 'border-red-300 bg-red-50/20' : ''}`}>
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${u.role === 'admin' ? 'bg-slate-900 text-white' : 'bg-blue-100 text-blue-800'}`}>
                        {u.role}
                      </span>
                      {u.is_suspended ? (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-red-600 text-white">Suspended</span>
                      ) : (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-emerald-100 text-emerald-800">Active</span>
                      )}
                    </div>
                    <h3 className="font-bold text-sm text-slate-900 mt-1.5 truncate">{u.full_name}</h3>
                    <p className="text-xs text-blue-700 font-semibold truncate">@{u.username || 'user'} • {u.user_code || ''}</p>
                    <p className="text-xs text-slate-500 truncate">{u.email}</p>
                    {u.mobile && <p className="text-xs text-slate-500 truncate">{u.mobile}</p>}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedUser(u);
                      setUserForm({
                        full_name: u.full_name || '',
                        email: u.email || '',
                        username: u.username || '',
                        mobile: u.mobile || '',
                        password: '',
                        role: u.role || 'user',
                        plan_id: u.plan_id || 'plan_free',
                        is_verified: Boolean(u.is_verified),
                      });
                      setUserModal('edit');
                    }}
                    className="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-blue-50 text-slate-700 hover:text-blue-700 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Pencil className="h-3 w-3" /> Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedUser(u);
                      setUserForm((prev) => ({ ...prev, username: u.username || '', password: '' }));
                      setUserModal('reset');
                    }}
                    className="px-2.5 py-1.5 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-800 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                    title="Reset Username / Password"
                  >
                    <KeyRound className="h-3 w-3" /> Reset
                  </button>
                  {u.id !== user.id && (
                    <>
                      <button
                        type="button"
                        onClick={() => suspendMut.mutate({ id: u.id, suspended: !u.is_suspended })}
                        className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1 cursor-pointer ${
                          u.is_suspended
                            ? 'bg-emerald-50 hover:bg-emerald-100 text-emerald-700'
                            : 'bg-red-50 hover:bg-red-100 text-red-700'
                        }`}
                      >
                        {u.is_suspended ? <UserCheck className="h-3 w-3" /> : <Ban className="h-3 w-3" />}
                        {u.is_suspended ? 'Activate' : 'Suspend'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteUser(u)}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 ml-auto cursor-pointer"
                        title="Delete User"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 3. CONTENT, LOGO & BRANDING CMS */}
      {tab === 'content' && (
        <div className="space-y-4">
          <div className="card p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-bold text-base text-slate-900">App Logo &amp; Branding</h2>
                <p className="text-xs text-slate-500">Changes update live across the index page, login, signup, and user portal.</p>
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => resetCmsMut.mutate()}
                  disabled={resetCmsMut.isPending}
                  className="btn-secondary px-3.5 py-2 text-xs gap-1.5 cursor-pointer"
                >
                  <RotateCcw className="h-3.5 w-3.5" /> Reset Defaults
                </button>
                <button
                  type="button"
                  onClick={() => saveCmsMut.mutate(cmsDraft)}
                  disabled={saveCmsMut.isPending}
                  className="btn-primary px-4 py-2 text-xs gap-1.5 cursor-pointer"
                >
                  <Save className="h-3.5 w-3.5" /> {saveCmsMut.isPending ? 'Saving...' : 'Save All Changes'}
                </button>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center gap-4 p-4 rounded-xl bg-slate-50 border border-slate-200">
              <div className="h-16 w-16 rounded-2xl bg-white border border-slate-200 flex items-center justify-center overflow-hidden shrink-0">
                {cmsDraft.app_logo_url ? (
                  <img src={cmsDraft.app_logo_url} alt="App Logo" className="h-full w-full object-cover" />
                ) : (
                  <span className="font-extrabold text-xl text-blue-700">{cmsDraft.app_name?.charAt(0) || 'L'}</span>
                )}
              </div>
              <div className="flex-1 space-y-2 min-w-0">
                <div className="flex flex-wrap gap-2">
                  <label className="px-3.5 py-2 rounded-xl bg-blue-50 hover:bg-blue-100 text-blue-700 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer">
                    <ImagePlus className="h-4 w-4" /> Upload Logo
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={async (e) => {
                        const f = e.target.files?.[0];
                        if (!f) return;
                        try {
                          const dataUrl = await fileToCompressedDataUrl(f, 360);
                          setCmsDraft((prev) => ({ ...prev, app_logo_url: dataUrl }));
                        } catch {
                          fail({ message: 'Could not read logo image' });
                        }
                        e.target.value = '';
                      }}
                    />
                  </label>
                  {cmsDraft.app_logo_url && (
                    <button
                      type="button"
                      onClick={() => setCmsDraft((prev) => ({ ...prev, app_logo_url: '' }))}
                      className="px-3 py-2 rounded-xl bg-red-50 text-red-700 text-xs font-semibold cursor-pointer"
                    >
                      Remove Logo
                    </button>
                  )}
                </div>
                <input
                  value={cmsDraft.app_logo_url}
                  onChange={(e) => setCmsDraft((prev) => ({ ...prev, app_logo_url: e.target.value }))}
                  placeholder="Or paste logo URL / data URI..."
                  className="input-field text-xs"
                />
              </div>
            </div>
          </div>

          {CMS_GROUPS.map((group) => (
            <div key={group.title} className="card p-5 space-y-3.5">
              <h3 className="font-bold text-sm text-slate-900 border-b border-slate-100 pb-2">{group.title}</h3>
              <div className="grid sm:grid-cols-2 gap-3.5">
                {group.fields.map((f) => (
                  <div key={f.key} className={f.multiline ? 'sm:col-span-2' : ''}>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">{f.label}</label>
                    {f.multiline ? (
                      <textarea
                        rows={3}
                        value={cmsDraft[f.key] || ''}
                        onChange={(e) => setCmsDraft((prev) => ({ ...prev, [f.key]: e.target.value }))}
                        className="input-field"
                      />
                    ) : f.type === 'color' ? (
                      <div className="flex items-center gap-2">
                        <input
                          type="color"
                          value={cmsDraft[f.key] || '#1d4ed8'}
                          onChange={(e) => setCmsDraft((prev) => ({ ...prev, [f.key]: e.target.value }))}
                          className="h-10 w-14 rounded-lg border border-slate-200 cursor-pointer"
                        />
                        <input
                          value={cmsDraft[f.key] || ''}
                          onChange={(e) => setCmsDraft((prev) => ({ ...prev, [f.key]: e.target.value }))}
                          className="input-field flex-1"
                        />
                      </div>
                    ) : (
                      <input
                        value={cmsDraft[f.key] || ''}
                        onChange={(e) => setCmsDraft((prev) => ({ ...prev, [f.key]: e.target.value }))}
                        className="input-field"
                      />
                    )}
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* 4. ALL DATA / RECORDS */}
      {tab === 'records' && (
        <div className="space-y-4">
          <div className="card p-3.5 flex flex-col sm:flex-row gap-2.5">
            <select value={selectedEntity} onChange={(e) => setSelectedEntity(e.target.value)} className="input-field sm:w-52">
              {entities.map((en: any) => (
                <option key={en.key} value={en.key}>{en.label}</option>
              ))}
            </select>
            <div className="relative flex-1">
              <Search className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input value={recordSearch} onChange={(e) => setRecordSearch(e.target.value)} placeholder="Search records..." className="input-field pl-10" />
            </div>
          </div>

          <div className="card p-4 space-y-2.5">
            {filteredRecords.length === 0 ? (
              <p className="text-xs text-slate-500 py-6 text-center">No records found.</p>
            ) : (
              filteredRecords.slice(0, 60).map((r: any) => {
                const titleKey = recordsData?.config?.titleCol || 'id';
                return (
                  <div key={r.id} className="p-3 rounded-xl bg-slate-50 border border-slate-100 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-bold text-xs text-slate-900 truncate">{String(r[titleKey] || r.id)}</p>
                      <p className="text-[11px] text-slate-500 truncate">
                        Owner: {r.owner_username ? `@${r.owner_username}` : r.owner_email || r.user_id}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => deleteRecordMut.mutate(r.id)}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 shrink-0 cursor-pointer"
                      title="Delete record"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* 5. PLANS */}
      {tab === 'plans' && (
        <div className="space-y-4">
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => {
                setEditingPlanId(null);
                setPlanForm({ name: '', price_monthly: 0, price_yearly: 0, max_contacts: 100, max_quotations: 20, ai_enabled: false });
                setPlanModal(true);
              }}
              className="btn-primary px-4 py-2 text-xs gap-1.5 cursor-pointer"
            >
              <Plus className="h-4 w-4" /> Add Plan
            </button>
          </div>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {plans.map((p: any) => (
              <div key={p.id} className="card p-5 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="font-bold text-base text-slate-900">{p.name}</h3>
                    <p className="text-xs text-blue-700 font-semibold">₹{p.price_monthly}/mo • ₹{p.price_yearly}/yr</p>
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
                      className="p-1.5 rounded-lg bg-slate-100 text-slate-600 cursor-pointer"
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
                <p className="text-xs text-slate-600">
                  Max Contacts: <strong>{p.max_contacts}</strong> • Max Quotations: <strong>{p.max_quotations}</strong> • AI: <strong>{p.ai_enabled ? 'Yes' : 'No'}</strong>
                </p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 6. BROADCAST ANNOUNCEMENTS */}
      {tab === 'broadcast' && (
        <form onSubmit={handleBroadcast} className="card p-5 max-w-2xl space-y-4">
          <div>
            <h2 className="font-bold text-base text-slate-900">Send System Announcement</h2>
            <p className="text-xs text-slate-500">Push an in-app notification to all users or a single user.</p>
          </div>
          <div className="grid sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold mb-1">Audience</label>
              <select
                value={broadcastForm.target}
                onChange={(e) => setBroadcastForm({ ...broadcastForm, target: e.target.value as any })}
                className="input-field"
              >
                <option value="all">All Users ({users.length})</option>
                <option value="single">Single User</option>
              </select>
            </div>
            {broadcastForm.target === 'single' && (
              <div>
                <label className="block text-xs font-semibold mb-1">Select User</label>
                <select
                  required
                  value={broadcastForm.userId}
                  onChange={(e) => setBroadcastForm({ ...broadcastForm, userId: e.target.value })}
                  className="input-field"
                >
                  <option value="">Choose user...</option>
                  {users.map((u) => (
                    <option key={u.id} value={u.id}>{u.full_name} (@{u.username})</option>
                  ))}
                </select>
              </div>
            )}
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">Title *</label>
            <input required value={broadcastForm.title} onChange={(e) => setBroadcastForm({ ...broadcastForm, title: e.target.value })} className="input-field" placeholder="Scheduled Maintenance / New Feature" />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">Message *</label>
            <textarea required rows={3} value={broadcastForm.message} onChange={(e) => setBroadcastForm({ ...broadcastForm, message: e.target.value })} className="input-field" placeholder="Write your announcement message..." />
          </div>
          <button type="submit" disabled={broadcasting} className="btn-primary px-5 py-2.5 text-xs gap-1.5 cursor-pointer">
            <Megaphone className="h-4 w-4" /> {broadcasting ? 'Sending...' : 'Send Announcement'}
          </button>
        </form>
      )}

      {/* 7. ADMIN CREDENTIALS (RESET OWN USERNAME & PASSWORD) */}
      {tab === 'security' && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (adminCreds.password && adminCreds.password !== adminCreds.confirmPassword) {
              fail({ message: 'Passwords do not match' });
              return;
            }
            updateAdminSelfMut.mutate({
              full_name: adminCreds.full_name,
              email: adminCreds.email,
              username: adminCreds.username,
              ...(adminCreds.password ? { password: adminCreds.password } : {}),
            });
          }}
          className="card p-5 max-w-lg space-y-4"
        >
          <div>
            <h2 className="font-bold text-base text-slate-900">Reset Admin Username &amp; Password</h2>
            <p className="text-xs text-slate-500">Update your own administrator login credentials securely.</p>
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">Admin Display Name</label>
            <input value={adminCreds.full_name} onChange={(e) => setAdminCreds({ ...adminCreds, full_name: e.target.value })} className="input-field" />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">Admin Username</label>
            <input required value={adminCreds.username} onChange={(e) => setAdminCreds({ ...adminCreds, username: e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, '') })} className="input-field" placeholder="admin" />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">Admin Email</label>
            <input type="email" required value={adminCreds.email} onChange={(e) => setAdminCreds({ ...adminCreds, email: e.target.value })} className="input-field" />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">New Password (leave blank to keep current)</label>
            <input type="password" minLength={6} value={adminCreds.password} onChange={(e) => setAdminCreds({ ...adminCreds, password: e.target.value })} className="input-field" placeholder="Enter new password" />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">Confirm New Password</label>
            <input type="password" value={adminCreds.confirmPassword} onChange={(e) => setAdminCreds({ ...adminCreds, confirmPassword: e.target.value })} className="input-field" placeholder="Re-enter new password" />
          </div>
          <button type="submit" disabled={updateAdminSelfMut.isPending} className="btn-primary px-5 py-2.5 text-xs gap-1.5 cursor-pointer">
            <KeyRound className="h-4 w-4" /> {updateAdminSelfMut.isPending ? 'Updating...' : 'Update Admin Credentials'}
          </button>
        </form>
      )}

      {/* ADD / EDIT / RESET USER MODAL */}
      {userModal && (
        <div className="fixed inset-0 z-[90] bg-slate-900/60 flex items-start sm:items-center justify-center ios-modal-overlay">
          <div className="card w-full max-w-md my-auto p-5 ios-modal-card space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <h3 className="font-bold text-base text-slate-900">
                {userModal === 'add' ? 'Add New User' : userModal === 'reset' ? `Reset Credentials: @${selectedUser?.username}` : 'Edit User'}
              </h3>
              <button type="button" onClick={() => setUserModal(null)} className="p-1.5 rounded-lg bg-slate-100 cursor-pointer">
                <X className="h-4 w-4" />
              </button>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (userModal === 'reset') {
                  saveUserMut.mutate({
                    id: selectedUser.id,
                    username: userForm.username,
                    ...(userForm.password ? { password: userForm.password } : {}),
                  });
                } else if (userModal === 'edit') {
                  saveUserMut.mutate({ id: selectedUser.id, ...userForm });
                } else {
                  saveUserMut.mutate(userForm);
                }
              }}
              className="space-y-3"
            >
              {userModal !== 'reset' && (
                <>
                  <input required placeholder="Full Name *" value={userForm.full_name} onChange={(e) => setUserForm({ ...userForm, full_name: e.target.value })} className="input-field" />
                  <input type="email" required placeholder="Email *" value={userForm.email} onChange={(e) => setUserForm({ ...userForm, email: e.target.value })} className="input-field" />
                  <input placeholder="Mobile" value={userForm.mobile} onChange={(e) => setUserForm({ ...userForm, mobile: e.target.value })} className="input-field" />
                </>
              )}
              <input placeholder="Username" value={userForm.username} onChange={(e) => setUserForm({ ...userForm, username: e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, '') })} className="input-field" />
              <input
                type="password"
                required={userModal === 'add'}
                minLength={userModal === 'add' ? 6 : undefined}
                placeholder={userModal === 'add' ? 'Password (min 6 chars) *' : 'New Password (optional)'}
                value={userForm.password}
                onChange={(e) => setUserForm({ ...userForm, password: e.target.value })}
                className="input-field"
              />
              {userModal !== 'reset' && (
                <div className="grid grid-cols-2 gap-2">
                  <select value={userForm.role} onChange={(e) => setUserForm({ ...userForm, role: e.target.value })} className="input-field">
                    <option value="user">User</option>
                    <option value="admin">Admin</option>
                  </select>
                  <select value={userForm.plan_id} onChange={(e) => setUserForm({ ...userForm, plan_id: e.target.value })} className="input-field">
                    {plans.map((p: any) => (
                      <option key={p.id} value={p.id}>{p.name}</option>
                    ))}
                  </select>
                </div>
              )}
              <div className="flex gap-2 pt-2">
                <button type="button" onClick={() => setUserModal(null)} className="btn-secondary flex-1 py-2.5 text-xs cursor-pointer">Cancel</button>
                <button type="submit" disabled={saveUserMut.isPending} className="btn-primary flex-1 py-2.5 text-xs cursor-pointer">
                  {saveUserMut.isPending ? 'Saving...' : userModal === 'add' ? 'Create User' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* CONFIRM DELETE USER MODAL */}
      {confirmDeleteUser && (
        <div className="fixed inset-0 z-[90] bg-slate-900/60 flex items-center justify-center ios-modal-overlay">
          <div className="card w-full max-w-sm p-5 space-y-4">
            <div>
              <h3 className="font-bold text-base text-slate-900">Delete User?</h3>
              <p className="text-xs text-slate-600 mt-1">
                Permanently delete <strong>{confirmDeleteUser.full_name}</strong> (@{confirmDeleteUser.username}) and all their data?
              </p>
            </div>
            <div className="flex gap-2">
              <button type="button" onClick={() => setConfirmDeleteUser(null)} className="btn-secondary flex-1 py-2.5 text-xs cursor-pointer">Cancel</button>
              <button
                type="button"
                disabled={deleteUserMut.isPending}
                onClick={() => deleteUserMut.mutate(confirmDeleteUser.id)}
                className="flex-1 py-2.5 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-semibold cursor-pointer"
              >
                {deleteUserMut.isPending ? 'Deleting...' : 'Delete'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* PLAN MODAL */}
      {planModal && (
        <div className="fixed inset-0 z-[90] bg-slate-900/60 flex items-start sm:items-center justify-center ios-modal-overlay">
          <div className="card w-full max-w-md my-auto p-5 ios-modal-card space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <h3 className="font-bold text-base text-slate-900">{editingPlanId ? 'Edit Plan' : 'Add Plan'}</h3>
              <button type="button" onClick={() => setPlanModal(false)} className="p-1.5 rounded-lg bg-slate-100 cursor-pointer"><X className="h-4 w-4" /></button>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                savePlanMut.mutate(editingPlanId ? { id: editingPlanId, ...planForm } : planForm);
              }}
              className="space-y-3"
            >
              <input required placeholder="Plan Name *" value={planForm.name} onChange={(e) => setPlanForm({ ...planForm, name: e.target.value })} className="input-field" />
              <div className="grid grid-cols-2 gap-2">
                <input type="number" placeholder="Monthly ₹" value={planForm.price_monthly} onChange={(e) => setPlanForm({ ...planForm, price_monthly: Number(e.target.value) })} className="input-field" />
                <input type="number" placeholder="Yearly ₹" value={planForm.price_yearly} onChange={(e) => setPlanForm({ ...planForm, price_yearly: Number(e.target.value) })} className="input-field" />
                <input type="number" placeholder="Max Contacts" value={planForm.max_contacts} onChange={(e) => setPlanForm({ ...planForm, max_contacts: Number(e.target.value) })} className="input-field" />
                <input type="number" placeholder="Max Quotations" value={planForm.max_quotations} onChange={(e) => setPlanForm({ ...planForm, max_quotations: Number(e.target.value) })} className="input-field" />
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
        </main>
      </div>
    </div>
  );
}
