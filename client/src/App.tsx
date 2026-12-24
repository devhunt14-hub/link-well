import { Component, ErrorInfo, ReactNode, useEffect, useState } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useAuthStore } from './store/authStore';
import { api } from './lib/api';
import { RealtimeBridge } from './lib/realtime';
import { AlarmModal } from './components/AlarmModal';
import { CallOverlay } from './components/CallOverlay';
import { HeadsUpNotification } from './components/HeadsUpNotification';
import { AppLayout } from './components/AppLayout';
import { SwipeNavigation } from './components/SwipeNavigation';
import { BrandLogo, useSiteConfig } from './lib/siteConfig';

import { LandingPage } from './pages/LandingPage';
import { LoginPage, RegisterPage, ResetPasswordPage } from './pages/AuthPages';
import { OnboardingPage } from './pages/OnboardingPage';
import { PricingPage, PublicQrProfilePage, PublicQuotationPage, StaticInfoPage } from './pages/PublicPages';

import { DashboardPage } from './pages/DashboardPage';
import { ContactsPage } from './pages/ContactsPage';
import { EventsPage } from './pages/EventsPage';
import { MyQrPage, QrScannerPage } from './pages/QrPages';
import { NetworkPage } from './pages/NetworkPage';
import { MeetingsPage } from './pages/MeetingsPage';
import { QuotationsPage } from './pages/QuotationsPage';
import { SettingsPage } from './pages/SettingsPage';

import { FollowupsPage } from './pages/FollowupsPage';
import { LeadsPage } from './pages/LeadsPage';
import { CrmPage, TasksPage } from './pages/CrmAndTasksPage';
import { ProductsPage } from './pages/ProductsPage';
import { InvoicesPage } from './pages/InvoicesPage';
import { AiAssistantPage } from './pages/AiAssistantPage';
import { AnalyticsPage } from './pages/AnalyticsPage';
import { AdminLayout } from './pages/admin/AdminLayout';
import { AdminDashboard } from './pages/admin/AdminDashboard';
import { AdminOrganizations } from './pages/admin/AdminOrganizations';
import { AdminUsers } from './pages/admin/AdminUsers';
import { AdminUserDetail } from './pages/admin/AdminUserDetail';
import { AdminComplaints } from './pages/admin/AdminComplaints';
import { AdminAppContent } from './pages/admin/AdminAppContent';
import { AdminSettings } from './pages/admin/AdminSettings';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 20_000,
      gcTime: 5 * 60_000,
      refetchOnWindowFocus: false,
      refetchOnReconnect: true,
      refetchInterval: false,
      retry: 1,
    },
  },
});

class RouteErrorBoundary extends Component<
  { children: ReactNode },
  { hasError: boolean; message: string }
> {
  constructor(props: { children: ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error) {
    return { hasError: true, message: error?.message || 'Something went wrong' };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Route render error:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="card p-6 text-center space-y-3 max-w-md mx-auto my-8">
          <p className="font-bold text-slate-900">Could not load this view</p>
          <p className="text-xs text-slate-500">{this.state.message}</p>
          <button
            type="button"
            onClick={() => this.setState({ hasError: false, message: '' })}
            className="btn-primary px-4 py-2 text-xs cursor-pointer"
          >
            Retry
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

function ProtectedRoute({ children }: { children: ReactNode }) {
  const user = useAuthStore((s) => s.user);
  const token = useAuthStore((s) => s.token);
  if (!token || !user) {
    return <Navigate to="/login" replace />;
  }
  return (
    <AppLayout>
      <RouteErrorBoundary>{children}</RouteErrorBoundary>
    </AppLayout>
  );
}

function AdminRoute({ children }: { children: ReactNode }) {
  const user = useAuthStore((s) => s.user);
  const token = useAuthStore((s) => s.token);
  if (!token || !user) {
    return <Navigate to="/login" replace />;
  }
  if (user.role !== 'admin') {
    return <Navigate to="/dashboard" replace />;
  }
  return (
    <AdminLayout>
      <RouteErrorBoundary>{children}</RouteErrorBoundary>
    </AdminLayout>
  );
}

function AppRoutes() {
  const token = useAuthStore((s) => s.token);
  const user = useAuthStore((s) => s.user);
  const setAuth = useAuthStore((s) => s.setAuth);
  const logout = useAuthStore((s) => s.logout);
  const siteConfig = useSiteConfig();
  const isPublicDigitalCard = typeof window !== 'undefined' && window.location.pathname.startsWith('/p/');
  // If we already have cached user + token in localStorage (or visiting a public digital card /p/:token),
  // open immediately without blocking on splash or /auth/me.
  const [bootstrapping, setBootstrapping] = useState(!(token && user) && !isPublicDigitalCard);
  const [showSplash, setShowSplash] = useState(!isPublicDigitalCard);
  const [screenShield, setScreenShield] = useState(false);

  // Restrict copying, context menu, drag, print, and screenshot key combinations
  useEffect(() => {
    const isEditable = (target: EventTarget | null) => {
      if (!(target instanceof HTMLElement)) return false;
      const tag = target.tagName;
      return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
    };

    const blockCopyCut = (e: ClipboardEvent) => {
      if (isEditable(e.target)) return;
      e.preventDefault();
    };
    const blockContext = (e: MouseEvent) => {
      if (isEditable(e.target)) return;
      e.preventDefault();
    };
    const blockDrag = (e: DragEvent) => {
      if (isEditable(e.target)) return;
      e.preventDefault();
    };
    const triggerShield = () => {
      setScreenShield(true);
      try {
        if (navigator.clipboard?.writeText) {
          void navigator.clipboard.writeText('');
        }
      } catch {}
      window.setTimeout(() => setScreenShield(false), 1800);
    };
    const blockKeys = (e: KeyboardEvent) => {
      const k = e.key?.toLowerCase();
      const mod = e.ctrlKey || e.metaKey;
      if (e.key === 'PrintScreen' || (e.metaKey && e.shiftKey && (k === '3' || k === '4' || k === '5' || k === 's')) || (e.ctrlKey && e.shiftKey && k === 's')) {
        e.preventDefault();
        triggerShield();
        return;
      }
      if (mod && (k === 'p' || k === 's' || k === 'u')) {
        e.preventDefault();
        return;
      }
      if (mod && (k === 'c' || k === 'x') && !isEditable(e.target)) {
        e.preventDefault();
      }
    };
    const handleVisibility = () => {
      setScreenShield(document.hidden);
    };
    const handlePageHide = () => {
      setScreenShield(true);
    };
    const handlePageShow = () => {
      setScreenShield(document.hidden);
    };

    document.addEventListener('copy', blockCopyCut);
    document.addEventListener('cut', blockCopyCut);
    document.addEventListener('contextmenu', blockContext);
    document.addEventListener('dragstart', blockDrag);
    window.addEventListener('keydown', blockKeys, true);
    window.addEventListener('keyup', blockKeys, true);
    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('pagehide', handlePageHide);
    window.addEventListener('pageshow', handlePageShow);
    return () => {
      document.removeEventListener('copy', blockCopyCut);
      document.removeEventListener('cut', blockCopyCut);
      document.removeEventListener('contextmenu', blockContext);
      document.removeEventListener('dragstart', blockDrag);
      window.removeEventListener('keydown', blockKeys, true);
      window.removeEventListener('keyup', blockKeys, true);
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('pagehide', handlePageHide);
      window.removeEventListener('pageshow', handlePageShow);
    };
  }, []);

  useEffect(() => {
    const t = setTimeout(() => setShowSplash(false), 350);
    return () => clearTimeout(t);
  }, []);

  useEffect(() => {
    if (isPublicDigitalCard && !useAuthStore.getState().token) {
      return;
    }
    let active = true;
    api<{ user: any; token?: string }>('/auth/me')
      .then((res) => {
        if (!active || !res?.user) return;
        const resolvedToken = res.token || useAuthStore.getState().token;
        if (resolvedToken) {
          setAuth(res.user, resolvedToken);
        }
      })
      .catch((err: any) => {
        if (!active) return;
        // Only log out if the server explicitly rejects the session (401/403), never on offline/5xx errors
        if (err?.status === 401 || err?.status === 403) {
          if (useAuthStore.getState().token || useAuthStore.getState().user) {
            logout();
          }
        }
      })
      .finally(() => {
        if (active) setBootstrapping(false);
      });
    return () => {
      active = false;
    };
  }, [setAuth, logout]);

  if (showSplash || bootstrapping) {
    return (
      <div className="lw-boot-splash">
        <div style={{ height: 24 }} />
        <div className="lw-boot-center">
          <BrandLogo config={siteConfig} size="xl" />
          <div style={{ marginTop: 14, fontWeight: 800, fontSize: 20, color: '#0f172a', letterSpacing: '-0.02em' }}>
            {siteConfig.app_name}
          </div>
          <p style={{ marginTop: 4, fontSize: 12, color: '#64748b', fontWeight: 500 }}>
            {siteConfig.short_tagline}
          </p>
          <div className="lw-boot-bar"><div /></div>
        </div>
        <div className="lw-from-brand">
          <span style={{ fontSize: 11, fontWeight: 600, color: '#64748b', letterSpacing: '0.06em' }}>
            Smart Networking &amp; CRM
          </span>
        </div>
      </div>
    );
  }

  return (
    <>
      {screenShield && (
        <div
          aria-hidden="true"
          className="fixed inset-0 z-[9999] bg-black select-none"
        />
      )}
      <RealtimeBridge />
      <HeadsUpNotification />
      <AlarmModal />
      <CallOverlay />
      <SwipeNavigation>
        <Routes>
          {/* Root opens Admin Portal for admins, Dashboard for users, or Login if signed out */}
          <Route path="/" element={<Navigate to={user ? (user.role === 'admin' ? '/admin' : '/dashboard') : '/login'} replace />} />
          <Route path="/welcome" element={<LandingPage />} />
          <Route path="/about" element={<StaticInfoPage title={siteConfig.about_title} subtitle={siteConfig.about_subtitle} body={siteConfig.about_body.split('\n').filter(Boolean)} />} />
          <Route path="/features" element={<StaticInfoPage title={siteConfig.features_title} subtitle={siteConfig.features_subtitle} body={siteConfig.features_body.split('\n').filter(Boolean)} />} />
          <Route path="/pricing" element={<PricingPage />} />
          <Route path="/contact" element={<StaticInfoPage title="Contact Support" subtitle="We're here to help your business grow" body={[`Email: ${siteConfig.support_email}`, `Business Hours: ${siteConfig.support_hours}`]} />} />
          <Route path="/privacy" element={<StaticInfoPage title={siteConfig.privacy_title} subtitle={siteConfig.privacy_subtitle} body={siteConfig.privacy_body.split('\n').filter(Boolean)} />} />
          <Route path="/terms" element={<StaticInfoPage title={siteConfig.terms_title} subtitle={siteConfig.terms_subtitle} body={siteConfig.terms_body.split('\n').filter(Boolean)} />} />

          {/* Auth & Public Links */}
          <Route path="/login" element={token && user ? <Navigate to={user.role === 'admin' ? '/admin' : '/dashboard'} replace /> : <LoginPage />} />
          <Route path="/register" element={token && user ? <Navigate to={user.role === 'admin' ? '/admin' : '/dashboard'} replace /> : <RegisterPage />} />
          <Route path="/reset-password" element={token && user ? <Navigate to={user.role === 'admin' ? '/admin' : '/dashboard'} replace /> : <ResetPasswordPage />} />
          <Route path="/onboarding" element={<OnboardingPage />} />
          <Route path="/p/:token" element={<PublicQrProfilePage />} />
          <Route path="/q/:shareToken" element={<PublicQuotationPage />} />

          {/* Authenticated App */}
          <Route path="/dashboard" element={<ProtectedRoute><DashboardPage /></ProtectedRoute>} />
          <Route path="/contacts" element={<ProtectedRoute><ContactsPage /></ProtectedRoute>} />
          <Route path="/events" element={<ProtectedRoute><EventsPage /></ProtectedRoute>} />
          <Route path="/my-qr" element={<ProtectedRoute><MyQrPage /></ProtectedRoute>} />
          <Route path="/qr-scanner" element={<ProtectedRoute><QrScannerPage /></ProtectedRoute>} />
          <Route path="/network" element={<ProtectedRoute><NetworkPage /></ProtectedRoute>} />
          <Route path="/profile" element={<ProtectedRoute><NetworkPage forcedTab="profile" /></ProtectedRoute>} />
          <Route path="/meetings" element={<ProtectedRoute><MeetingsPage /></ProtectedRoute>} />
          <Route path="/followups" element={<ProtectedRoute><FollowupsPage /></ProtectedRoute>} />
          <Route path="/leads" element={<ProtectedRoute><LeadsPage /></ProtectedRoute>} />
          <Route path="/crm" element={<ProtectedRoute><CrmPage /></ProtectedRoute>} />
          <Route path="/tasks" element={<ProtectedRoute><TasksPage /></ProtectedRoute>} />
          <Route path="/products" element={<ProtectedRoute><ProductsPage /></ProtectedRoute>} />
          <Route path="/quotations" element={<ProtectedRoute><QuotationsPage /></ProtectedRoute>} />
          <Route path="/invoices" element={<ProtectedRoute><InvoicesPage /></ProtectedRoute>} />
          <Route path="/ai-assistant" element={<ProtectedRoute><AiAssistantPage /></ProtectedRoute>} />
          <Route path="/analytics" element={<ProtectedRoute><AnalyticsPage /></ProtectedRoute>} />
          <Route path="/settings" element={<ProtectedRoute><SettingsPage /></ProtectedRoute>} />

          {/* Admin Portal */}
          <Route path="/admin" element={<AdminRoute><AdminDashboard /></AdminRoute>} />
          <Route path="/admin/organizations" element={<AdminRoute><AdminOrganizations /></AdminRoute>} />
          <Route path="/admin/users" element={<AdminRoute><AdminUsers /></AdminRoute>} />
          <Route path="/admin/users/:id" element={<AdminRoute><AdminUserDetail /></AdminRoute>} />
          <Route path="/admin/complaints" element={<AdminRoute><AdminComplaints /></AdminRoute>} />
          <Route path="/admin/app-content" element={<AdminRoute><AdminAppContent /></AdminRoute>} />
          <Route path="/admin/settings" element={<AdminRoute><AdminSettings /></AdminRoute>} />

            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
      </SwipeNavigation>
    </>
  );
}

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <AppRoutes />
      </BrowserRouter>
    </QueryClientProvider>
  );
}
