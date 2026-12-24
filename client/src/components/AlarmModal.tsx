import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { BellRing, Clock, MapPin, MessageCircle, User, XCircle } from 'lucide-react';
import { useAuthStore } from '../store/authStore';
import { api } from '../lib/api';
import { startAlarmSound, stopAlarmSound } from '../lib/alarmAudio';
import { showOsNotification } from '../lib/pushNotifications';
import { getCurrentTimeStr, getTodayDateStr } from '../lib/countryCodes';

const SNOOZE_OPTIONS = [5, 10, 15, 20, 30];

export function AlarmModal() {
  const user = useAuthStore((s) => s.user);
  const activeAlarms = useAuthStore((s) => s.activeAlarms);
  const removeAlarm = useAuthStore((s) => s.removeAlarm);
  const setAlarms = useAuthStore((s) => s.setAlarms);
  const navigate = useNavigate();
  const [selectedSnooze, setSelectedSnooze] = useState(10);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [askNextClock, setAskNextClock] = useState(false);
  const [nextDate, setNextDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [nextTime, setNextTime] = useState('10:00');

  const isAdmin = user?.role === 'admin';
  const current = isAdmin ? undefined : activeAlarms[0];

  useEffect(() => {
    if (current) {
      setSelectedSnooze(current.defaultSnoozeMinutes || 10);
      setAskNextClock(false);
      setError('');
      startAlarmSound(current.alarmSound);
      void showOsNotification(
        current.title || 'Lead Note Alarm',
        `${current.contactName} — ${current.purpose} (${current.meetingDate} ${current.meetingTime})`,
        '/meetings',
        {
          requireInteraction: true,
          renotify: true,
          vibrate: [600, 250, 600, 250, 600],
          tag: `linkwell-alarm-${current.alarmId}`,
        }
      );
    } else {
      stopAlarmSound();
    }
    return () => stopAlarmSound();
  }, [current?.alarmId]);

  if (!current) return null;

  const handleSnooze = async (minutes: number) => {
    setBusy(true);
    setError('');
    try {
      await api(`/alarms/${current.alarmId}/snooze`, {
        method: 'POST',
        body: JSON.stringify({ minutes }),
      });
      stopAlarmSound();
      removeAlarm(current.alarmId);
    } catch (err: any) {
      setError(err.message || 'Could not snooze alarm');
    } finally {
      setBusy(false);
    }
  };

  const handleDismissClick = () => {
    stopAlarmSound();
    const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000);
    setNextDate(tomorrow.toISOString().slice(0, 10));
    setNextTime(current.meetingTime || '10:00');
    setAskNextClock(true);
  };

  const todayStr = getTodayDateStr();
  const nowTimeStr = getCurrentTimeStr();

  const confirmDismiss = async (withNextClock: boolean) => {
    setBusy(true);
    setError('');
    try {
      if (withNextClock) {
        if (!nextDate || nextDate < todayStr || (nextDate === todayStr && nextTime < nowTimeStr)) {
          setError('Please select today or a future date and time.');
          setBusy(false);
          return;
        }
      }
      const nextTriggerAt = withNextClock && nextDate && nextTime
        ? new Date(`${nextDate}T${nextTime}:00`).toISOString()
        : undefined;
      await api(`/alarms/${current.alarmId}/dismiss`, {
        method: 'POST',
        body: JSON.stringify(nextTriggerAt ? { nextTriggerAt } : {}),
      });
      stopAlarmSound();
      setAskNextClock(false);
      setAlarms(activeAlarms.filter((a) => a.alarmId !== current.alarmId && a.meetingId !== current.meetingId));
    } catch (err: any) {
      setError(err.message || 'Could not dismiss alarm');
    } finally {
      setBusy(false);
    }
  };

  const openWhatsApp = () => {
    const phone = (current.contactPhone || '').replace(/\D/g, '');
    const msg = encodeURIComponent(
      `Hi ${current.contactName}, looking forward to our meeting regarding "${current.purpose}" on ${current.meetingDate} at ${current.meetingTime}.`
    );
    window.open(phone ? `https://wa.me/${phone}?text=${msg}` : `https://wa.me/?text=${msg}`, '_blank');
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/70 backdrop-blur-sm p-3 sm:p-4">
      <div className="w-full max-w-md max-h-[90dvh] overflow-y-auto rounded-2xl bg-white shadow-2xl border-2 border-blue-600 animate-in fade-in zoom-in-95 duration-200">
        <div className="bg-blue-700 text-white px-5 py-4 sm:px-6 sm:py-5 flex items-center gap-3">
          <div className="h-11 w-11 sm:h-12 sm:w-12 rounded-2xl bg-white/15 flex items-center justify-center animate-bounce shrink-0">
            <BellRing className="h-6 w-6 sm:h-7 sm:w-7 text-white" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <p className="text-[11px] font-bold uppercase tracking-wider text-blue-200">Smart Meeting Alarm</p>
              {current.label && (
                <span className="px-2 py-0.5 rounded-full bg-white/20 text-white text-[10px] font-semibold">
                  {current.label}
                </span>
              )}
            </div>
            <h2 className="text-base sm:text-lg font-bold break-words">{current.title || 'UPCOMING BUSINESS MEETING'}</h2>
          </div>
        </div>

        <div className="p-4 sm:p-6 space-y-4">
          <div className="rounded-xl bg-blue-50 border border-blue-100 p-3.5 sm:p-4 space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold uppercase text-blue-700">{current.meetingType || 'Meeting'}</span>
              {current.snoozeCount > 0 && (
                <span className="text-xs font-medium px-2 py-0.5 rounded-full bg-amber-100 text-amber-800">
                  Snoozed {current.snoozeCount}x
                </span>
              )}
            </div>
            <p className="text-base sm:text-lg font-bold text-slate-900 break-words">{current.contactName}</p>
            {current.businessName && <p className="text-xs sm:text-sm font-medium text-blue-800 break-words">{current.businessName}</p>}
            {current.contactPhone && <p className="text-xs text-slate-600">📞 {current.contactPhone}</p>}
            {current.contactEmail && <p className="text-xs text-slate-600 break-all">✉️ {current.contactEmail}</p>}
            <p className="text-xs sm:text-sm text-slate-700 pt-1 break-words">
              <span className="font-semibold">Purpose:</span> {current.purpose}
            </p>
            {current.notes && (
              <p className="text-xs text-slate-600 pt-0.5 break-words">
                <span className="font-semibold">Notes:</span> {current.notes}
              </p>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-sm">
            <div className="flex items-center gap-2.5 rounded-xl bg-slate-50 p-3 border border-slate-200 min-w-0">
              <Clock className="h-4 w-4 text-blue-700 shrink-0" />
              <div className="min-w-0">
                <p className="text-xs text-slate-500">Date & Time</p>
                <p className="font-semibold text-slate-900 text-xs sm:text-sm tabular-nums break-words">
                  {current.meetingDate} | {current.meetingTime}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2.5 rounded-xl bg-slate-50 p-3 border border-slate-200 min-w-0">
              <MapPin className="h-4 w-4 text-blue-700 shrink-0" />
              <div className="min-w-0">
                <p className="text-xs text-slate-500">Location</p>
                <p className="font-semibold text-slate-900 text-xs sm:text-sm break-words">{current.location || 'Online / TBD'}</p>
              </div>
            </div>
          </div>

          {error && <p className="text-sm text-red-600 bg-red-50 p-2.5 rounded-xl">{error}</p>}

          <div className="space-y-2">
            <p className="text-xs font-semibold uppercase text-slate-500">Snooze Duration</p>
            <div className="flex flex-wrap gap-2">
              {SNOOZE_OPTIONS.map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setSelectedSnooze(m)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition ${
                    selectedSnooze === m
                      ? 'bg-blue-700 text-white border-blue-700'
                      : 'bg-white text-slate-700 border-slate-200 hover:border-blue-300'
                  }`}
                >
                  {m}m
                </button>
              ))}
            </div>
          </div>

          {askNextClock ? (
            <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 space-y-3">
              <p className="text-xs font-bold uppercase text-slate-700">Set Next Reminder Clock Time?</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <input
                  type="date"
                  min={todayStr}
                  value={nextDate}
                  onChange={(e) => setNextDate(e.target.value)}
                  className="input-field text-xs"
                />
                <input
                  type="time"
                  min={nextDate === todayStr ? nowTimeStr : undefined}
                  value={nextTime}
                  onChange={(e) => setNextTime(e.target.value)}
                  className="input-field text-xs"
                />
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => confirmDismiss(true)}
                  className="flex-1 py-2.5 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-xs font-bold cursor-pointer"
                >
                  Save Next Clock Time
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => confirmDismiss(false)}
                  className="px-4 py-2.5 rounded-xl border border-slate-300 bg-white text-slate-700 text-xs font-semibold cursor-pointer"
                >
                  No, Finish
                </button>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-2.5 pt-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => handleSnooze(selectedSnooze)}
                className="w-full py-3.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-white font-bold text-sm shadow-sm transition cursor-pointer"
              >
                SNOOZE {selectedSnooze} MINUTES
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={handleDismissClick}
                className="w-full py-3.5 rounded-xl bg-blue-700 hover:bg-blue-800 text-white font-bold text-sm flex items-center justify-center gap-2 transition cursor-pointer"
              >
                <XCircle className="h-4 w-4" /> DISMISS ALARM
              </button>
            </div>
          )}

          <div className="grid grid-cols-2 gap-2.5 pt-1">
            <button
              type="button"
              onClick={() => {
                stopAlarmSound();
                navigate('/contacts');
              }}
              className="py-2.5 px-3 rounded-xl border border-slate-200 text-slate-700 hover:bg-slate-50 text-xs font-semibold flex items-center justify-center gap-1.5"
            >
              <User className="h-4 w-4 text-blue-700" /> VIEW CONTACT
            </button>
            <button
              type="button"
              onClick={openWhatsApp}
              className="py-2.5 px-3 rounded-xl border border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 text-xs font-semibold flex items-center justify-center gap-1.5"
            >
              <MessageCircle className="h-4 w-4" /> OPEN WHATSAPP
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
