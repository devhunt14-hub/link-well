import { ReactNode, useEffect, useState } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  Building2,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Globe,
  LayoutDashboard,
  LogOut,
  Menu,
  Settings,
  Shield,
  Users,
  X,
} from 'lucide-react';
import { BrandLogo, useSiteConfig } from '../../lib/siteConfig';
import { useAuthStore } from '../../store/authStore';
import { unregisterDevicePushOnLogout } from '../../lib/pushNotifications';

const NAV_ITEMS = [
  { to: '/admin', label: 'Dashboard', icon: LayoutDashboard, end: true },
  { to: '/admin/organizations', label: 'Organizations', icon: Building2 },
  { to: '/admin/users', label: 'Users', icon: Users },
  { to: '/admin/complaints', label: 'Complaints', icon: AlertTriangle },
  { to: '/admin/app-content', label: 'App Content', icon: Globe },
  { to: '/admin/settings', label: 'Settings', icon: Settings },
];

export function AdminLayout({ children }: { children: ReactNode }) {
  const user = useAuthStore((s) => s.user);
  const logout = useAuthStore((s) => s.logout);
  const siteConfig = useSiteConfig();
  const navigate = useNavigate();
  const location = useLocation();
  const queryClient = useQueryClient();

  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    setMenuOpen(false);
  }, [location.pathname]);

  const handleLogout = async () => {
    await unregisterDevicePushOnLogout().catch(() => {});
    queryClient.clear();
    logout();
    navigate('/login');
  };

  const currentTitle =
    NAV_ITEMS.find((i) => (i.end ? location.pathname === i.to : location.pathname.startsWith(i.to)))?.label ||
    'Admin Portal';

  return (
    <div className="min-h-dvh flex bg-slate-50 text-slate-900 overflow-x-clip">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-60 lg:fixed lg:inset-y-0 bg-white border-r border-slate-200 z-30">
        <div className="h-14 px-5 flex items-center gap-2.5 border-b border-slate-100">
          <BrandLogo config={siteConfig} size="md" />
          <div className="min-w-0">
            <p className="font-bold text-slate-900 text-base tracking-tight truncate">{siteConfig.app_name}</p>
            <p className="text-[10px] text-red-600 font-bold leading-none tracking-wide uppercase flex items-center gap-1">
              <Shield className="h-2.5 w-2.5" /> Admin Console
            </p>
          </div>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-3 space-y-0.5">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  `flex items-center gap-3 px-3 py-2 rounded-xl text-[13.5px] font-medium transition ${
                    isActive
                      ? 'bg-blue-50 text-blue-700 font-semibold'
                      : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                  }`
                }
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{item.label}</span>
              </NavLink>
            );
          })}
        </nav>

        <div className="p-3 border-t border-slate-100 space-y-1.5">
          <div className="px-3 py-2 rounded-xl bg-slate-50">
            <p className="text-xs font-bold truncate">{user?.full_name}</p>
            <p className="text-[11px] text-slate-500 truncate">{user?.email}</p>
          </div>
          <Link
            to="/dashboard"
            className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold text-slate-600 hover:bg-slate-100 transition"
          >
            <ExternalLink className="h-4 w-4" /> User App
          </Link>
          <button
            type="button"
            onClick={handleLogout}
            className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-sm font-medium text-slate-600 hover:bg-red-50 hover:text-red-700 transition cursor-pointer"
          >
            <LogOut className="h-4 w-4" /> Sign Out
          </button>
        </div>
      </aside>

      {/* Main Content Wrapper (matches user portal AppLayout spacing) */}
      <div className="flex-1 lg:pl-60 flex flex-col min-w-0 pb-[calc(4.75rem+env(safe-area-inset-bottom))] lg:pb-6">
        {/* Top Bar */}
        <header className="sticky top-0 z-20 safe-top min-h-14 bg-white/95 backdrop-blur border-b border-slate-200 px-3 sm:px-4 lg:px-7 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 lg:hidden min-w-0">
            <Link to="/admin" className="flex items-center gap-2 min-w-0">
              <BrandLogo config={siteConfig} size="sm" />
              <div className="min-w-0">
                <span className="font-bold text-base text-slate-900 tracking-tight truncate block">{siteConfig.app_name}</span>
              </div>
            </Link>
          </div>

          <h1 className="hidden lg:block font-bold text-base text-slate-900 tracking-tight">{currentTitle}</h1>

          <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
            <div className="flex items-center gap-1 lg:hidden">
              <button
                type="button"
                onClick={() => navigate(-1)}
                className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl bg-slate-100 hover:bg-blue-50 text-slate-700 hover:text-blue-700 transition cursor-pointer"
                title="Back"
                aria-label="Back"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => navigate(1)}
                className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl bg-slate-100 hover:bg-blue-50 text-slate-700 hover:text-blue-700 transition cursor-pointer"
                title="Forward"
                aria-label="Forward"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
            <Link
              to="/dashboard"
              className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <ExternalLink className="h-3.5 w-3.5" /> User App
            </Link>
            <button
              type="button"
              onClick={() => setMenuOpen(true)}
              className="lg:hidden min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl bg-slate-100 hover:bg-blue-50 text-slate-700 hover:text-blue-700 transition cursor-pointer"
              title="All Admin Modules"
              aria-label="Open menu"
            >
              <Menu className="h-5 w-5" />
            </button>
          </div>
        </header>

        <main className="flex-1 p-3 sm:p-4 lg:p-8 max-w-7xl w-full min-w-0 mx-auto overflow-x-clip space-y-5">
          {children}
        </main>
      </div>

      {/* Mobile 5-Item Bottom Navigation matching User Portal */}
      <nav className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-white/95 backdrop-blur border-t border-slate-200 min-h-16 safe-bottom px-1 grid grid-cols-5 items-center">
        <NavLink
          to="/admin"
          end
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
          to="/admin/users"
          className={({ isActive }) =>
            `flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium py-1 rounded-xl ${
              isActive ? 'text-blue-700 font-semibold' : 'text-slate-500'
            }`
          }
        >
          <Users className="h-5 w-5 shrink-0" />
          <span>Users</span>
        </NavLink>

        <NavLink
          to="/admin/organizations"
          className={({ isActive }) =>
            `flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium py-1 rounded-xl ${
              isActive ? 'text-blue-700 font-semibold' : 'text-slate-500'
            }`
          }
        >
          <Building2 className="h-5 w-5 shrink-0" />
          <span>Orgs</span>
        </NavLink>

        <NavLink
          to="/admin/complaints"
          className={({ isActive }) =>
            `flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium py-1 rounded-xl ${
              isActive ? 'text-blue-700 font-semibold' : 'text-slate-500'
            }`
          }
        >
          <AlertTriangle className="h-5 w-5 shrink-0" />
          <span>Reports</span>
        </NavLink>

        <button
          type="button"
          onClick={() => setMenuOpen(true)}
          className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium py-1 rounded-xl cursor-pointer ${
            location.pathname.startsWith('/admin/app-content') || location.pathname.startsWith('/admin/settings')
              ? 'text-blue-700 font-semibold'
              : 'text-slate-500'
          }`}
        >
          <Menu className="h-5 w-5 shrink-0" />
          <span>More</span>
        </button>
      </nav>

      {/* Bottom-Sheet More Modules Drawer (flush edge-to-edge like User Portal AppLayout) */}
      {menuOpen && (
        <div
          className="lg:hidden fixed inset-0 z-[95] bg-slate-900/50 flex items-end !p-0"
          onClick={() => setMenuOpen(false)}
        >
          <div
            className="w-full bg-white rounded-t-3xl p-4 sm:p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] max-h-[85dvh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h3 className="font-bold text-base text-slate-900">Admin Modules</h3>
              <button
                type="button"
                onClick={() => setMenuOpen(false)}
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl bg-slate-100 text-slate-600 cursor-pointer"
                aria-label="Close menu"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="grid grid-cols-3 gap-2 sm:gap-3 py-4">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = item.end ? location.pathname === item.to : location.pathname.startsWith(item.to);
                return (
                  <Link
                    key={item.to}
                    to={item.to}
                    onClick={() => setMenuOpen(false)}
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
            </div>

            <div className="space-y-2">
              <Link
                to="/dashboard"
                onClick={() => setMenuOpen(false)}
                className="w-full py-3 rounded-xl bg-blue-50 text-blue-700 font-semibold text-sm flex items-center justify-center gap-2"
              >
                <ExternalLink className="h-4 w-4" /> Open User App
              </Link>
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
    </div>
  );
}
