import { ReactNode, useState } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  LayoutDashboard,
  Users,
  Network,
  CalendarDays,
  QrCode,
  ScanLine,
  Bell,
  BellRing,
  Clock,
  TrendingUp,
  Briefcase,
  FileText,
  Receipt,
  Package,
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
} from 'lucide-react';
import { useAuthStore } from '../store/authStore';
import { api } from '../lib/api';

const SIDEBAR_ITEMS = [
  { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/contacts', label: 'Contacts', icon: Users },
  { to: '/network', label: 'My Network', icon: Network },
  { to: '/qr-scanner', label: 'QR Scanner', icon: ScanLine },
  { to: '/my-qr', label: 'My QR Code', icon: QrCode },
  { to: '/meetings', label: 'Meetings & Alarms', icon: BellRing },
  { to: '/followups', label: 'Follow-ups', icon: Clock },
  { to: '/leads', label: 'Leads Pipeline', icon: TrendingUp },
  { to: '/crm', label: 'CRM & Customers', icon: Briefcase },
  { to: '/tasks', label: 'Tasks', icon: CheckSquare },
  { to: '/quotations', label: 'Quotations', icon: FileText },
  { to: '/invoices', label: 'Invoices', icon: Receipt },
  { to: '/ai-assistant', label: 'AI Assistant', icon: Sparkles },
  { to: '/analytics', label: 'Analytics', icon: BarChart3 },
  { to: '/settings', label: 'Settings', icon: Settings },
];

export function AppLayout({ children }: { children: ReactNode }) {
  const user = useAuthStore((s) => s.user);
  const isConnected = useAuthStore((s) => s.isConnected);
  const logout = useAuthStore((s) => s.logout);
  const navigate = useNavigate();
  const [moreOpen, setMoreOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);

  const { data: notifData } = useQuery({
    queryKey: ['notifications'],
    queryFn: () => api<{ notifications: any[] }>('/settings/notifications'),
    enabled: Boolean(user),
  });

  const notifications = notifData?.notifications || [];
  const unreadCount = notifications.filter((n) => !n.is_read).length;

  const handleLogout = async () => {
    await api('/auth/logout', { method: 'POST' }).catch(() => {});
    logout();
    navigate('/login');
  };

  const triggerTestAlarm = async () => {
    await api('/alarms/test', { method: 'POST' });
  };

  return (
    <div className="min-h-screen flex bg-slate-50 text-slate-900">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-60 lg:fixed lg:inset-y-0 bg-white border-r border-slate-200/80 z-30">
        <div className="h-14 px-5 flex items-center gap-2.5 border-b border-slate-100">
          <div className="h-8 w-8 rounded-xl bg-gradient-to-tr from-red-600 to-blue-700 text-white flex items-center justify-center font-extrabold text-sm shadow-sm">
            L
          </div>
          <div>
            <span className="font-bold text-slate-900 text-base tracking-tight">LinkWell</span>
            <p className="text-[10px] text-blue-700 font-semibold leading-none tracking-wide">CRM & NETWORK</p>
          </div>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-3 space-y-0.5">
          {SIDEBAR_ITEMS.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                className={({ isActive }) =>
                  `flex items-center gap-3 px-3 py-2 rounded-xl text-[13.5px] font-medium transition ${
                    isActive
                      ? 'bg-blue-50 text-blue-800 font-semibold'
                      : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                  }`
                }
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{item.label}</span>
              </NavLink>
            );
          })}
          {user?.role === 'admin' && (
            <NavLink
              to="/admin"
              className={({ isActive }) =>
                `flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition ${
                  isActive
                    ? 'bg-blue-50 text-blue-800 font-semibold'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`
              }
            >
              <Shield className="h-4 w-4 shrink-0" />
              <span>Admin Panel</span>
            </NavLink>
          )}
        </nav>

        <div className="p-3 border-t border-slate-100">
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
      <div className="flex-1 lg:pl-60 flex flex-col min-w-0 pb-20 lg:pb-6">
        {/* Top Bar */}
        <header className="sticky top-0 z-20 h-14 bg-white/95 backdrop-blur border-b border-slate-200/80 px-4 lg:px-7 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 lg:hidden">
            <Link to="/dashboard" className="flex items-center gap-2">
              <div className="h-7 w-7 rounded-lg bg-gradient-to-tr from-red-600 to-blue-700 text-white flex items-center justify-center font-bold text-xs">
                L
              </div>
              <span className="font-bold text-base text-slate-900 tracking-tight">LinkWell</span>
            </Link>
          </div>

          <div className="hidden lg:flex items-center gap-2 text-xs font-medium">
            {isConnected ? (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                <Wifi className="h-3.5 w-3.5" /> Live Sync Active
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-amber-50 text-amber-700 border border-amber-200">
                <WifiOff className="h-3.5 w-3.5" /> Reconnecting...
              </span>
            )}
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            <button
              type="button"
              onClick={triggerTestAlarm}
              title="Test Meeting Alarm"
              className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-blue-50 text-blue-800 hover:bg-blue-100 text-xs font-semibold transition cursor-pointer"
            >
              <BellRing className="h-3.5 w-3.5" /> Test Alarm
            </button>

            <Link
              to="/qr-scanner"
              className="p-2 rounded-xl bg-slate-100 hover:bg-blue-50 text-slate-700 hover:text-blue-700 transition"
              title="Scan QR"
            >
              <ScanLine className="h-5 w-5" />
            </Link>

            <div className="relative">
              <button
                type="button"
                onClick={() => setNotifOpen(!notifOpen)}
                className="relative p-2 rounded-xl bg-slate-100 hover:bg-blue-50 text-slate-700 hover:text-blue-700 transition cursor-pointer"
              >
                <Bell className="h-5 w-5" />
                {unreadCount > 0 && (
                  <span className="absolute -top-1 -right-1 h-5 min-w-5 px-1 rounded-full bg-gradient-to-tr from-red-600 to-blue-700 text-white text-[10px] font-bold flex items-center justify-center">
                    {unreadCount}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 bg-white rounded-2xl shadow-xl border border-slate-200 p-3 z-40">
                  <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                    <span className="font-semibold text-sm">Notifications</span>
                    <button
                      type="button"
                      onClick={async () => {
                        await api('/settings/notifications/read-all', { method: 'POST' });
                        setNotifOpen(false);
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
                            await api(`/settings/notifications/${n.id}/read`, { method: 'POST' });
                            setNotifOpen(false);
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

            <Link
              to="/settings"
              className="flex items-center gap-2 pl-1.5 pr-2.5 py-1 rounded-full bg-slate-100 hover:bg-slate-200 transition"
            >
              <div className="h-7 w-7 rounded-full bg-gradient-to-tr from-red-600 to-blue-700 text-white text-xs font-bold flex items-center justify-center">
                {user?.full_name?.charAt(0)?.toUpperCase() || 'U'}
              </div>
              <span className="hidden md:inline text-xs font-semibold text-slate-800 max-w-[120px] truncate">
                {user?.username ? `@${user.username}` : user?.full_name}
              </span>
            </Link>
          </div>
        </header>

        {/* Page Body */}
        <main className="flex-1 p-4 lg:p-8 max-w-7xl w-full mx-auto">{children}</main>
      </div>

      {/* Mobile 5-Item Bottom Navigation */}
      <nav className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-white border-t border-slate-200 h-16 px-1 grid grid-cols-5 items-center">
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
          to="/network"
          className={({ isActive }) =>
            `flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium py-1 rounded-xl ${
              isActive ? 'text-blue-700 font-semibold' : 'text-slate-500'
            }`
          }
        >
          <Network className="h-5 w-5 shrink-0" />
          <span>Network</span>
        </NavLink>

        <NavLink
          to="/contacts?add=1"
          className="flex flex-col items-center justify-center -mt-4"
        >
          <div className="h-12 w-12 rounded-2xl bg-gradient-to-tr from-red-600 to-blue-700 text-white shadow-lg flex items-center justify-center">
            <Plus className="h-6 w-6" />
          </div>
          <span className="text-[10px] font-semibold text-blue-800 mt-0.5">Add</span>
        </NavLink>

        <NavLink
          to="/leads"
          className={({ isActive }) =>
            `flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium py-1 rounded-xl ${
              isActive ? 'text-blue-700 font-semibold' : 'text-slate-500'
            }`
          }
        >
          <TrendingUp className="h-5 w-5 shrink-0" />
          <span>Leads</span>
        </NavLink>

        <button
          type="button"
          onClick={() => setMoreOpen(true)}
          className="flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium py-1 rounded-xl text-slate-500"
        >
          <Menu className="h-5 w-5 shrink-0" />
          <span>More</span>
        </button>
      </nav>

      {/* Mobile More Drawer */}
      {moreOpen && (
        <div className="lg:hidden fixed inset-0 z-50 bg-slate-900/50 flex items-end">
          <div className="w-full bg-white rounded-t-3xl p-5 max-h-[85vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h3 className="font-bold text-base text-slate-900">All Modules</h3>
              <button
                type="button"
                onClick={() => setMoreOpen(false)}
                className="p-2 rounded-xl bg-slate-100 text-slate-600"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="grid grid-cols-3 gap-3 py-4">
              {SIDEBAR_ITEMS.map((item) => {
                const Icon = item.icon;
                return (
                  <Link
                    key={item.to}
                    to={item.to}
                    onClick={() => setMoreOpen(false)}
                    className="flex flex-col items-center gap-1.5 p-3 rounded-2xl bg-slate-50 hover:bg-blue-50 text-slate-700 hover:text-blue-800 text-center"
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
                  className="flex flex-col items-center gap-1.5 p-3 rounded-2xl bg-blue-50 text-blue-800 text-center"
                >
                  <Shield className="h-5 w-5" />
                  <span className="text-xs font-medium">Admin</span>
                </Link>
              )}
            </div>
            <button
              type="button"
              onClick={handleLogout}
              className="w-full py-3 rounded-xl bg-red-50 text-red-700 font-semibold text-sm flex items-center justify-center gap-2"
            >
              <LogOut className="h-4 w-4" /> Sign Out
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
