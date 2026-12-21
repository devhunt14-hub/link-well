import { ReactNode, useEffect, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { ChevronLeft, ChevronRight } from 'lucide-react';

interface SwipeRoute {
  path: string;
  label: string;
}

// Primary mobile bottom-bar tab sequence
const PRIMARY_TABS: SwipeRoute[] = [
  { path: '/dashboard', label: 'Home' },
  { path: '/network?tab=search', label: 'Search' },
  { path: '/network?tab=messages', label: 'Messages' },
  { path: '/profile', label: 'Profile' },
];

// Full authenticated module sequence for secondary pages
const APP_ROUTES: SwipeRoute[] = [
  { path: '/dashboard', label: 'Dashboard' },
  { path: '/contacts', label: 'Contacts' },
  { path: '/events', label: 'Events' },
  { path: '/network?tab=search', label: 'Search' },
  { path: '/network?tab=messages', label: 'Messages' },
  { path: '/profile', label: 'Profile' },
  { path: '/qr-scanner', label: 'QR Scanner' },
  { path: '/my-qr', label: 'My QR' },
  { path: '/meetings', label: 'Meetings' },
  { path: '/followups', label: 'Follow-ups' },
  { path: '/leads', label: 'Leads' },
  { path: '/crm', label: 'CRM' },
  { path: '/tasks', label: 'Tasks' },
  { path: '/quotations', label: 'Quotations' },
  { path: '/invoices', label: 'Invoices' },
  { path: '/settings', label: 'Settings' },
];

const ADMIN_ROUTES: SwipeRoute[] = [
  { path: '/admin', label: 'Dashboard' },
  { path: '/admin/organizations', label: 'Orgs' },
  { path: '/admin/users', label: 'Users' },
  { path: '/admin/complaints', label: 'Reports' },
  { path: '/admin/app-content', label: 'Content' },
  { path: '/admin/settings', label: 'Settings' },
];

const NATIVE_EDGE_GUARD_PX = 20;
const LOCK_DISTANCE_PX = 12;
const DIRECTION_LOCK_RATIO = 1.45;
const TRIGGER_DISTANCE_MIN_PX = 75;
const TRIGGER_DISTANCE_MAX_PX = 100;
const TRIGGER_VELOCITY_PX_MS = 0.55;
const MIN_FLICK_DISTANCE_PX = 55;

const INTERACTIVE_SELECTOR =
  'input, textarea, select, option, [contenteditable="true"], [role="slider"], [type="range"], canvas, .recharts-wrapper, [data-no-swipe]';

type SwipeDirection = 'next' | 'prev';
type GestureLock = 'horizontal' | 'vertical' | null;

interface GestureState {
  active: boolean;
  lock: GestureLock;
  startX: number;
  startY: number;
  startTime: number;
  currentDx: number;
  prevTarget: SwipeRoute | null;
  nextTarget: SwipeRoute | null;
}

function getAdjacentRoutes(pathname: string, search: string): { prev: SwipeRoute | null; next: SwipeRoute | null } {
  const params = new URLSearchParams(search);
  const tab = params.get('tab');

  // Normalize /network?tab=profile or /profile
  const normalizedKey =
    pathname === '/network'
      ? tab === 'messages'
        ? '/network?tab=messages'
        : tab === 'profile'
          ? '/profile'
          : tab === 'invites'
            ? '/events'
            : '/network?tab=search'
      : pathname;

  // Prefer the 4 primary bottom-bar tabs when currently on one of them
  const primaryIdx = PRIMARY_TABS.findIndex((r) => r.path === normalizedKey);
  if (primaryIdx !== -1) {
    return {
      prev: primaryIdx > 0 ? PRIMARY_TABS[primaryIdx - 1] : null,
      next: primaryIdx < PRIMARY_TABS.length - 1 ? PRIMARY_TABS[primaryIdx + 1] : null,
    };
  }

  const appIdx = APP_ROUTES.findIndex((r) => r.path === normalizedKey);
  if (appIdx !== -1) {
    return {
      prev: appIdx > 0 ? APP_ROUTES[appIdx - 1] : null,
      next: appIdx < APP_ROUTES.length - 1 ? APP_ROUTES[appIdx + 1] : null,
    };
  }

  const adminIdx = ADMIN_ROUTES.findIndex((r) => r.path === normalizedKey);
  if (adminIdx !== -1) {
    return {
      prev: adminIdx > 0 ? ADMIN_ROUTES[adminIdx - 1] : null,
      next: adminIdx < ADMIN_ROUTES.length - 1 ? ADMIN_ROUTES[adminIdx + 1] : null,
    };
  }

  // Public / auth pages are not part of app tab swipe navigation
  return { prev: null, next: null };
}

function hasHorizontalScrollAncestor(target: HTMLElement | null): boolean {
  let el: HTMLElement | null = target;
  while (el && el !== document.body && el !== document.documentElement) {
    const style = window.getComputedStyle(el);
    const overflowX = style.overflowX;
    if ((overflowX === 'auto' || overflowX === 'scroll') && el.scrollWidth > el.clientWidth + 2) {
      return true;
    }
    el = el.parentElement;
  }
  return false;
}

function shouldIgnoreTouchStart(target: HTMLElement | null): boolean {
  if (!target) return true;
  if (target.closest(INTERACTIVE_SELECTOR)) return true;
  if (target.closest('[role="dialog"], [aria-modal="true"], .fixed.inset-0')) return true;
  if (document.querySelector('[role="dialog"], [aria-modal="true"], [data-swipe-lock="true"]')) return true;
  if (hasHorizontalScrollAncestor(target)) return true;
  return false;
}

export function SwipeNavigation({ children }: { children: ReactNode }) {
  const navigate = useNavigate();
  const location = useLocation();

  const containerRef = useRef<HTMLDivElement | null>(null);
  const backdropRef = useRef<HTMLDivElement | null>(null);
  const leftIndicatorRef = useRef<HTMLDivElement | null>(null);
  const rightIndicatorRef = useRef<HTMLDivElement | null>(null);
  const leftLabelRef = useRef<HTMLSpanElement | null>(null);
  const rightLabelRef = useRef<HTMLSpanElement | null>(null);

  const rafRef = useRef<number | null>(null);
  const navTimeoutRef = useRef<number | null>(null);
  const cleanupTimeoutRef = useRef<number | null>(null);
  const pendingSwipeDirRef = useRef<SwipeDirection | null>(null);
  const routeRef = useRef({ pathname: location.pathname, search: location.search });

  routeRef.current = { pathname: location.pathname, search: location.search };

  const gestureRef = useRef<GestureState>({
    active: false,
    lock: null,
    startX: 0,
    startY: 0,
    startTime: 0,
    currentDx: 0,
    prevTarget: null,
    nextTarget: null,
  });

  const prevRouteKeyRef = useRef<string>('');

  // Play incoming transition when route changes via swipe, and reset scroll position on tab/page change
  useEffect(() => {
    const pendingDir = pendingSwipeDirRef.current;
    pendingSwipeDirRef.current = null;
    const el = containerRef.current;
    const currentTab = new URLSearchParams(location.search).get('tab') || '';
    const routeKey = `${location.pathname}?tab=${currentTab}`;
    const routeChanged = prevRouteKeyRef.current !== routeKey;
    prevRouteKeyRef.current = routeKey;

    if (pendingDir && el) {
      // Swipe LEFT ('next') brings new page in from right (+20%); Swipe RIGHT ('prev') from left (-20%)
      const startOffset = pendingDir === 'next' ? '20%' : '-20%';
      el.style.transition = 'none';
      el.style.transform = `translate3d(${startOffset}, 0, 0)`;
      el.style.opacity = '0.92';
      void el.offsetWidth;
      el.style.transition = 'transform 240ms cubic-bezier(0.22, 1, 0.36, 1), opacity 200ms ease-out';
      el.style.transform = 'translate3d(0, 0, 0)';
      el.style.opacity = '1';
      el.style.boxShadow = '';

      if (cleanupTimeoutRef.current !== null) window.clearTimeout(cleanupTimeoutRef.current);
      cleanupTimeoutRef.current = window.setTimeout(() => {
        if (!containerRef.current || gestureRef.current.active) return;
        containerRef.current.style.transition = '';
        containerRef.current.style.transform = '';
        containerRef.current.style.opacity = '';
        containerRef.current.style.willChange = '';
      }, 250);
    } else if (el) {
      if (navTimeoutRef.current !== null) {
        window.clearTimeout(navTimeoutRef.current);
        navTimeoutRef.current = null;
      }
      el.style.transition = '';
      el.style.transform = '';
      el.style.opacity = '';
      el.style.boxShadow = '';
      el.style.willChange = '';
    }

    if (routeChanged) {
      window.scrollTo(0, 0);
    }
  }, [location.key, location.pathname, location.search]);

  useEffect(() => {
    const getTriggerDist = () => {
      const width = window.innerWidth || 375;
      return Math.max(TRIGGER_DISTANCE_MIN_PX, Math.min(TRIGGER_DISTANCE_MAX_PX, width * 0.22));
    };

    const resetVisuals = (animate: boolean) => {
      const el = containerRef.current;
      const backdrop = backdropRef.current;
      const leftPill = leftIndicatorRef.current;
      const rightPill = rightIndicatorRef.current;

      if (el) {
        el.style.transition = animate
          ? 'transform 240ms cubic-bezier(0.22, 1, 0.36, 1), box-shadow 240ms ease'
          : 'none';
        el.style.transform = animate ? 'translate3d(0, 0, 0)' : '';
        el.style.boxShadow = '';
        if (animate) {
          if (cleanupTimeoutRef.current !== null) window.clearTimeout(cleanupTimeoutRef.current);
          cleanupTimeoutRef.current = window.setTimeout(() => {
            if (!containerRef.current || gestureRef.current.active) return;
            containerRef.current.style.transition = '';
            containerRef.current.style.transform = '';
            containerRef.current.style.willChange = '';
          }, 250);
        } else {
          el.style.willChange = '';
        }
      }
      if (backdrop) {
        backdrop.style.transition = animate ? 'opacity 200ms ease' : 'none';
        backdrop.style.opacity = '0';
      }
      for (const pill of [leftPill, rightPill]) {
        if (!pill) continue;
        pill.style.transition = animate
          ? 'transform 200ms cubic-bezier(0.22, 1, 0.36, 1), opacity 180ms ease'
          : 'none';
        pill.style.opacity = '0';
        pill.style.transform = 'translate3d(0, -50%, 0) scale(0.8)';
        pill.dataset.ready = 'false';
      }
    };

    const renderFrame = (dx: number, prevTarget: SwipeRoute | null, nextTarget: SwipeRoute | null) => {
      const el = containerRef.current;
      const backdrop = backdropRef.current;
      if (!el) return;

      const isSwipingRight = dx > 0; // Previous tab
      const target = isSwipingRight ? prevTarget : nextTarget;
      const canNavigate = Boolean(target);
      const pill = isSwipingRight ? leftIndicatorRef.current : rightIndicatorRef.current;
      const otherPill = isSwipingRight ? rightIndicatorRef.current : leftIndicatorRef.current;
      const labelEl = isSwipingRight ? leftLabelRef.current : rightLabelRef.current;

      const triggerDist = getTriggerDist();
      const absDx = Math.abs(dx);
      const progress = Math.min(1, absDx / triggerDist);

      // Rubber-band resistance when at boundary or no valid target
      const visualDx = canNavigate ? dx * 0.55 : dx * 0.16;

      el.style.transition = 'none';
      el.style.willChange = 'transform';
      el.style.transform = `translate3d(${visualDx}px, 0, 0)`;
      el.style.boxShadow =
        canNavigate && absDx > 6
          ? isSwipingRight
            ? '-8px 0 24px rgba(15, 23, 42, 0.10)'
            : '8px 0 24px rgba(15, 23, 42, 0.10)'
          : '';

      if (backdrop) {
        backdrop.style.transition = 'none';
        backdrop.style.opacity = canNavigate ? String(progress * 0.08) : '0';
      }

      if (otherPill) {
        otherPill.style.opacity = '0';
        otherPill.dataset.ready = 'false';
      }

      if (pill && canNavigate && target) {
        if (labelEl) labelEl.textContent = target.label;
        const pull = Math.min(28, absDx * 0.3);
        const xOffset = isSwipingRight ? pull : -pull;
        const scale = 0.86 + progress * 0.14;
        pill.style.transition = 'none';
        pill.style.opacity = String(Math.min(1, progress * 1.4));
        pill.style.transform = `translate3d(${xOffset}px, -50%, 0) scale(${scale})`;
        pill.dataset.ready = progress >= 1 ? 'true' : 'false';
      } else if (pill) {
        pill.style.opacity = '0';
        pill.dataset.ready = 'false';
      }
    };

    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length !== 1) {
        gestureRef.current.active = false;
        return;
      }

      const touch = e.touches[0];
      const width = window.innerWidth || 375;
      // Preserve native iOS/Android edge swipe gestures
      if (touch.clientX < NATIVE_EDGE_GUARD_PX || touch.clientX > width - NATIVE_EDGE_GUARD_PX) {
        return;
      }

      if (shouldIgnoreTouchStart(e.target as HTMLElement | null)) return;

      const { prev, next } = getAdjacentRoutes(routeRef.current.pathname, routeRef.current.search);
      if (!prev && !next) return;

      gestureRef.current = {
        active: true,
        lock: null,
        startX: touch.clientX,
        startY: touch.clientY,
        startTime: performance.now(),
        currentDx: 0,
        prevTarget: prev,
        nextTarget: next,
      };
    };

    const onTouchMove = (e: TouchEvent) => {
      const g = gestureRef.current;
      if (!g.active) return;
      if (e.touches.length !== 1) {
        g.active = false;
        resetVisuals(true);
        return;
      }

      const touch = e.touches[0];
      const dx = touch.clientX - g.startX;
      const dy = touch.clientY - g.startY;

      if (g.lock === null) {
        if (Math.hypot(dx, dy) < LOCK_DISTANCE_PX) return;

        if (Math.abs(dx) > Math.abs(dy) * DIRECTION_LOCK_RATIO) {
          g.lock = 'horizontal';
        } else {
          g.lock = 'vertical';
          g.active = false;
          return;
        }
      }

      if (g.lock === 'horizontal') {
        if (e.cancelable) e.preventDefault();
        g.currentDx = dx;

        if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
        rafRef.current = requestAnimationFrame(() => {
          renderFrame(dx, g.prevTarget, g.nextTarget);
        });
      }
    };

    const finishGesture = (cancelled: boolean) => {
      const g = gestureRef.current;
      if (!g.active) return;
      g.active = false;

      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }

      if (g.lock !== 'horizontal') {
        // Never apply transform/transition on normal taps or vertical scrolls
        return;
      }

      if (cancelled) {
        resetVisuals(true);
        return;
      }

      const direction: SwipeDirection = g.currentDx < 0 ? 'next' : 'prev';
      const target = direction === 'next' ? g.nextTarget : g.prevTarget;

      const triggerDist = getTriggerDist();
      const absDx = Math.abs(g.currentDx);
      const elapsed = Math.max(1, performance.now() - g.startTime);
      const velocity = absDx / elapsed;

      const shouldTrigger =
        Boolean(target) &&
        (absDx >= triggerDist || (velocity >= TRIGGER_VELOCITY_PX_MS && absDx >= MIN_FLICK_DISTANCE_PX));

      if (!shouldTrigger || !target) {
        resetVisuals(true);
        return;
      }

      const el = containerRef.current;
      const backdrop = backdropRef.current;
      const leftPill = leftIndicatorRef.current;
      const rightPill = rightIndicatorRef.current;

      for (const pill of [leftPill, rightPill]) {
        if (!pill) continue;
        pill.style.transition = 'opacity 140ms ease, transform 140ms ease';
        pill.style.opacity = '0';
      }
      if (backdrop) {
        backdrop.style.transition = 'opacity 160ms ease';
        backdrop.style.opacity = '0';
      }

      if (el) {
        const exitX = direction === 'next' ? '-24%' : '24%';
        el.style.transition = 'transform 160ms cubic-bezier(0.22, 1, 0.36, 1), opacity 150ms ease';
        el.style.transform = `translate3d(${exitX}, 0, 0)`;
        el.style.opacity = '0.85';
      }

      pendingSwipeDirRef.current = direction;
      if (navTimeoutRef.current !== null) window.clearTimeout(navTimeoutRef.current);
      navTimeoutRef.current = window.setTimeout(() => {
        navigate(target.path);
      }, 130);
    };

    const onTouchEnd = () => finishGesture(false);
    const onTouchCancel = () => finishGesture(true);

    document.addEventListener('touchstart', onTouchStart, { passive: true });
    document.addEventListener('touchmove', onTouchMove, { passive: false });
    document.addEventListener('touchend', onTouchEnd, { passive: true });
    document.addEventListener('touchcancel', onTouchCancel, { passive: true });

    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
      if (navTimeoutRef.current !== null) window.clearTimeout(navTimeoutRef.current);
      if (cleanupTimeoutRef.current !== null) window.clearTimeout(cleanupTimeoutRef.current);
      document.removeEventListener('touchstart', onTouchStart);
      document.removeEventListener('touchmove', onTouchMove);
      document.removeEventListener('touchend', onTouchEnd);
      document.removeEventListener('touchcancel', onTouchCancel);
    };
  }, [navigate]);

  return (
    <div className="relative min-h-dvh overflow-x-clip">
      {/* Subtle iOS-style edge dim backdrop */}
      <div
        ref={backdropRef}
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-40 bg-slate-900 opacity-0"
      />

      {/* Previous Tab Indicator Pill (Swipe Right) */}
      <div
        ref={leftIndicatorRef}
        aria-hidden="true"
        data-ready="false"
        className="lw-swipe-pill pointer-events-none fixed left-3 top-1/2 z-50 flex items-center gap-1.5 rounded-full border border-slate-200/90 bg-white/95 px-3 py-2 text-xs font-bold text-slate-700 shadow-lg backdrop-blur-md opacity-0"
        style={{ transform: 'translate3d(0, -50%, 0) scale(0.8)' }}
      >
        <ChevronLeft className="h-4 w-4 shrink-0" />
        <span ref={leftLabelRef} className="max-w-[96px] truncate" />
      </div>

      {/* Next Tab Indicator Pill (Swipe Left) */}
      <div
        ref={rightIndicatorRef}
        aria-hidden="true"
        data-ready="false"
        className="lw-swipe-pill pointer-events-none fixed right-3 top-1/2 z-50 flex items-center gap-1.5 rounded-full border border-slate-200/90 bg-white/95 px-3 py-2 text-xs font-bold text-slate-700 shadow-lg backdrop-blur-md opacity-0"
        style={{ transform: 'translate3d(0, -50%, 0) scale(0.8)' }}
      >
        <span ref={rightLabelRef} className="max-w-[96px] truncate" />
        <ChevronRight className="h-4 w-4 shrink-0" />
      </div>

      {/* Animated Page Container */}
      <div ref={containerRef} className="min-h-dvh">
        {children}
      </div>
    </div>
  );
}
