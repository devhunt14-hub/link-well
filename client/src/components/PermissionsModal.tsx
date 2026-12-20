import { useEffect, useState } from 'react';
import { Bell, BatteryCharging, Camera, CheckCircle2, Maximize2, Mic, ShieldCheck, X } from 'lucide-react';
import {
  enableDevicePushNotifications,
  getNativeAndroidSettingsStatus,
  isCapacitorNative,
  NativeAndroidSettingsStatus,
  openNativeFullScreenIntentSettings,
  requestNativeBatteryOptimizationExemption,
} from '../lib/pushNotifications';
import { unlockAudioContext } from '../lib/alarmAudio';

type PermStatus = 'prompt' | 'granted' | 'denied' | 'unsupported';

export function openPermissionsPopup() {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('linkwell:open-permissions'));
  }
}

export function PermissionsModal({ onNotificationGranted }: { onNotificationGranted?: (perm: string) => void }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');
  const [notifStatus, setNotifStatus] = useState<PermStatus>('prompt');
  const [micStatus, setMicStatus] = useState<PermStatus>('prompt');
  const [camStatus, setCamStatus] = useState<PermStatus>('prompt');
  const [nativeStatus, setNativeStatus] = useState<NativeAndroidSettingsStatus>({
    available: false,
    canUseFullScreenIntent: true,
    isIgnoringBatteryOptimizations: true,
    sdkInt: 0,
  });

  const checkStatuses = async () => {
    let nPerm: PermStatus =
      typeof window !== 'undefined' && 'Notification' in window
        ? Notification.permission === 'default'
          ? 'prompt'
          : (Notification.permission as PermStatus)
        : 'unsupported';

    if (isCapacitorNative()) {
      const pushPlugin = (window as any).Capacitor?.Plugins?.PushNotifications;
      if (pushPlugin && typeof pushPlugin.checkPermissions === 'function') {
        try {
          const res = await pushPlugin.checkPermissions();
          if (res?.receive === 'granted') nPerm = 'granted';
          else if (res?.receive === 'denied') nPerm = 'denied';
          else nPerm = 'prompt';
        } catch {
          // ignore
        }
      }
      const ns = await getNativeAndroidSettingsStatus();
      setNativeStatus(ns);
    }
    setNotifStatus(nPerm);

    let mPerm: PermStatus = 'prompt';
    let cPerm: PermStatus = 'prompt';
    if (typeof navigator !== 'undefined' && navigator.permissions?.query) {
      try {
        const mic = await navigator.permissions.query({ name: 'microphone' as PermissionName });
        mPerm = mic.state as PermStatus;
      } catch {
        // unsupported
      }
      try {
        const cam = await navigator.permissions.query({ name: 'camera' as PermissionName });
        cPerm = cam.state as PermStatus;
      } catch {
        // unsupported
      }
    }
    setMicStatus(mPerm);
    setCamStatus(cPerm);
    return { nPerm, mPerm, cPerm };
  };

  useEffect(() => {
    const onOpen = () => {
      void checkStatuses();
      setOpen(true);
    };
    window.addEventListener('linkwell:open-permissions', onOpen);

    let dismissed = false;
    try {
      dismissed = Boolean(localStorage.getItem('linkwell_perms_prompted'));
    } catch {
      dismissed = false;
    }

    if (!dismissed) {
      void checkStatuses().then(({ nPerm, mPerm, cPerm }) => {
        if (nPerm === 'prompt' || mPerm === 'prompt' || cPerm === 'prompt') {
          setOpen(true);
        }
      });
    }

    return () => window.removeEventListener('linkwell:open-permissions', onOpen);
  }, []);

  if (!open) return null;

  const markDone = () => {
    try {
      localStorage.setItem('linkwell_perms_prompted', 'done');
    } catch {
      // ignore
    }
  };

  const handleAllowAll = async () => {
    setBusy(true);
    setStatusMsg('');
    unlockAudioContext();

    // 1. Notifications & Push Popups
    const pushRes = await enableDevicePushNotifications().catch(() => ({ ok: false, message: '' }));
    if (typeof window !== 'undefined' && 'Notification' in window) {
      onNotificationGranted?.(Notification.permission);
    }

    // 2. Microphone & Camera
    if (typeof navigator !== 'undefined' && navigator.mediaDevices?.getUserMedia) {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: true });
        stream.getTracks().forEach((t) => t.stop());
      } catch {
        // Try individually if device lacks camera or user only allows mic
        try {
          const audioStream = await navigator.mediaDevices.getUserMedia({ audio: true });
          audioStream.getTracks().forEach((t) => t.stop());
        } catch {
          // ignore
        }
        try {
          const videoStream = await navigator.mediaDevices.getUserMedia({ video: true });
          videoStream.getTracks().forEach((t) => t.stop());
        } catch {
          // ignore
        }
      }
    }

    const statuses = await checkStatuses();
    setBusy(false);
    markDone();

    if (!pushRes.ok && pushRes.message && statuses.mPerm !== 'granted' && statuses.cPerm !== 'granted') {
      setStatusMsg(pushRes.message);
      return;
    }

    setOpen(false);
  };

  const handleDismiss = () => {
    markDone();
    setOpen(false);
  };

  const badgeFor = (st: PermStatus) => {
    if (st === 'granted') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-[10px] font-bold">
          <CheckCircle2 className="h-3 w-3" /> Allowed
        </span>
      );
    }
    if (st === 'denied') {
      return (
        <span className="px-2 py-0.5 rounded-full bg-red-50 text-red-700 text-[10px] font-bold">
          Blocked
        </span>
      );
    }
    return (
      <span className="px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 text-[10px] font-bold">
        Needed
      </span>
    );
  };

  return (
    <div className="fixed inset-0 z-[150] bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-md rounded-2xl bg-white shadow-2xl border border-slate-200 overflow-hidden animate-fade-up">
        <div className="bg-blue-700 text-white px-5 py-4 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="h-9 w-9 rounded-xl bg-white/15 flex items-center justify-center">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold">Enable App Permissions</h3>
              <p className="text-[11px] text-blue-100">Required for popups, calls, alarms & QR scanner</p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleDismiss}
            className="p-1.5 rounded-lg hover:bg-white/15 text-white cursor-pointer"
            title="Close"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-5 space-y-3">
          <div className="flex items-start justify-between gap-3 p-3 rounded-xl bg-slate-50 border border-slate-100">
            <div className="flex items-start gap-2.5">
              <Bell className="h-4 w-4 text-blue-700 mt-0.5 shrink-0" />
              <div>
                <p className="text-xs font-bold text-slate-900">Notifications & Window Popups</p>
                <p className="text-[11px] text-slate-500">Receive incoming calls, meeting alarms, and messages even when closed</p>
              </div>
            </div>
            {badgeFor(notifStatus)}
          </div>

          <div className="flex items-start justify-between gap-3 p-3 rounded-xl bg-slate-50 border border-slate-100">
            <div className="flex items-start gap-2.5">
              <Mic className="h-4 w-4 text-blue-700 mt-0.5 shrink-0" />
              <div>
                <p className="text-xs font-bold text-slate-900">Microphone</p>
                <p className="text-[11px] text-slate-500">For in-app voice calls and voice messages</p>
              </div>
            </div>
            {badgeFor(micStatus)}
          </div>

          <div className="flex items-start justify-between gap-3 p-3 rounded-xl bg-slate-50 border border-slate-100">
            <div className="flex items-start gap-2.5">
              <Camera className="h-4 w-4 text-blue-700 mt-0.5 shrink-0" />
              <div>
                <p className="text-xs font-bold text-slate-900">Camera</p>
                <p className="text-[11px] text-slate-500">For QR code scanning and visiting card OCR</p>
              </div>
            </div>
            {badgeFor(camStatus)}
          </div>

          {nativeStatus.available && (!nativeStatus.canUseFullScreenIntent || !nativeStatus.isIgnoringBatteryOptimizations) && (
            <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 space-y-2">
              <p className="text-xs font-bold text-amber-900">Android Lock-Screen & Background Reliability</p>
              <div className="flex flex-wrap gap-2">
                {!nativeStatus.canUseFullScreenIntent && (
                  <button
                    type="button"
                    onClick={() => void openNativeFullScreenIntentSettings()}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white border border-amber-300 text-[11px] font-semibold text-amber-900 hover:bg-amber-100 cursor-pointer"
                  >
                    <Maximize2 className="h-3.5 w-3.5" /> Allow Full-Screen Calls & Alarms
                  </button>
                )}
                {!nativeStatus.isIgnoringBatteryOptimizations && (
                  <button
                    type="button"
                    onClick={() => void requestNativeBatteryOptimizationExemption()}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white border border-amber-300 text-[11px] font-semibold text-amber-900 hover:bg-amber-100 cursor-pointer"
                  >
                    <BatteryCharging className="h-3.5 w-3.5" /> Disable Battery Optimization
                  </button>
                )}
              </div>
            </div>
          )}

          {statusMsg && (
            <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 p-2.5 rounded-xl">
              {statusMsg}
            </p>
          )}

          <div className="flex items-center gap-2 pt-2">
            <button
              type="button"
              onClick={handleDismiss}
              className="btn-secondary flex-1 py-2.5 text-xs cursor-pointer"
            >
              Not Now
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleAllowAll()}
              className="btn-primary flex-1 py-2.5 text-xs cursor-pointer disabled:opacity-60"
            >
              {busy ? 'Requesting...' : 'Allow All Permissions'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
