import { ReactNode, Suspense, lazy, useEffect, useState } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useAuthStore } from './store/authStore';
import { api } from './lib/api';
import { RealtimeBridge } from './lib/realtime';
import { AlarmModal } from './components/AlarmModal';
import { AppLayout } from './components/AppLayout';

import { LandingPage } from './pages/LandingPage';
import { LoginPage, RegisterPage } from './pages/AuthPages';
import { OnboardingPage } from './pages/OnboardingPage';
import { PricingPage, PublicQrProfilePage, PublicQuotationPage, StaticInfoPage } from './pages/PublicPages';

const DashboardPage = lazy(() => import('./pages/DashboardPage').then((m) => ({ default: m.DashboardPage })));
const ContactsPage = lazy(() => import('./pages/ContactsPage').then((m) => ({ default: m.ContactsPage })));
const EventsPage = lazy(() => import('./pages/EventsPage').then((m) => ({ default: m.EventsPage })));
const MyQrPage = lazy(() => import('./pages/QrPages').then((m) => ({ default: m.MyQrPage })));
const QrScannerPage = lazy(() => import('./pages/QrPages').then((m) => ({ default: m.QrScannerPage })));
const NetworkPage = lazy(() => import('./pages/NetworkPage').then((m) => ({ default: m.NetworkPage })));
const MeetingsPage = lazy(() => import('./pages/MeetingsPage').then((m) => ({ default: m.MeetingsPage })));
const FollowupsPage = lazy(() => import('./pages/FollowupsPage').then((m) => ({ default: m.FollowupsPage })));
const LeadsPage = lazy(() => import('./pages/LeadsPage').then((m) => ({ default: m.LeadsPage })));
const CrmPage = lazy(() => import('./pages/CrmAndTasksPage').then((m) => ({ default: m.CrmPage })));
const TasksPage = lazy(() => import('./pages/CrmAndTasksPage').then((m) => ({ default: m.TasksPage })));
const ProductsPage = lazy(() => import('./pages/ProductsPage').then((m) => ({ default: m.ProductsPage })));
const QuotationsPage = lazy(() => import('./pages/QuotationsPage').then((m) => ({ default: m.QuotationsPage })));
const InvoicesPage = lazy(() => import('./pages/InvoicesPage').then((m) => ({ default: m.InvoicesPage })));
const AiAssistantPage = lazy(() => import('./pages/AiAssistantPage').then((m) => ({ default: m.AiAssistantPage })));
const AnalyticsPage = lazy(() => import('./pages/AnalyticsPage').then((m) => ({ default: m.AnalyticsPage })));
const SettingsPage = lazy(() => import('./pages/SettingsPage').then((m) => ({ default: m.SettingsPage })));
const AdminPage = lazy(() => import('./pages/AdminPage').then((m) => ({ default: m.AdminPage })));

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 5000,
      refetchOnWindowFocus: true,
      refetchInterval: 15000,
      retry: 1,
    },
  },
});

function ProtectedRoute({ children }: { children: ReactNode }) {
  const user = useAuthStore((s) => s.user);
  const token = useAuthStore((s) => s.token);
  if (!token || !user) {
    return <Navigate to="/login" replace />;
  }
  return <AppLayout>{children}</AppLayout>;
}

function AppRoutes() {
  const token = useAuthStore((s) => s.token);
  const user = useAuthStore((s) => s.user);
  const setUser = useAuthStore((s) => s.setUser);
  const logout = useAuthStore((s) => s.logout);
  const [bootstrapping, setBootstrapping] = useState(Boolean(token));
  const [showSplash, setShowSplash] = useState(true);

  useEffect(() => {
    const t = setTimeout(() => setShowSplash(false), 900);
    return () => clearTimeout(t);
  }, []);

  useEffect(() => {
    if (!token) {
      setBootstrapping(false);
      return;
    }
    api<{ user: any }>('/auth/me')
      .then((res) => setUser(res.user))
      .catch(() => logout())
      .finally(() => setBootstrapping(false));
  }, [token, setUser, logout]);

  if (showSplash || bootstrapping) {
    return (
      <div className="lw-boot-splash">
        <div style={{ height: 24 }} />
        <div className="lw-boot-center">
          <div className="lw-boot-logo">L</div>
          <div style={{ marginTop: 14, fontWeight: 800, fontSize: 20, color: '#0f172a', letterSpacing: '-0.02em' }}>
            LinkWell
          </div>
          <p style={{ marginTop: 4, fontSize: 12, color: '#64748b', fontWeight: 500 }}>
            Every Connection Counts.
          </p>
          <div className="lw-boot-bar"><div /></div>
        </div>
        <div className="lw-from-brand">
          <span style={{ fontSize: 11, fontWeight: 600, color: '#64748b', letterSpacing: '0.06em', textTransform: 'uppercase' }}>
            from
          </span>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <svg width="24" height="24" viewBox="0 0 32 32" fill="none" xmlns="http://www.w3.org/2000/svg">
              <rect width="32" height="32" rx="8" fill="#DC2626" />
              <path d="M8 10H24V13.5H17.8V23H14.2V13.5H8V10Z" fill="white" />
              <circle cx="22.5" cy="21" r="2.5" fill="#1D4ED8" />
            </svg>
            <span style={{ fontSize: 15, fontWeight: 800, color: '#1d4ed8', letterSpacing: '-0.02em' }}>
              Techkey Monk
            </span>
          </div>
        </div>
      </div>
    );
  }

  return (
    <>
      <RealtimeBridge />
      <AlarmModal />
      <Suspense fallback={<div className="min-h-screen flex items-center justify-center text-sm text-slate-500">Loading module...</div>}>
        <Routes>
          {/* Root opens Login (or Dashboard if signed in) */}
          <Route path="/" element={<Navigate to={user ? '/dashboard' : '/login'} replace />} />
          <Route path="/welcome" element={<LandingPage />} />
          <Route path="/about" element={<StaticInfoPage title="About LinkWell" subtitle="Every Connection Counts. Every Opportunity Matters." body={['LinkWell unifies professional networking, QR digital cards, smart clock-style meeting alarms, CRM pipelines, GST quotations, and invoice management into one mobile-first SaaS platform.']} />} />
          <Route path="/features" element={<StaticInfoPage title="Platform Features" subtitle="Built for Founders, Sales Teams & Networkers" body={['• Smart Contact Management with Duplicate Detection & OCR Card Scanner', '• QR Connect & Event Networking Analytics', '• Clock-Style Meeting Alarms with Snooze & Multi-Device Sync', '• Kanban Lead Pipeline, Quotations with Revisions, & Invoice Payment Tracking']} />} />
          <Route path="/pricing" element={<PricingPage />} />
          <Route path="/contact" element={<StaticInfoPage title="Contact Support" subtitle="We're here to help your business grow" body={['Email: support@linkwell.app', 'Business Hours: Monday – Saturday, 9:00 AM – 7:00 PM IST']} />} />
          <Route path="/privacy" element={<StaticInfoPage title="Privacy Policy" subtitle="Your networking records belong strictly to you" body={['LinkWell enforces strict multi-tenant user isolation. Private contact notes, leads, quotations, and invoices are never shared with other users. Public QR profiles only display fields you explicitly enable in Privacy Settings.']} />} />
          <Route path="/terms" element={<StaticInfoPage title="Terms & Conditions" subtitle="LinkWell SaaS Terms of Service" body={['By using LinkWell, you agree to use the platform for legitimate business networking, CRM, and invoicing purposes.']} />} />

          {/* Auth & Public Links */}
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<RegisterPage />} />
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
          <Route path="/admin" element={<ProtectedRoute><AdminPage /></ProtectedRoute>} />

          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Suspense>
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
