import { ReactNode, useEffect, useState } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  Building2,
  ExternalLink,
  Globe,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  Settings,
  Shield,
  Sun,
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
  const [dark, setDark] = useState<boolean>(() => {
    try {
      return localStorage.getItem('lw_admin_theme') === 'dark';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    setMenuOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    try {
      localStorage.setItem('lw_admin_theme', dark ? 'dark' : 'light');
    } catch {}
  }, [dark]);

  const brandColor = siteConfig.primary_color || '#1d4ed8';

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
    <div className={dark ? 'dark' : ''}>
      <div className="min-h-dvh flex bg-slate-100 dark:bg-slate-950 text-slate-900 dark:text-slate-100 overflow-x-clip">
        {/* Desktop Sidebar */}
        <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:fixed lg:inset-y-0 bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 z-30">
          <div className="h-16 px-5 flex items-center gap-3 border-b border-slate-100 dark:border-slate-800">
            <BrandLogo config={siteConfig} size="md" />
            <div className="min-w-0">
              <p className="font-extrabold text-sm tracking-tight truncate">{siteConfig.app_name}</p>
              <p className="text-[10px] font-bold uppercase tracking-wider flex items-center gap-1" style={{ color: brandColor }}>
                <Shield className="h-3 w-3" /> Admin Console
              </p>
            </div>
          </div>

          <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  style={({ isActive }) => (isActive ? { backgroundColor: brandColor, color: '#ffffff' } : undefined)}
                  className={({ isActive }) =>
                    `flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-[13px] font-semibold transition ${
                      isActive
                        ? 'shadow-sm'
                        : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`
                  }
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span>{item.label}</span>
                </NavLink>
              );
            })}
          </nav>

          <div className="p-3 border-t border-slate-100 dark:border-slate-800 space-y-2">
            <div className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/70">
              <p className="text-xs font-bold truncate">{user?.full_name}</p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">{user?.email}</p>
            </div>
            <Link
              to="/dashboard"
              className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
            >
              <ExternalLink className="h-4 w-4" /> User App
            </Link>
            <button
              type="button"
              onClick={handleLogout}
              className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 transition cursor-pointer"
            >
              <LogOut className="h-4 w-4" /> Sign Out
            </button>
          </div>
        </aside>

        {/* Mobile Slide-In Drawer */}
        {menuOpen && (
          <div className="lg:hidden fixed inset-0 z-[95] bg-slate-950/60 flex" onClick={() => setMenuOpen(false)}>
            <div
              className="w-72 max-w-[82vw] bg-white dark:bg-slate-900 h-full flex flex-col safe-top safe-bottom shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="h-16 px-4 flex items-center justify-between border-b border-slate-100 dark:border-slate-800">
                <div className="flex items-center gap-2.5">
                  <BrandLogo config={siteConfig} size="sm" />
                  <span className="font-extrabold text-sm">{siteConfig.app_name} Admin</span>
                </div>
                <button
                  type="button"
                  onClick={() => setMenuOpen(false)}
                  className="p-2 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 cursor-pointer"
                  aria-label="Close menu"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
                {NAV_ITEMS.map((item) => {
                  const Icon = item.icon;
                  return (
                    <NavLink
                      key={item.to}
                      to={item.to}
                      end={item.end}
                      style={({ isActive }) => (isActive ? { backgroundColor: brandColor, color: '#ffffff' } : undefined)}
                      className={({ isActive }) =>
                        `flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-semibold ${
                          isActive ? 'shadow-sm' : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                        }`
                      }
                    >
                      <Icon className="h-4 w-4 shrink-0" />
                      <span>{item.label}</span>
                    </NavLink>
                  );
                })}
              </nav>
              <div className="p-3 border-t border-slate-100 dark:border-slate-800 space-y-2">
                <Link
                  to="/dashboard"
                  className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-xs font-semibold text-slate-700 dark:text-slate-300 bg-slate-100 dark:bg-slate-800"
                >
                  <ExternalLink className="h-4 w-4" /> Open User App
                </Link>
                <button
                  type="button"
                  onClick={handleLogout}
                  className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-xs font-semibold text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/40 cursor-pointer"
                >
                  <LogOut className="h-4 w-4" /> Sign Out
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Main Column */}
        <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
          <header className="sticky top-0 z-20 safe-top min-h-16 bg-white/95 dark:bg-slate-900/95 backdrop-blur border-b border-slate-200 dark:border-slate-800 px-4 lg:px-8 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setMenuOpen(true)}
                className="lg:hidden p-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 cursor-pointer"
                aria-label="Open menu"
              >
                <Menu className="h-5 w-5" />
              </button>
              <h1 className="font-extrabold text-base sm:text-lg tracking-tight truncate">{currentTitle}</h1>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setDark((d) => !d)}
                className="p-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer"
                title={dark ? 'Switch to light mode' : 'Switch to dark mode'}
                aria-label="Toggle theme"
              >
                {dark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
              </button>
              <Link
                to="/dashboard"
                className="hidden sm:inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-700"
              >
                <ExternalLink className="h-3.5 w-3.5" /> User App
              </Link>
            </div>
          </header>

          <main className="flex-1 p-4 lg:p-8 max-w-7xl w-full min-w-0 mx-auto safe-bottom space-y-6">
            {children}
          </main>
        </div>
      </div>
    </div>
  );
}
