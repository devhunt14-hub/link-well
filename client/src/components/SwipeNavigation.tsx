import { ReactNode, useEffect, useRef } from 'react';
import { useLocation, useNavigate, useNavigationType } from 'react-router-dom';
import { ChevronLeft, ChevronRight } from 'lucide-react';

const EDGE_ZONE_PX = 40;
const LOCK_DISTANCE_PX = 8;
const TRIGGER_DISTANCE_MAX_PX = 115;
const TRIGGER_VELOCITY_PX_MS = 0.45;
const MIN_FLICK_DISTANCE_PX = 42;
const INTERACTIVE_SELECTOR =
  'input, textarea, select, option, [contenteditable="true"], [role="slider"], canvas, [data-no-swipe]';

type EdgeSide = 'left' | 'right';
type GestureLock = 'horizontal' | 'vertical' | null;

interface GestureState {
  active: boolean;
  edge: EdgeSide | null;
  lock: GestureLock;
  startX: number;
  startY: number;
  startTime: number;
  currentDx: number;
  canNavigate: boolean;
}

function getHistoryIdx(): number {
  const idx = window.history.state?.idx;
  return typeof idx === 'number' && Number.isFinite(idx) ? idx : 0;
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
  // Do not navigate away while a modal, drawer, or full-screen overlay is open
  if (target.closest('[role="dialog"], [aria-modal="true"], .fixed.inset-0')) return true;
  if (document.querySelector('[role="dialog"], [aria-modal="true"], [data-swipe-lock="true"]')) return true;
  if (hasHorizontalScrollAncestor(target)) return true;
  return false;
}

export function SwipeNavigation({ children }: { children: ReactNode }) {
  const navigate = useNavigate();
  const location = useLocation();
  const navigationType = useNavigationType();

  const containerRef = useRef<HTMLDivElement | null>(null);
  const backdropRef = useRef<HTMLDivElement | null>(null);
  const leftIndicatorRef = useRef<HTMLDivElement | null>(null);
  const rightIndicatorRef = useRef<HTMLDivElement | null>(null);
  const rafRef = useRef<number | null>(null);
  const navTimeoutRef = useRef<number | null>(null);
  const cleanupTimeoutRef = useRef<number | null>(null);

  // Track browser history bounds so we know if Back / Forward are available
  const maxIdxRef = useRef<number>(getHistoryIdx());
  const currentIdxRef = useRef<number>(getHistoryIdx());
  const pendingSwipeDirRef = useRef<'back' | 'forward' | null>(null);

  const gestureRef = useRef<GestureState>({
    active: false,
    edge: null,
    lock: null,
    startX: 0,
    startY: 0,
    startTime: 0,
    currentDx: 0,
    canNavigate: false,
  });

  // Update history index tracking on every route change and play incoming slide if triggered by swipe
  useEffect(() => {
    const idx = getHistoryIdx();
    currentIdxRef.current = idx;
    if (navigationType === 'PUSH' || navigationType === 'REPLACE') {
      maxIdxRef.current = idx;
    } else {
      maxIdxRef.current = Math.max(maxIdxRef.current, idx);
    }

    const pendingDir = pendingSwipeDirRef.current;
    pendingSwipeDirRef.current = null;
    const el = containerRef.current;
    if (pendingDir && el) {
      const startOffset = pendingDir === 'back' ? '-22%' : '22%';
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
      // Ensure no leftover transform/opacity/willChange breaks layout or hides content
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
    window.scrollTo(0, 0);
  }, [location.key, location.pathname, location.search, navigationType]);

  useEffect(() => {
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
        backdrop.style.transition = animate ? 'opacity 220ms ease' : 'none';
        backdrop.style.opacity = '0';
      }
      for (const pill of [leftPill, rightPill]) {
        if (!pill) continue;
        pill.style.transition = animate
          ? 'transform 200ms cubic-bezier(0.22, 1, 0.36, 1), opacity 180ms ease'
          : 'none';
        pill.style.opacity = '0';
        pill.style.transform = 'translate3d(0, -50%, 0) scale(0.75)';
        pill.dataset.ready = 'false';
      }
    };

    const renderFrame = (dx: number, edge: EdgeSide, canNavigate: boolean) => {
      const el = containerRef.current;
      const backdrop = backdropRef.current;
      const pill = edge === 'left' ? leftIndicatorRef.current : rightIndicatorRef.current;
      if (!el) return;

      const width = window.innerWidth || 375;
      const triggerDist = Math.min(TRIGGER_DISTANCE_MAX_PX, width * 0.28);
      const absDx = Math.abs(dx);
      const progress = Math.min(1, absDx / triggerDist);

      // Apply rubber-band resistance if there is no history in that direction
      const visualDx = canNavigate ? dx : dx * 0.22;

      el.style.transition = 'none';
      el.style.willChange = 'transform';
      el.style.transform = `translate3d(${visualDx}px, 0, 0)`;
      el.style.boxShadow =
        canNavigate && absDx > 4
          ? edge === 'left'
            ? '-10px 0 28px rgba(15, 23, 42, 0.14)'
            : '10px 0 28px rgba(15, 23, 42, 0.14)'
          : '';

      if (backdrop) {
        backdrop.style.transition = 'none';
        backdrop.style.opacity = canNavigate ? String((1 - progress * 0.65) * 0.16) : '0';
      }

      if (pill) {
        const pull = Math.min(44, absDx * 0.42);
        const xOffset = edge === 'left' ? pull - 14 : -(pull - 14);
        const scale = 0.8 + progress * 0.26;
        pill.style.transition = 'none';
        pill.style.opacity = String(Math.min(1, progress * 1.35));
        pill.style.transform = `translate3d(${xOffset}px, -50%, 0) scale(${scale})`;
        pill.dataset.ready = canNavigate && progress >= 1 ? 'true' : 'false';
      }
    };

    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length !== 1) {
        gestureRef.current.active = false;
        return;
      }

      const touch = e.touches[0];
      const width = window.innerWidth || 375;
      let edge: EdgeSide | null = null;
      if (touch.clientX <= EDGE_ZONE_PX) {
        edge = 'left';
      } else if (touch.clientX >= width - EDGE_ZONE_PX) {
        edge = 'right';
      }

      if (!edge) return;
      if (shouldIgnoreTouchStart(e.target as HTMLElement | null)) return;

      const idx = currentIdxRef.current;
      const canBack = idx > 0 || window.history.length > 1;
      const canForward = idx < maxIdxRef.current;
      const canNavigate = edge === 'left' ? canBack : canForward;

      gestureRef.current = {
        active: true,
        edge,
        lock: null,
        startX: touch.clientX,
        startY: touch.clientY,
        startTime: performance.now(),
        currentDx: 0,
        canNavigate,
      };
    };

    const onTouchMove = (e: TouchEvent) => {
      const g = gestureRef.current;
      if (!g.active || !g.edge) return;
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

        const isMovingInward = (g.edge === 'left' && dx > 0) || (g.edge === 'right' && dx < 0);
        if (isMovingInward && Math.abs(dx) > Math.abs(dy) * 1.35) {
          g.lock = 'horizontal';
        } else {
          g.lock = 'vertical';
          g.active = false;
          return;
        }
      }

      if (g.lock === 'horizontal') {
        if (e.cancelable) e.preventDefault();
        const clampedDx = g.edge === 'left' ? Math.max(0, dx) : Math.min(0, dx);
        g.currentDx = clampedDx;

        if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
        rafRef.current = requestAnimationFrame(() => {
          renderFrame(clampedDx, g.edge!, g.canNavigate);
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

      if (cancelled || g.lock !== 'horizontal' || !g.edge) {
        resetVisuals(true);
        return;
      }

      const width = window.innerWidth || 375;
      const triggerDist = Math.min(TRIGGER_DISTANCE_MAX_PX, width * 0.28);
      const absDx = Math.abs(g.currentDx);
      const elapsed = Math.max(1, performance.now() - g.startTime);
      const velocity = absDx / elapsed;

      const shouldTrigger =
        g.canNavigate &&
        (absDx >= triggerDist || (velocity >= TRIGGER_VELOCITY_PX_MS && absDx >= MIN_FLICK_DISTANCE_PX));

      if (!shouldTrigger) {
        resetVisuals(true);
        return;
      }

      const direction = g.edge === 'left' ? 'back' : 'forward';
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
        backdrop.style.transition = 'opacity 180ms ease';
        backdrop.style.opacity = '0';
      }

      if (el) {
        const exitX = direction === 'back' ? '100%' : '-100%';
        el.style.transition = 'transform 190ms cubic-bezier(0.22, 1, 0.36, 1)';
        el.style.transform = `translate3d(${exitX}, 0, 0)`;
      }

      pendingSwipeDirRef.current = direction;
      if (navTimeoutRef.current !== null) window.clearTimeout(navTimeoutRef.current);
      navTimeoutRef.current = window.setTimeout(() => {
        navigate(direction === 'back' ? -1 : 1);
        // Fallback reset in case history stack didn't actually change route
        window.setTimeout(() => {
          if (pendingSwipeDirRef.current === direction) {
            pendingSwipeDirRef.current = null;
            resetVisuals(true);
          }
        }, 120);
      }, 170);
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
    <div className="relative min-h-screen overflow-x-clip">
      {/* Subtle iOS-style edge dim backdrop */}
      <div
        ref={backdropRef}
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-40 bg-slate-900 opacity-0"
      />

      {/* Left-edge Back Indicator Pill */}
      <div
        ref={leftIndicatorRef}
        aria-hidden="true"
        data-ready="false"
        className="lw-swipe-pill pointer-events-none fixed left-2 top-1/2 z-50 flex h-11 w-11 items-center justify-center rounded-full border border-slate-200/80 bg-white/95 text-slate-700 shadow-lg backdrop-blur-md opacity-0"
        style={{ transform: 'translate3d(0, -50%, 0) scale(0.75)' }}
      >
        <ChevronLeft className="h-5 w-5" />
      </div>

      {/* Right-edge Forward Indicator Pill */}
      <div
        ref={rightIndicatorRef}
        aria-hidden="true"
        data-ready="false"
        className="lw-swipe-pill pointer-events-none fixed right-2 top-1/2 z-50 flex h-11 w-11 items-center justify-center rounded-full border border-slate-200/80 bg-white/95 text-slate-700 shadow-lg backdrop-blur-md opacity-0"
        style={{ transform: 'translate3d(0, -50%, 0) scale(0.75)' }}
      >
        <ChevronRight className="h-5 w-5" />
      </div>

      {/* Animated Page Container */}
      <div ref={containerRef} className="min-h-screen">
        {children}
      </div>
    </div>
  );
}
