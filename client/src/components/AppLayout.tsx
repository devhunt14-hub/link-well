import { FormEvent, ReactNode, useEffect, useRef, useState } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Html5Qrcode } from 'html5-qrcode';
import {
  Camera,
  LayoutDashboard,
  Users,
  Network,
  QrCode,
  ScanLine,
  Bell,
  BellRing,
  Clock,
  TrendingUp,
  Briefcase,
  FileText,
  Receipt,
  Sparkles,
  BarChart3,
  Settings,
  Shield,
  Plus,
  Menu,
  X,
  LogOut,
  Wifi,
  WifiOff,
  CheckSquare,
  MessageSquare,
  UserPlus,
  User,
  Check,
  Upload,
  CheckCircle2,
  Search,
  CalendarDays,
  Save,
  Share2,
  Trash2,
} from 'lucide-react';
import { useAuthStore } from '../store/authStore';
import { api } from '../lib/api';
import { formatFromDetails, loadSavedFromDetails, saveFromDetails } from '../lib/quotationDefaults';
import { shareApplication } from '../lib/share';
import { BrandLogo, useSiteConfig } from '../lib/siteConfig';
import { enableDevicePushNotifications, showOsNotification, unregisterDevicePushOnLogout } from '../lib/pushNotifications';
import { runHighAccuracyOcr } from '../lib/ocrParser';
import { COUNTRY_CODES, getCurrentTimeStr, getTodayDateStr } from '../lib/countryCodes';
import { CameraOcrModal } from './CameraOcrModal';
import { PermissionsModal } from './PermissionsModal';

const SIDEBAR_ITEMS = [
  { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/contacts', label: 'Contacts', icon: Users },
  { to: '/events', label: 'Events & Invites', icon: CalendarDays },
  { to: '/network?tab=search', label: 'Search', icon: Search },
  { to: '/network?tab=messages', label: 'Messages', icon: MessageSquare },
  { to: '/profile', label: 'Profile', icon: User },
  { to: '/qr-scanner', label: 'QR Scanner', icon: ScanLine },
  { to: '/my-qr', label: 'My QR Code', icon: QrCode },
  { to: '/meetings', label: 'Meetings & Alarms', icon: BellRing },
  { to: '/followups', label: 'Follow-ups', icon: Clock },
  { to: '/leads', label: 'Leads Pipeline', icon: TrendingUp },
  { to: '/crm', label: 'CRM & Customers', icon: Briefcase },
  { to: '/tasks', label: 'Tasks', icon: CheckSquare },
  { to: '/quotations', label: 'Quotations', icon: FileText },
  { to: '/invoices', label: 'Invoices', icon: Receipt },
  { to: '/settings', label: 'Settings', icon: Settings },
];

function isNavItemActive(to: string, pathname: string, search: string): boolean {
  const [targetPath, targetQuery] = to.split('?');
  const currentTab = new URLSearchParams(search).get('tab');

  if (targetPath === '/network') {
    if (pathname !== '/network') return false;
    const expectedTab = new URLSearchParams(targetQuery || '').get('tab') || 'search';
    const resolvedCurrentTab = currentTab || 'search';
    return resolvedCurrentTab === expectedTab;
  }

  if (targetPath === '/profile') {
    return pathname === '/profile' || (pathname === '/network' && currentTab === 'profile');
  }

  return pathname === targetPath || pathname.startsWith(`${targetPath}/`);
}

export function AppLayout({ children }: { children: ReactNode }) {
  const user = useAuthStore((s) => s.user);
  const isConnected = useAuthStore((s) => s.isConnected);
  const logout = useAuthStore((s) => s.logout);
  const siteConfig = useSiteConfig();
  const navigate = useNavigate();
  const location = useLocation();
  const queryClient = useQueryClient();
  const [moreOpen, setMoreOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [reqOpen, setReqOpen] = useState(false);
  const reqBoxRef = useRef<HTMLDivElement | null>(null);
  const notifBoxRef = useRef<HTMLDivElement | null>(null);

  // Close popovers and drawers cleanly whenever the route changes
  useEffect(() => {
    setReqOpen(false);
    setNotifOpen(false);
    setMoreOpen(false);
    setAddMenuOpen(false);
  }, [location.pathname, location.search]);

  // Close ONLY request views and notification views when clicking outside of them
  useEffect(() => {
    if (!reqOpen && !notifOpen) return;
    const handleOutside = (e: MouseEvent | TouchEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      if (reqOpen && reqBoxRef.current && !reqBoxRef.current.contains(target)) {
        setReqOpen(false);
      }
      if (notifOpen && notifBoxRef.current && !notifBoxRef.current.contains(target)) {
        setNotifOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('touchstart', handleOutside);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('touchstart', handleOutside);
    };
  }, [reqOpen, notifOpen]);
  const [addMenuOpen, setAddMenuOpen] = useState(false);
  const [quickModal, setQuickModal] = useState<'contact' | 'qr' | 'quotation' | null>(null);
  const [quickMsg, setQuickMsg] = useState('');
  const [quickErr, setQuickErr] = useState('');

  // Quick Add Contact form
  const [qcForm, setQcForm] = useState({
    full_name: '',
    phone: '',
    business_name: '',
    services_required: '',
    where_we_met: '',
    followup_date: '',
    followup_time: '',
    meeting_notes: '',
  });

  const [qcCountryCode, setQcCountryCode] = useState('+91');
  // Quick Quotation form
  const [qqFrom, setQqFrom] = useState(() => loadSavedFromDetails(user?.id));
  const [qqForm, setQqForm] = useState({
    quotation_date: '',
    valid_until: '',
    customer_name: '',
    business_name: '',
    customer_phone: '',
    email: '',
    billing_address: '',
    customer_gstin: '',
  });
  const [qqItems, setQqItems] = useState<Array<{ item_name: string; description: string; quantity: string; unit_price: string; tax_rate: string }>>([
    { item_name: '', description: '', quantity: '1', unit_price: '', tax_rate: '18' },
  ]);
  const [qqLoading, setQqLoading] = useState(false);
  const qqEndRef = useRef<HTMLDivElement | null>(null);

  // Quick QR Scanner state
  const qrScannerRef = useRef<Html5Qrcode | null>(null);
  const [qrResolved, setQrResolved] = useState<any>(null);
  const [qrConnectedMsg, setQrConnectedMsg] = useState('');
  const [quickQrWhereMet, setQuickQrWhereMet] = useState('');
  const [qcOcrLoading, setQcOcrLoading] = useState(false);
  const [qcOcrPreview, setQcOcrPreview] = useState<string | null>(null);
  const [qcOcrCamOpen, setQcOcrCamOpen] = useState(false);
  const lastNotifIdRef = useRef<string | null>(null);
  const lastUnreadMsgCountRef = useRef<number | null>(null);
  const lastReqCountRef = useRef<number | null>(null);
  const [notifBannerDismissed, setNotifBannerDismissed] = useState(false);
  const [notifPerm, setNotifPerm] = useState<string>(() =>
    typeof window !== 'undefined' && 'Notification' in window ? Notification.permission : 'granted'
  );

  const handleQuickContactOcr = async (file: File) => {
    setQuickErr('');
    setQcOcrPreview(URL.createObjectURL(file));
    setQcOcrLoading(true);
    try {
      const extracted = await runHighAccuracyOcr(file);
      setQcForm((prev) => ({
        ...prev,
        full_name: prev.full_name || extracted.full_name || '',
        business_name: prev.business_name || extracted.business_name || '',
        phone: prev.phone || extracted.phone || '',
      }));
    } catch {
      setQuickErr('Could not read visiting card image. Please enter details manually.');
    } finally {
      setQcOcrLoading(false);
    }
  };

  useEffect(() => {
    if (user && 'serviceWorker' in navigator) {
      navigator.serviceWorker.register('/sw.js').catch(() => {});
    }
  }, [user]);

  const { data: notifData } = useQuery({
    queryKey: ['notifications'],
    queryFn: () => api<{ notifications: any[] }>('/settings/notifications'),
    enabled: Boolean(user),
    refetchInterval: isConnected ? 15_000 : 4_000,
  });

  const { data: netData } = useQuery({
    queryKey: ['network'],
    queryFn: () => api<{ receivedRequests: any[]; unreadMessagesCount?: number }>('/network'),
    enabled: Boolean(user),
    refetchInterval: isConnected ? 15_000 : 4_000,
  });

  const respondReqMut = useMutation({
    mutationFn: ({ id, decision }: { id: string; decision: 'accept' | 'reject' }) =>
      api(`/network/requests/${id}/respond`, { method: 'POST', body: JSON.stringify({ decision }) }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['network'] });
      queryClient.invalidateQueries({ queryKey: ['notifications'] });
    },
  });

  const notifications = notifData?.notifications || [];
  const unreadCount = notifications.filter((n) => !n.is_read).length;
  const receivedRequests = netData?.receivedRequests || [];
  const unreadMessagesCount = Number(netData?.unreadMessagesCount ?? 0);

  // Trigger OS-level push popup when a new unread notification or message arrives
  useEffect(() => {
    const latest = notifications[0];
    if (!latest) return;
    if (lastNotifIdRef.current === null) {
      lastNotifIdRef.current = latest.id;
      return;
    }
    if (latest.id !== lastNotifIdRef.current) {
      lastNotifIdRef.current = latest.id;
      if (!latest.is_read) {
        void showOsNotification(latest.title || 'Lead Note', latest.message || '', latest.link || '/dashboard', {
          requireInteraction: true,
          renotify: true,
          vibrate: [200, 100, 200],
          tag: `notif-${latest.id}`,
          type: latest.type,
        });
      }
    }
  }, [notifications]);

  useEffect(() => {
    if (lastUnreadMsgCountRef.current === null) {
      lastUnreadMsgCountRef.current = unreadMessagesCount;
      return;
    }
    if (unreadMessagesCount > lastUnreadMsgCountRef.current) {
      void showOsNotification(
        'New Message on Lead Note',
        `You have ${unreadMessagesCount} unread message${unreadMessagesCount > 1 ? 's' : ''}.`,
        '/network?tab=messages',
        {
          requireInteraction: true,
          renotify: true,
          vibrate: [200, 100, 200],
          tag: 'linkwell-new-message',
        }
      );
    }
    lastUnreadMsgCountRef.current = unreadMessagesCount;
  }, [unreadMessagesCount]);

  useEffect(() => {
    const count = receivedRequests.length;
    if (lastReqCountRef.current === null) {
      lastReqCountRef.current = count;
      return;
    }
    if (count > lastReqCountRef.current) {
      const latestReq = receivedRequests[0];
      void showOsNotification(
        'New Connection Request',
        latestReq?.sender_name ? `${latestReq.sender_name} wants to connect with you` : `You have ${count} pending connection request(s)`,
        '/network?tab=search',
        {
          requireInteraction: true,
          renotify: true,
          vibrate: [200, 100, 200],
          tag: `linkwell-req-${latestReq?.id || count}`,
        }
      );
    }
    lastReqCountRef.current = count;
  }, [receivedRequests]);

  // Auto-start rear camera when Quick QR modal is opened
  useEffect(() => {
    if (quickModal !== 'qr') return;
    let cancelled = false;
    setQrResolved(null);
    setQrConnectedMsg('');
    setQuickErr('');

    const startQr = async () => {
      try {
        const html5Qr = new Html5Qrcode('quick-qr-reader');
        qrScannerRef.current = html5Qr;
        await html5Qr.start(
          { facingMode: 'environment' },
          { fps: 10, qrbox: { width: 220, height: 220 } },
          async (decodedText) => {
            await html5Qr.stop().catch(() => {});
            try {
              const res = await api<any>('/qr/scan-resolve', {
                method: 'POST',
                body: JSON.stringify({ qrValue: decodedText }),
              });
              if (!cancelled) setQrResolved(res);
            } catch (err: any) {
              if (!cancelled) setQuickErr(err.message || 'Invalid Lead Note QR code');
            }
          },
          () => {}
        );
      } catch {
        if (!cancelled) setQuickErr('Camera unavailable. Upload a QR image from your gallery instead.');
      }
    };

    const t = window.setTimeout(() => void startQr(), 150);
    return () => {
      cancelled = true;
      window.clearTimeout(t);
      if (qrScannerRef.current?.isScanning) {
        void qrScannerRef.current.stop().catch(() => {});
      }
    };
  }, [quickModal]);

  const handleQuickContactSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setQuickErr('');
    try {
      const phoneVal = qcForm.phone.trim()
        ? (qcForm.phone.trim().startsWith('+') ? qcForm.phone.trim() : `${qcCountryCode} ${qcForm.phone.trim()}`)
        : '';
      await api('/contacts', { method: 'POST', body: JSON.stringify({ ...qcForm, phone: phoneVal }) });
      queryClient.invalidateQueries({ queryKey: ['contacts'] });
      queryClient.invalidateQueries({ queryKey: ['leads'] });
      queryClient.invalidateQueries({ queryKey: ['followups'] });
      queryClient.invalidateQueries({ queryKey: ['meetings'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      setQcForm({ full_name: '', phone: '', business_name: '', services_required: '', where_we_met: '', followup_date: '', followup_time: '', meeting_notes: '' });
      setQcOcrPreview(null);
      setQuickModal(null);
      setQuickMsg('Contact added & synced to Leads!');
      window.setTimeout(() => setQuickMsg(''), 3500);
    } catch (err: any) {
      setQuickErr(err.message || 'Could not save contact');
    }
  };

  const handleQuickQuotationSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (qqLoading) return;
    setQuickErr('');
    setQqLoading(true);
    try {
      const fromDetails = formatFromDetails(qqFrom);
      saveFromDetails(qqFrom, user?.id);
      await api('/quotations', {
        method: 'POST',
        body: JSON.stringify({
          quotation_date: qqForm.quotation_date || undefined,
          valid_until: qqForm.valid_until || undefined,
          from_details: fromDetails || undefined,
          customer_name: qqForm.customer_name,
          business_name: qqForm.business_name,
          phone: qqForm.customer_phone,
          email: qqForm.email,
          billing_address: qqForm.billing_address,
          customer_gstin: qqForm.customer_gstin,
          items: qqItems.map((it) => ({
            item_name: it.item_name.trim() || 'Service',
            description: it.description.trim() || '',
            quantity: Number(it.quantity || 1),
            unit_price: Number(it.unit_price || 0),
            tax_rate: Number(it.tax_rate || 0),
          })),
        }),
      });
      queryClient.invalidateQueries({ queryKey: ['quotations'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      setQqForm({
        quotation_date: '',
        valid_until: '',
        customer_name: '',
        business_name: '',
        customer_phone: '',
        email: '',
        billing_address: '',
        customer_gstin: '',
      });
      setQqItems([{ item_name: '', description: '', quantity: '1', unit_price: '', tax_rate: '18' }]);
      setQuickModal(null);
      setQuickMsg('Quotation created!');
      void showOsNotification('Quotation Created', 'New quotation created successfully.', '/quotations', {
        tag: `quote-${Date.now()}`,
      });
      window.setTimeout(() => setQuickMsg(''), 3500);
    } catch (err: any) {
      setQuickErr(err.message || 'Could not create quotation');
    } finally {
      setQqLoading(false);
    }
  };

  const handleQuickQrGallery = async (file: File) => {
    setQuickErr('');
    setQrResolved(null);
    try {
      const html5Qr = new Html5Qrcode('quick-qr-file');
      const decoded = await html5Qr.scanFile(file, true);
      const res = await api<any>('/qr/scan-resolve', {
        method: 'POST',
        body: JSON.stringify({ qrValue: decoded }),
      });
      setQrResolved(res);
    } catch {
      setQuickErr('No valid Lead Note QR code found in the selected image.');
    }
  };

  const handleLogout = async () => {
    await unregisterDevicePushOnLogout().catch(() => {});
    queryClient.clear();
    logout();
    navigate('/login');
  };

  return (
    <div className="min-h-dvh flex bg-slate-50 text-slate-900 overflow-x-clip">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-60 lg:fixed lg:inset-y-0 bg-white border-r border-slate-200 z-30">
        <div className="h-14 px-5 flex items-center gap-2.5 border-b border-slate-100">
          <BrandLogo config={siteConfig} size="md" />
          <div>
            <span className="font-bold text-slate-900 text-base tracking-tight">{siteConfig.app_name}</span>
            <p className="text-[10px] text-red-600 font-bold leading-none tracking-wide">{siteConfig.app_subtitle}</p>
          </div>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-3 space-y-0.5">
          {user?.role === 'admin' && (
            <NavLink
              to="/admin"
              className="flex items-center gap-3 px-3 py-2.5 mb-2 rounded-xl text-[13.5px] font-bold bg-red-600 text-white hover:bg-red-700 transition shadow-sm"
            >
              <Shield className="h-4 w-4 shrink-0" />
              <span>Admin Portal</span>
            </NavLink>
          )}
          {SIDEBAR_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = isNavItemActive(item.to, location.pathname, location.search);
            return (
              <NavLink
                key={item.to}
                to={item.to}
                className={() =>
                  `flex items-center gap-3 px-3 py-2 rounded-xl text-[13.5px] font-medium transition ${
                    active
                      ? 'bg-blue-50 text-blue-700 font-semibold'
                      : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                  }`
                }
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span className="flex-1">{item.label}</span>
                {item.to === '/network?tab=messages' && unreadMessagesCount > 0 && (
                  <span className="h-5 min-w-5 px-1.5 rounded-full bg-red-600 text-white text-[10px] font-bold flex items-center justify-center">
                    {unreadMessagesCount}
                  </span>
                )}
                {item.to === '/network?tab=search' && receivedRequests.length > 0 && (
                  <span className="h-5 min-w-5 px-1.5 rounded-full bg-red-600 text-white text-[10px] font-bold flex items-center justify-center">
                    {receivedRequests.length}
                  </span>
                )}
              </NavLink>
            );
          })}
          {user?.role === 'admin' && (
            <NavLink
              to="/admin"
              className={({ isActive }) =>
                `flex items-center gap-3 px-3 py-2 rounded-xl text-[13.5px] font-medium transition ${
                  isActive
                    ? 'bg-red-50 text-red-700 font-semibold'
                    : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                }`
              }
            >
              <Shield className="h-4 w-4 shrink-0" />
              <span>Admin</span>
            </NavLink>
          )}
        </nav>

        <div className="p-3 border-t border-slate-100 space-y-1.5">
          <button
            type="button"
            onClick={async () => {
              const res = await shareApplication();
              setQuickMsg(res === 'copied' ? 'App link copied to clipboard!' : 'App shared!');
              window.setTimeout(() => setQuickMsg(''), 3000);
            }}
            className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-sm font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 transition cursor-pointer"
          >
            <Share2 className="h-4 w-4" />
            <span>Share App</span>
          </button>
          <button
            onClick={handleLogout}
            className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-sm font-medium text-slate-600 hover:bg-red-50 hover:text-red-700 transition cursor-pointer"
          >
            <LogOut className="h-4 w-4" />
            <span>Sign Out</span>
          </button>
        </div>
      </aside>

      {/* Main Content Wrapper */}
      <div className="flex-1 lg:pl-60 flex flex-col min-w-0 pb-[calc(4.75rem+env(safe-area-inset-bottom))] lg:pb-6">
        {/* Top Bar */}
        <header className="sticky top-0 z-20 safe-top min-h-14 bg-white/95 backdrop-blur border-b border-slate-200 px-3 sm:px-4 lg:px-7 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 lg:hidden">
            <Link to="/dashboard" className="flex items-center gap-2">
              <BrandLogo config={siteConfig} size="sm" />
              <span className="font-bold text-base text-slate-900 tracking-tight">{siteConfig.app_name}</span>
            </Link>
          </div>

          <div className="hidden lg:block" />

          <div className="flex items-center gap-1.5 sm:gap-2.5">
            <button
              type="button"
              onClick={() => { setReqOpen(false); setNotifOpen(false); setAddMenuOpen((v) => !v); }}
              className="hidden lg:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-semibold transition cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" /> Add
            </button>

            <Link
              to="/qr-scanner"
              className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl bg-slate-100 hover:bg-blue-50 text-slate-700 hover:text-blue-700 transition"
              title="Scan QR"
            >
              <ScanLine className="h-5 w-5" />
            </Link>

            {/* Header Connection Requests Option (with People's ID) */}
            <div className="relative" ref={reqBoxRef}>
              <button
                type="button"
                onClick={() => { setReqOpen(!reqOpen); setNotifOpen(false); }}
                className="relative min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl bg-slate-100 hover:bg-blue-50 text-slate-700 hover:text-blue-700 transition cursor-pointer"
                title="Connection Requests"
              >
                <UserPlus className="h-5 w-5" />
                {receivedRequests.length > 0 && (
                  <span className="absolute -top-1 -right-1 h-5 min-w-5 px-1 rounded-full bg-red-600 text-white text-[10px] font-bold flex items-center justify-center">
                    {receivedRequests.length}
                  </span>
                )}
              </button>

              {reqOpen && (
                <div className="fixed inset-x-3 top-[calc(3.75rem+env(safe-area-inset-top))] sm:inset-x-auto sm:top-auto sm:absolute sm:right-0 sm:mt-2 sm:w-80 max-w-md mx-auto bg-white rounded-2xl shadow-xl border border-slate-200 p-3 z-40">
                  <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                    <span className="font-semibold text-sm">Connection Requests</span>
                    <button
                      type="button"
                      onClick={() => { setReqOpen(false); navigate('/network?tab=search'); }}
                      className="text-xs text-blue-700 font-semibold hover:underline cursor-pointer"
                    >
                      Find People
                    </button>
                  </div>
                  <div className="max-h-72 overflow-y-auto divide-y divide-slate-100">
                    {receivedRequests.length === 0 ? (
                      <p className="py-6 text-center text-xs text-slate-500">No pending connection requests</p>
                    ) : (
                      receivedRequests.map((r) => (
                        <div key={r.id} className="py-2.5 flex items-center justify-between gap-2.5">
                          <div className="min-w-0 flex-1">
                            <p className="text-xs font-bold text-slate-900 truncate">{r.sender_name}</p>
                            <p className="text-[11px] text-blue-700 font-semibold truncate">
                              {r.sender_username ? `@${r.sender_username}` : ''} {r.sender_user_code ? `- ${r.sender_user_code}` : ''}
                            </p>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => respondReqMut.mutate({ id: r.id, decision: 'accept' })}
                              className="p-1.5 rounded-lg bg-blue-700 text-white hover:bg-blue-800 cursor-pointer"
                              title="Accept"
                            >
                              <Check className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => respondReqMut.mutate({ id: r.id, decision: 'reject' })}
                              className="p-1.5 rounded-lg bg-red-50 text-red-600 hover:bg-red-100 cursor-pointer"
                              title="Reject"
                            >
                              <X className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Notifications Bell */}
            <div className="relative" ref={notifBoxRef}>
              <button
                type="button"
                onClick={() => { setNotifOpen(!notifOpen); setReqOpen(false); }}
                className="relative min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl bg-slate-100 hover:bg-blue-50 text-slate-700 hover:text-blue-700 transition cursor-pointer"
                title="Notifications"
              >
                <Bell className="h-5 w-5" />
                {unreadCount > 0 && (
                  <span className="absolute -top-1 -right-1 h-5 min-w-5 px-1 rounded-full bg-blue-700 text-white text-[10px] font-bold flex items-center justify-center">
                    {unreadCount}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div className="fixed inset-x-3 top-[calc(3.75rem+env(safe-area-inset-top))] sm:inset-x-auto sm:top-auto sm:absolute sm:right-0 sm:mt-2 sm:w-80 max-w-md mx-auto bg-white rounded-2xl shadow-xl border border-slate-200 p-3 z-40">
                  <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                    <span className="font-semibold text-sm">Notifications</span>
                    <button
                      type="button"
                      onClick={async () => {
                        queryClient.setQueryData(['notifications'], (old: any) =>
                          old?.notifications
                            ? { ...old, notifications: old.notifications.map((n: any) => ({ ...n, is_read: 1 })) }
                            : old
                        );
                        setNotifOpen(false);
                        try {
                          await api('/settings/notifications/read-all', { method: 'POST' });
                        } catch {
                          // ignore network error; invalidate below will resync
                        }
                        queryClient.invalidateQueries({ queryKey: ['notifications'] });
                      }}
                      className="text-xs text-blue-700 font-semibold hover:underline cursor-pointer"
                    >
                      Mark all read
                    </button>
                  </div>
                  <div className="max-h-72 overflow-y-auto divide-y divide-slate-100">
                    {notifications.length === 0 ? (
                      <p className="py-6 text-center text-xs text-slate-500">No notifications yet</p>
                    ) : (
                      notifications.slice(0, 8).map((n) => (
                        <div
                          key={n.id}
                          onClick={async () => {
                            queryClient.setQueryData(['notifications'], (old: any) =>
                              old?.notifications
                                ? {
                                    ...old,
                                    notifications: old.notifications.map((item: any) =>
                                      item.id === n.id ? { ...item, is_read: 1 } : item
                                    ),
                                  }
                                : old
                            );
                            setNotifOpen(false);
                            try {
                              await api(`/settings/notifications/${n.id}/read`, { method: 'POST' });
                            } catch {
                              // ignore network error; invalidate below will resync
                            }
                            queryClient.invalidateQueries({ queryKey: ['notifications'] });
                            if (n.link) navigate(n.link);
                          }}
                          className={`py-2.5 px-2 rounded-lg cursor-pointer hover:bg-slate-50 ${
                            !n.is_read ? 'bg-blue-50/50' : ''
                          }`}
                        >
                          <p className="text-xs font-semibold text-slate-900">{n.title}</p>
                          <p className="text-xs text-slate-600 line-clamp-2">{n.message}</p>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            {location.pathname !== '/dashboard' && (
              <Link
                to="/profile"
                className="hidden sm:flex items-center gap-2 pl-1.5 pr-2.5 py-1 rounded-full bg-slate-100 hover:bg-slate-200 transition"
              >
                <div className="h-7 w-7 rounded-full bg-blue-700 text-white text-xs font-bold flex items-center justify-center overflow-hidden">
                  {user?.avatar_url ? (
                    <img src={user.avatar_url} alt={user.full_name} className="h-full w-full object-cover" />
                  ) : (
                    user?.full_name?.charAt(0)?.toUpperCase() || 'U'
                  )}
                </div>
                <span className="hidden md:inline text-xs font-semibold text-slate-800 max-w-[120px] truncate">
                  {user?.username ? `@${user.username}` : user?.full_name}
                </span>
              </Link>
            )}

            {/* More Menu Swapped to Header */}
            <button
              type="button"
              onClick={() => setMoreOpen(true)}
              className="lg:hidden min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl bg-slate-100 hover:bg-blue-50 text-slate-700 hover:text-blue-700 transition cursor-pointer"
              title="More Modules"
            >
              <Menu className="h-5 w-5" />
            </button>
          </div>
        </header>

        {/* Page Body */}
        <main className="flex-1 p-3 sm:p-4 lg:p-8 max-w-7xl w-full min-w-0 mx-auto overflow-x-clip">
          {notifPerm === 'default' && !notifBannerDismissed && (
            <div className="mb-4 p-3 rounded-xl bg-blue-50 border border-blue-200 flex items-center justify-between gap-3 animate-fade-up">
              <div className="flex items-center gap-2 text-xs text-blue-900 font-medium">
                <Bell className="h-4 w-4 text-blue-700 shrink-0" />
                <span>Enable popup notifications for background calls & messages.</span>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={async () => {
                    const res = await enableDevicePushNotifications();
                    if (typeof window !== 'undefined' && 'Notification' in window) {
                      setNotifPerm(Notification.permission);
                    }
                    if (res.ok) setNotifBannerDismissed(true);
                  }}
                  className="px-3 py-1.5 rounded-lg bg-blue-700 text-white text-xs font-bold cursor-pointer"
                >
                  Enable
                </button>
                <button
                  type="button"
                  onClick={() => setNotifBannerDismissed(true)}
                  className="p-1 text-slate-400 hover:text-slate-600 cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
          )}
          {quickMsg && (
            <div className="mb-4 p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold flex items-center gap-2 animate-fade-up">
              <CheckCircle2 className="h-4 w-4 shrink-0" /> {quickMsg}
            </div>
          )}
          {children}
        </main>
      </div>

      {/* Mobile 5-Item Bottom Navigation: Home, Connection, Add, Message, Profile */}
      <nav className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-white/95 backdrop-blur border-t border-slate-200 min-h-16 safe-bottom px-1 grid grid-cols-5 items-center">
        <NavLink
          to="/dashboard"
          className={({ isActive }) =>
            `flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium py-1 rounded-xl ${
              isActive ? 'text-blue-700 font-semibold' : 'text-slate-500'
            }`
          }
        >
          <LayoutDashboard className="h-5 w-5 shrink-0" />
          <span>Home</span>
        </NavLink>

        <NavLink
          to="/network?tab=search"
          className={() => {
            const tabParam = new URLSearchParams(location.search).get('tab') || 'search';
            const active = location.pathname === '/network' && tabParam === 'search';
            return `relative flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium py-1 rounded-xl ${
              active ? 'text-blue-700 font-semibold' : 'text-slate-500'
            }`;
          }}
        >
          <div className="relative">
            <Search className="h-5 w-5 shrink-0" />
            {receivedRequests.length > 0 && (
              <span className="absolute -top-1.5 -right-2 h-4 min-w-4 px-1 rounded-full bg-red-600 text-white text-[9px] font-bold flex items-center justify-center">
                {receivedRequests.length}
              </span>
            )}
          </div>
          <span>Search</span>
        </NavLink>

        <button
          type="button"
          onClick={() => setAddMenuOpen((v) => !v)}
          className="flex flex-col items-center justify-center -mt-4 cursor-pointer"
        >
          <div className={`h-12 w-12 rounded-2xl bg-red-600 text-white shadow-lg flex items-center justify-center transition-transform duration-200 ${addMenuOpen ? 'rotate-45' : ''}`}>
            <Plus className="h-6 w-6" />
          </div>
          <span className="text-[10px] font-semibold text-red-600 mt-0.5">Add</span>
        </button>

        <NavLink
          to="/network?tab=messages"
          className={() => {
            const tabParam = new URLSearchParams(location.search).get('tab');
            const active = location.pathname === '/network' && tabParam === 'messages';
            return `relative flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium py-1 rounded-xl ${
              active ? 'text-blue-700 font-semibold' : 'text-slate-500'
            }`;
          }}
        >
          <div className="relative">
            <MessageSquare className="h-5 w-5 shrink-0" />
            {unreadMessagesCount > 0 && (
              <span className="absolute -top-1.5 -right-2 h-4 min-w-4 px-1 rounded-full bg-red-600 text-white text-[9px] font-bold flex items-center justify-center">
                {unreadMessagesCount}
              </span>
            )}
          </div>
          <span>Message</span>
        </NavLink>

        <NavLink
          to="/profile"
          className={({ isActive }) =>
            `flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium py-1 rounded-xl ${
              isActive ? 'text-blue-700 font-semibold' : 'text-slate-500'
            }`
          }
        >
          {user?.avatar_url ? (
            <img
              src={user.avatar_url}
              alt={user.full_name}
              className="h-6 w-6 rounded-full object-cover border border-slate-300 shrink-0"
            />
          ) : (
            <User className="h-5 w-5 shrink-0" />
          )}
          <span>Profile</span>
        </NavLink>
      </nav>

      {/* 3-Option Rounded Arc Add Menu (Left, Middle, Right above + button) */}
      {addMenuOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/35 backdrop-blur-[1px] flex items-end lg:items-center justify-center pb-[calc(5.5rem+env(safe-area-inset-bottom))] lg:pb-0"
          onClick={() => setAddMenuOpen(false)}
        >
          <div
            className="flex items-end justify-center gap-6 sm:gap-8 px-4 animate-fade-up"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Left Option: Add Contact */}
            <button
              type="button"
              onClick={() => {
                setAddMenuOpen(false);
                setQuickErr('');
                setQuickModal('contact');
              }}
              className="flex flex-col items-center gap-1.5 group cursor-pointer translate-y-2 transition-transform duration-200 hover:scale-105"
            >
              <div className="h-14 w-14 rounded-full bg-blue-700 text-white shadow-xl border-4 border-white flex items-center justify-center">
                <UserPlus className="h-6 w-6" />
              </div>
              <span className="px-2.5 py-0.5 rounded-full bg-white text-slate-900 text-[11px] font-bold shadow">
                Add Contact
              </span>
            </button>

            {/* Middle Option (elevated arc): Scan QR */}
            <button
              type="button"
              onClick={() => {
                setAddMenuOpen(false);
                setQuickErr('');
                setQuickModal('qr');
              }}
              className="flex flex-col items-center gap-1.5 group cursor-pointer -translate-y-4 transition-transform duration-200 hover:scale-105"
            >
              <div className="h-16 w-16 rounded-full bg-red-600 text-white shadow-xl border-4 border-white flex items-center justify-center">
                <ScanLine className="h-7 w-7" />
              </div>
              <span className="px-2.5 py-0.5 rounded-full bg-white text-slate-900 text-[11px] font-bold shadow">
                Scan QR
              </span>
            </button>

            {/* Right Option: Quotation */}
            <button
              type="button"
              onClick={() => {
                setAddMenuOpen(false);
                setQuickErr('');
                setQuickModal('quotation');
              }}
              className="flex flex-col items-center gap-1.5 group cursor-pointer translate-y-2 transition-transform duration-200 hover:scale-105"
            >
              <div className="h-14 w-14 rounded-full bg-white text-blue-700 shadow-xl border-4 border-blue-700 flex items-center justify-center">
                <FileText className="h-6 w-6" />
              </div>
              <span className="px-2.5 py-0.5 rounded-full bg-white text-slate-900 text-[11px] font-bold shadow">
                Quotation
              </span>
            </button>
          </div>
        </div>
      )}

      {/* ON-PAGE QUICK ADD CONTACT MODAL */}
      {quickModal === 'contact' && (
        <div className="fixed inset-0 z-[90] bg-slate-900/50 flex items-start sm:items-center justify-center ios-modal-overlay">
          <div className="card w-full max-w-md my-auto p-4 sm:p-5 ios-modal-card space-y-3.5 animate-fade-up">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <h3 className="font-bold text-base text-slate-900">Add Contact</h3>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setQcOcrCamOpen(true)}
                  className="px-3 py-1.5 rounded-xl bg-blue-50 hover:bg-blue-100 text-blue-700 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Camera className="h-3.5 w-3.5" />
                  {qcOcrLoading ? 'Scanning...' : 'OCR Card'}
                </button>
                <button type="button" onClick={() => setQuickModal(null)} className="p-1.5 rounded-xl bg-slate-100 cursor-pointer">
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
            {qcOcrPreview && (
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-2 flex items-center gap-3">
                <img src={qcOcrPreview} alt="Card preview" className="h-14 w-24 object-cover rounded-lg border border-slate-200 shrink-0" />
                <p className="text-[11px] text-slate-600">
                  {qcOcrLoading ? 'Extracting card details with OCR...' : 'Card preview ready — verify fields below before saving.'}
                </p>
              </div>
            )}
            {quickErr && <p className="text-xs text-red-600 bg-red-50 p-2.5 rounded-xl">{quickErr}</p>}
            <form onSubmit={handleQuickContactSubmit} className="space-y-3">
              <input placeholder="Full Name" value={qcForm.full_name} onChange={(e) => setQcForm({ ...qcForm, full_name: e.target.value })} className="input-field" />
              <div className="flex gap-1.5">
                <select
                  value={qcCountryCode}
                  onChange={(e) => setQcCountryCode(e.target.value)}
                  className="input-field w-24 shrink-0 text-xs font-semibold"
                  aria-label="Country Code"
                >
                  {COUNTRY_CODES.map((c) => (
                    <option key={c.code} value={c.code}>{c.label}</option>
                  ))}
                </select>
                <input placeholder="Phone Number" value={qcForm.phone} onChange={(e) => setQcForm({ ...qcForm, phone: e.target.value })} className="input-field flex-1" />
              </div>
              <input placeholder="Business Name" value={qcForm.business_name} onChange={(e) => setQcForm({ ...qcForm, business_name: e.target.value })} className="input-field" />
              <input placeholder="Requirement" value={qcForm.services_required} onChange={(e) => setQcForm({ ...qcForm, services_required: e.target.value })} className="input-field" />
              <input placeholder="Where We Met" value={qcForm.where_we_met} onChange={(e) => setQcForm({ ...qcForm, where_we_met: e.target.value })} className="input-field" />
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">Follow-up Date</label>
                  <input type="date" min={getTodayDateStr()} value={qcForm.followup_date} onChange={(e) => setQcForm({ ...qcForm, followup_date: e.target.value })} className="input-field" />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">Follow-up Time</label>
                  <input type="time" min={qcForm.followup_date === getTodayDateStr() ? getCurrentTimeStr() : undefined} value={qcForm.followup_time} onChange={(e) => setQcForm({ ...qcForm, followup_time: e.target.value })} className="input-field" />
                </div>
              </div>
              <textarea rows={2} placeholder="Notes" value={qcForm.meeting_notes} onChange={(e) => setQcForm({ ...qcForm, meeting_notes: e.target.value })} className="input-field" />
              <button type="submit" className="btn-primary w-full py-2.5 text-xs cursor-pointer">Save Contact</button>
            </form>
          </div>
        </div>
      )}

      {/* ON-PAGE QUICK QR SCANNER MODAL */}
      {quickModal === 'qr' && (
        <div className="fixed inset-0 z-[90] bg-slate-900/50 flex items-start sm:items-center justify-center ios-modal-overlay">
          <div className="card w-full max-w-md my-auto p-4 sm:p-5 ios-modal-card space-y-3.5 animate-fade-up">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <h3 className="font-bold text-base text-slate-900">Scan QR</h3>
              <button type="button" onClick={() => setQuickModal(null)} className="p-1.5 rounded-xl bg-slate-100 cursor-pointer">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div
              id="quick-qr-reader"
              className={`w-full rounded-2xl overflow-hidden bg-slate-100 min-h-[240px] ${qrResolved?.profile ? 'hidden' : ''}`}
            />
            <div id="quick-qr-file" className="hidden" />
            {!qrResolved?.profile && (
              <label className="w-full py-2.5 px-4 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 flex items-center justify-center gap-1.5 cursor-pointer">
                <Upload className="h-4 w-4 text-blue-700" /> Upload QR Image
                <input type="file" accept="image/*" className="hidden" onChange={(e) => e.target.files?.[0] && void handleQuickQrGallery(e.target.files[0])} />
              </label>
            )}
            {quickErr && <p className="text-xs text-red-600 bg-red-50 p-2.5 rounded-xl">{quickErr}</p>}
            {qrResolved?.profile && (
              <div className="p-4 rounded-2xl border-2 border-blue-600 bg-white space-y-3 animate-fade-up shadow-md">
                <div className="flex items-center gap-3">
                  <div className="h-14 w-14 rounded-full bg-blue-700 text-white text-lg font-bold flex items-center justify-center overflow-hidden border-2 border-blue-600 shrink-0">
                    {qrResolved.profile.avatar_url ? (
                      <img src={qrResolved.profile.avatar_url} alt={qrResolved.profile.name} className="h-full w-full object-cover" />
                    ) : (
                      qrResolved.profile.name?.charAt(0)?.toUpperCase()
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="font-bold text-sm text-slate-900 truncate">{qrResolved.profile.name}</p>
                    {(qrResolved.profile.username || qrResolved.profile.user_code) && (
                      <p className="text-[11px] font-bold text-blue-700 truncate">
                        {qrResolved.profile.username ? `@${qrResolved.profile.username}` : ''}
                        {qrResolved.profile.username && qrResolved.profile.user_code ? ' | ' : ''}
                        {qrResolved.profile.user_code || ''}
                      </p>
                    )}
                    <p className="text-xs text-slate-600 truncate">
                      {[qrResolved.profile.designation, qrResolved.profile.business_name].filter(Boolean).join(' | ')}
                    </p>
                  </div>
                </div>
                <input
                  value={quickQrWhereMet}
                  onChange={(e) => setQuickQrWhereMet(e.target.value)}
                  placeholder="Where are you meeting? (Optional)"
                  className="input-field text-xs"
                />
                {qrConnectedMsg ? (
                  <p className="text-xs font-semibold text-emerald-700">{qrConnectedMsg}</p>
                ) : qrResolved.isSelf ? (
                  <p className="text-xs text-slate-500">This is your own QR code.</p>
                ) : qrResolved.isConnected ? (
                  <p className="text-xs font-semibold text-emerald-700">Already connected in My Network.</p>
                ) : qrResolved.hasPendingRequest ? (
                  <p className="text-xs font-semibold text-amber-700">Requested</p>
                ) : (
                  <button
                    type="button"
                    onClick={async () => {
                      await api('/network/requests', {
                        method: 'POST',
                        body: JSON.stringify({
                          recipientId: qrResolved.profile.user_id,
                          eventName: quickQrWhereMet.trim() || undefined,
                        }),
                      });
                      setQrConnectedMsg('Requested — Connection request sent!');
                    }}
                    className="btn-primary w-full py-2 text-xs cursor-pointer"
                  >
                    Connect
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ON-PAGE QUICK QUOTATION MODAL */}
      {quickModal === 'quotation' && (
        <div className="fixed inset-0 z-[90] bg-slate-900/50 flex items-start sm:items-center justify-center ios-modal-overlay">
          <div className="card w-full max-w-lg my-auto p-4 sm:p-5 ios-modal-card flex flex-col max-h-[88dvh] animate-fade-up">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100 shrink-0">
              <h3 className="font-bold text-base text-slate-900">Quick Quotation</h3>
              <button type="button" onClick={() => setQuickModal(null)} className="p-1.5 rounded-xl bg-slate-100 cursor-pointer" title="Close" aria-label="Close">
                <X className="h-4 w-4" />
              </button>
            </div>
            {quickErr && <p className="text-xs text-red-600 bg-red-50 p-2.5 rounded-xl mt-2 shrink-0">{quickErr}</p>}
            <form onSubmit={handleQuickQuotationSubmit} className="space-y-3 overflow-y-auto overscroll-contain pr-1 pt-3 flex-1 min-h-0">
              {/* ISSUE & VALID DATES */}
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[10px] font-semibold text-slate-600 mb-0.5">Issue Date (optional)</label>
                  <input
                    type="date"
                    value={qqForm.quotation_date}
                    onChange={(e) => setQqForm({ ...qqForm, quotation_date: e.target.value })}
                    className="input-field bg-white text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-semibold text-slate-600 mb-0.5">Valid Until (optional)</label>
                  <input
                    type="date"
                    value={qqForm.valid_until}
                    onChange={(e) => setQqForm({ ...qqForm, valid_until: e.target.value })}
                    className="input-field bg-white text-xs"
                  />
                </div>
              </div>

              {/* FROM DETAILS (saved as default when saved) */}
              <div className="p-3 rounded-xl border border-slate-200 bg-slate-50/60 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-[11px] font-bold text-blue-700 uppercase tracking-wide">From Details (Optional)</p>
                  <button
                    type="button"
                    onClick={() => {
                      saveFromDetails(qqFrom, user?.id);
                      setQuickMsg('Default From details saved!');
                      window.setTimeout(() => setQuickMsg(''), 2500);
                    }}
                    title="Save From Details as Default"
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-blue-50 text-blue-700 hover:bg-blue-100 text-[11px] font-semibold cursor-pointer"
                  >
                    <Save className="h-3 w-3" /> Save
                  </button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <input placeholder="Your Name" value={qqFrom.from_name} onChange={(e) => setQqFrom({ ...qqFrom, from_name: e.target.value })} className="input-field bg-white text-xs" />
                  <input placeholder="Company / Business Name" value={qqFrom.from_business} onChange={(e) => setQqFrom({ ...qqFrom, from_business: e.target.value })} className="input-field bg-white text-xs" />
                  <input placeholder="Phone" value={qqFrom.from_phone} onChange={(e) => setQqFrom({ ...qqFrom, from_phone: e.target.value })} className="input-field bg-white text-xs" />
                  <input type="email" placeholder="Email" value={qqFrom.from_email} onChange={(e) => setQqFrom({ ...qqFrom, from_email: e.target.value })} className="input-field bg-white text-xs" />
                  <input placeholder="Address" value={qqFrom.from_address} onChange={(e) => setQqFrom({ ...qqFrom, from_address: e.target.value })} className="input-field bg-white text-xs sm:col-span-2" />
                  <input placeholder="GSTIN" value={qqFrom.from_gstin} onChange={(e) => setQqFrom({ ...qqFrom, from_gstin: e.target.value })} className="input-field bg-white text-xs sm:col-span-2" />
                </div>
              </div>

              {/* BILL TO DETAILS */}
              <div className="p-3 rounded-xl border border-slate-200 bg-slate-50/60 space-y-2">
                <p className="text-[11px] font-bold text-slate-700 uppercase tracking-wide">Bill To Details (Optional)</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <input placeholder="Customer Name" value={qqForm.customer_name} onChange={(e) => setQqForm({ ...qqForm, customer_name: e.target.value })} className="input-field bg-white text-xs" />
                  <input placeholder="Business Name" value={qqForm.business_name} onChange={(e) => setQqForm({ ...qqForm, business_name: e.target.value })} className="input-field bg-white text-xs" />
                  <input placeholder="Phone Number" value={qqForm.customer_phone} onChange={(e) => setQqForm({ ...qqForm, customer_phone: e.target.value })} className="input-field bg-white text-xs" />
                  <input type="email" placeholder="Email" value={qqForm.email} onChange={(e) => setQqForm({ ...qqForm, email: e.target.value })} className="input-field bg-white text-xs" />
                  <input placeholder="Billing Address" value={qqForm.billing_address} onChange={(e) => setQqForm({ ...qqForm, billing_address: e.target.value })} className="input-field bg-white text-xs sm:col-span-2" />
                  <input placeholder="Customer GSTIN" value={qqForm.customer_gstin} onChange={(e) => setQqForm({ ...qqForm, customer_gstin: e.target.value })} className="input-field bg-white text-xs sm:col-span-2" />
                </div>
              </div>

              {/* MULTIPLE ITEMS */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <p className="text-[11px] font-bold text-slate-700 uppercase tracking-wide">Items</p>
                  <button
                    type="button"
                    onClick={() => {
                      setQqItems((prev) => [...prev, { item_name: '', description: '', quantity: '1', unit_price: '', tax_rate: '18' }]);
                      window.setTimeout(() => qqEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }), 50);
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-blue-50 text-blue-700 hover:bg-blue-100 text-[11px] font-semibold cursor-pointer"
                  >
                    <Plus className="h-3.5 w-3.5" /> Add Item
                  </button>
                </div>
                {qqItems.map((item, idx) => (
                  <div key={idx} className="p-2.5 rounded-xl border border-slate-200 bg-white space-y-2">
                    <div className="flex items-center gap-2">
                      <input
                        placeholder={`Item ${idx + 1} (e.g. Service / Product)`}
                        value={item.item_name}
                        onChange={(e) =>
                          setQqItems((prev) => prev.map((it, i) => (i === idx ? { ...it, item_name: e.target.value } : it)))
                        }
                        className="input-field text-xs flex-1"
                      />
                      {qqItems.length > 1 && (
                        <button
                          type="button"
                          onClick={() => setQqItems((prev) => prev.filter((_, i) => i !== idx))}
                          className="p-2 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 cursor-pointer"
                          title="Remove item"
                          aria-label="Remove item"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      )}
                    </div>
                    <input
                      placeholder="Deliverables / Scope (optional)"
                      value={item.description}
                      onChange={(e) =>
                        setQqItems((prev) => prev.map((it, i) => (i === idx ? { ...it, description: e.target.value } : it)))
                      }
                      className="input-field text-xs"
                    />
                    <div className="grid grid-cols-3 gap-2">
                      <div>
                        <label className="block text-[10px] font-semibold text-slate-500 mb-0.5">Quantity</label>
                        <input
                          type="number"
                          min={1}
                          placeholder="1"
                          value={item.quantity}
                          onChange={(e) =>
                            setQqItems((prev) => prev.map((it, i) => (i === idx ? { ...it, quantity: e.target.value } : it)))
                          }
                          className="input-field text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-semibold text-slate-500 mb-0.5">Price</label>
                        <input
                          type="number"
                          min={0}
                          placeholder="0"
                          value={item.unit_price}
                          onChange={(e) =>
                            setQqItems((prev) => prev.map((it, i) => (i === idx ? { ...it, unit_price: e.target.value } : it)))
                          }
                          className="input-field text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-semibold text-slate-500 mb-0.5">GST (%)</label>
                        <input
                          type="number"
                          min={0}
                          placeholder="18"
                          value={item.tax_rate}
                          onChange={(e) =>
                            setQqItems((prev) => prev.map((it, i) => (i === idx ? { ...it, tax_rate: e.target.value } : it)))
                          }
                          className="input-field text-xs"
                        />
                      </div>
                    </div>
                  </div>
                ))}
                <div ref={qqEndRef} />
              </div>
              <button type="submit" disabled={qqLoading} className="btn-primary w-full py-2.5 text-xs cursor-pointer disabled:opacity-60">
                {qqLoading ? 'Creating...' : 'Create Quotation'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* More Modules Drawer (opened from Header) */}
      {moreOpen && (
        <div className="lg:hidden fixed inset-0 z-50 bg-slate-900/50 flex items-end" onClick={() => setMoreOpen(false)}>
          <div
            className="w-full bg-white rounded-t-3xl p-4 sm:p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] max-h-[85dvh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h3 className="font-bold text-base text-slate-900">All Modules</h3>
              <button
                type="button"
                onClick={() => setMoreOpen(false)}
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl bg-slate-100 text-slate-600 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="grid grid-cols-3 gap-2 sm:gap-3 py-4">
              {SIDEBAR_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = isNavItemActive(item.to, location.pathname, location.search);
                return (
                  <Link
                    key={item.to}
                    to={item.to}
                    onClick={() => setMoreOpen(false)}
                    className={`flex flex-col items-center gap-1.5 p-3 rounded-2xl text-center transition ${
                      active
                        ? 'bg-blue-50 text-blue-800 ring-1 ring-blue-200'
                        : 'bg-slate-50 hover:bg-blue-50 text-slate-700 hover:text-blue-800'
                    }`}
                  >
                    <Icon className="h-5 w-5 text-blue-700" />
                    <span className="text-xs font-medium leading-tight">{item.label}</span>
                  </Link>
                );
              })}
              {user?.role === 'admin' && (
                <Link
                  to="/admin"
                  onClick={() => setMoreOpen(false)}
                  className="flex flex-col items-center gap-1.5 p-3 rounded-2xl bg-red-50 text-red-700 text-center"
                >
                  <Shield className="h-5 w-5" />
                  <span className="text-xs font-medium">Admin</span>
                </Link>
              )}
            </div>
            <div className="space-y-2">
              <button
                type="button"
                onClick={async () => {
                  setMoreOpen(false);
                  const res = await shareApplication();
                  setQuickMsg(res === 'copied' ? 'App link copied to clipboard!' : 'App shared!');
                  window.setTimeout(() => setQuickMsg(''), 3000);
                }}
                className="w-full py-3 rounded-xl bg-blue-50 text-blue-700 font-semibold text-sm flex items-center justify-center gap-2 cursor-pointer"
              >
                <Share2 className="h-4 w-4" /> Share Lead Note App
              </button>
              <button
                type="button"
                onClick={handleLogout}
                className="w-full py-3 rounded-xl bg-red-50 text-red-700 font-semibold text-sm flex items-center justify-center gap-2 cursor-pointer"
              >
                <LogOut className="h-4 w-4" /> Sign Out
              </button>
            </div>
          </div>
        </div>
      )}
      <CameraOcrModal
        open={qcOcrCamOpen}
        onClose={() => setQcOcrCamOpen(false)}
        onCaptureFile={(file) => void handleQuickContactOcr(file)}
        onAutoExtract={(extracted, file) => {
          setQcOcrPreview(URL.createObjectURL(file));
          setQcForm((prev) => ({
            ...prev,
            full_name: prev.full_name || extracted.full_name || '',
            business_name: prev.business_name || extracted.business_name || '',
            phone: prev.phone || extracted.phone || '',
          }));
        }}
      />
      <PermissionsModal
        onNotificationGranted={(perm) => {
          setNotifPerm(perm);
          if (perm === 'granted') setNotifBannerDismissed(true);
        }}
      />
    </div>
  );
}
