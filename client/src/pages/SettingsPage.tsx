import { FormEvent, useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Bell, BellRing, Briefcase, Camera, ChevronDown, ChevronRight, Copy, Download, Eye, EyeOff, Lock, Save, Share2, Trash2, User } from 'lucide-react';
import { api, downloadWithAuth } from '../lib/api';
import { COUNTRY_CODES } from '../lib/countryCodes';
import { shareApplication } from '../lib/share';
import { ProfilePhotoCropModal } from '../components/ProfilePhotoCropModal';
import { useAuthStore } from '../store/authStore';
import { useNavigate } from 'react-router-dom';
import {
  enableDevicePushNotifications,
  getDevicePushInfo,
  getNativeAndroidSettingsStatus,
  NativeAndroidSettingsStatus,
  openNativeFullScreenIntentSettings,
  requestNativeBatteryOptimizationExemption,
  showOsNotification,
  unregisterDevicePushOnLogout,
} from '../lib/pushNotifications';
import { previewAlarmSound, setSavedAlarmSound } from '../lib/alarmAudio';

export function SettingsPage() {
  const queryClient = useQueryClient();
  const [openSection, setOpenSection] = useState<'notifications' | 'alarms' | 'account' | 'business' | 'privacy' | null>('notifications');
  const toggleSection = (key: 'notifications' | 'alarms' | 'account' | 'business' | 'privacy') => {
    setMsg('');
    setErrorMsg('');
    setOpenSection((prev) => (prev === key ? null : key));
  };
  const [msg, setMsg] = useState('');
  const [nativeStatus, setNativeStatus] = useState<NativeAndroidSettingsStatus>({
    available: false,
    canUseFullScreenIntent: true,
    isIgnoringBatteryOptimizations: true,
    sdkInt: 0,
  });

  useEffect(() => {
    void getNativeAndroidSettingsStatus().then(setNativeStatus);
  }, []);
  const logout = useAuthStore((s) => s.logout);
  const navigate = useNavigate();

  const { data, refetch } = useQuery({
    queryKey: ['settings'],
    queryFn: () => api<any>('/settings'),
  });

  const [account, setAccount] = useState({ full_name: '', username: '', user_code: '', mobile: '', designation: '', bio: '', avatar_url: '', password: '' });
  const [countryCode, setCountryCode] = useState('+91');
  const [cropFile, setCropFile] = useState<File | null>(null);
  const [showNewPass, setShowNewPass] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [notif, setNotif] = useState({ notification_email: true, notification_push: true, notification_browser: true, followup_reminders: true });
  const [alarm, setAlarm] = useState({ alarm_sound: 'chime', default_snooze_minutes: 10, max_snooze_count: 5, unlimited_snooze: false, quiet_hours_start: '', quiet_hours_end: '' });
  const [biz, setBiz] = useState({ business_name: '', business_category: '', website: '', services_offered: '', address: '', gstin: '', currency: 'INR', default_payment_terms: 'Net 15 Days', quotation_prefix: 'QT', invoice_prefix: 'INV', terms_and_conditions: '' });
  const [privacy, setPrivacy] = useState({ is_public: true, qr_visible: true, show_phone: false, show_email: true, show_website: true, show_services: true });

  useEffect(() => {
    if (!data) return;
    if (data.user) {
      setAccount((a) => ({
        ...a,
        full_name: data.user.full_name || '',
        username: data.user.username || '',
        user_code: data.user.user_code || '',
        mobile: data.user.mobile || '',
        designation: data.userProfile?.designation || '',
        bio: data.userProfile?.bio || '',
        avatar_url: data.userProfile?.avatar_url || '',
      }));
    }
    if (data.userProfile) {
      setNotif({
        notification_email: Boolean(data.userProfile.notification_email),
        notification_push: Boolean(data.userProfile.notification_push),
        notification_browser: Boolean(data.userProfile.notification_browser),
        followup_reminders: Boolean(data.userProfile.followup_reminders),
      });
      setAlarm({
        alarm_sound: data.userProfile.alarm_sound || 'chime',
        default_snooze_minutes: Number(data.userProfile.default_snooze_minutes || 10),
        max_snooze_count: Number(data.userProfile.max_snooze_count || 5),
        unlimited_snooze: Boolean(data.userProfile.unlimited_snooze),
        quiet_hours_start: data.userProfile.quiet_hours_start || '',
        quiet_hours_end: data.userProfile.quiet_hours_end || '',
      });
    }
    if (data.businessProfile) {
      setBiz({
        business_name: data.businessProfile.business_name || '',
        business_category: data.businessProfile.business_category || '',
        website: data.businessProfile.website || '',
        services_offered: data.businessProfile.services_offered || '',
        address: data.businessProfile.address || '',
        gstin: data.businessProfile.gstin || '',
        currency: data.businessProfile.currency || 'INR',
        default_payment_terms: data.businessProfile.default_payment_terms || 'Net 15 Days',
        quotation_prefix: data.businessProfile.quotation_prefix || 'QT',
        invoice_prefix: data.businessProfile.invoice_prefix || 'INV',
        terms_and_conditions: data.businessProfile.terms_and_conditions || '',
      });
    }
    if (data.publicProfile) {
      setPrivacy({
        is_public: Boolean(data.publicProfile.is_public),
        qr_visible: Boolean(data.publicProfile.qr_visible),
        show_phone: Boolean(data.publicProfile.show_phone),
        show_email: Boolean(data.publicProfile.show_email),
        show_website: Boolean(data.publicProfile.show_website),
        show_services: Boolean(data.publicProfile.show_services),
      });
    }
  }, [data]);

  const saveSection = async (e: FormEvent, path: string, body: any) => {
    e.preventDefault();
    setMsg('');
    setErrorMsg('');
    try {
      await api(`/settings/${path}`, { method: 'PUT', body: JSON.stringify(body) });
      await refetch();
      if (path === 'account') {
        const currentUser = useAuthStore.getState().user;
        if (currentUser) {
          useAuthStore.getState().setUser({
            ...currentUser,
            full_name: body.full_name || currentUser.full_name,
            username: body.username || currentUser.username,
            avatar_url: body.avatar_url !== undefined ? body.avatar_url : currentUser.avatar_url,
          });
        }
      }
      if (path === 'alarms' && body?.alarm_sound) {
        setSavedAlarmSound(body.alarm_sound);
      }
      setMsg('Settings saved successfully!');
    } catch (err: any) {
      setErrorMsg(err.message || 'Failed to save settings');
    }
  };

  const handleAvatarUpload = (file: File) => {
    setErrorMsg('');
    setMsg('');
    setCropFile(file);
  };

  const handleEnablePush = async () => {
    setMsg('');
    setErrorMsg('');
    const result = await enableDevicePushNotifications();
    if (result.ok) {
      setNotif((n) => ({ ...n, notification_push: true, notification_browser: true }));
      setMsg(result.message);
      await refetch();
    } else {
      setErrorMsg(result.message);
    }
  };

  const handleTestPush = async () => {
    setMsg('');
    setErrorMsg('');
    try {
      await api('/settings/push-test', { method: 'POST' });
      await showOsNotification('Lead Note Test Notification', 'Push notifications are working on your device!', '/settings');
      setMsg('Test push notification sent!');
    } catch (err: any) {
      setErrorMsg(err.message || 'Could not send test notification');
    }
  };

  const pushInfo = getDevicePushInfo();

  const handleDeleteAccount = async () => {
    if (!confirm('Permanently delete your account and all data? This cannot be undone.')) return;
    await unregisterDevicePushOnLogout().catch(() => {});
    await api('/settings/account', { method: 'DELETE' });
    queryClient.clear();
    logout();
    navigate('/');
  };

  return (
    <div className="max-w-4xl mx-auto space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => navigate(-1)}
            className="p-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 cursor-pointer"
            aria-label="Go back"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>
          <div>
            <h1 className="text-2xl font-bold text-slate-900">Settings</h1>
            <p className="text-sm text-slate-500">Manage account, notifications, smart alarms, business & privacy</p>
          </div>
        </div>
        <button
          type="button"
          onClick={async () => {
            const res = await shareApplication();
            setMsg(res === 'copied' ? 'App invite link copied to clipboard!' : 'Thanks for sharing Lead Note!');
          }}
          className="px-4 py-2 rounded-xl bg-blue-50 hover:bg-blue-100 text-blue-700 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
        >
          <Share2 className="h-4 w-4" /> Share App
        </button>
      </div>

      {msg && <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm font-semibold">{msg}</div>}
      {errorMsg && <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-sm font-semibold">{errorMsg}</div>}

      <div className="space-y-3">
        {/* 1. Notification Settings */}
        <div className="card overflow-hidden">
          <button
            type="button"
            onClick={() => toggleSection('notifications')}
            className="w-full p-4 sm:p-5 flex items-center justify-between gap-3 text-left hover:bg-slate-50 transition cursor-pointer"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="h-10 w-10 rounded-xl bg-blue-50 text-blue-700 flex items-center justify-center shrink-0">
                <Bell className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <p className="font-bold text-sm text-slate-900">Notification Settings</p>
                <p className="text-xs text-slate-500 truncate">Push alerts, email, browser & follow-up reminders</p>
              </div>
            </div>
            {openSection === 'notifications' ? <ChevronDown className="h-4 w-4 text-slate-400 shrink-0" /> : <ChevronRight className="h-4 w-4 text-slate-400 shrink-0" />}
          </button>
          {openSection === 'notifications' && (
            <div className="px-4 sm:px-5 pb-5 pt-2 border-t border-slate-100 space-y-4">
              <div className="p-4 rounded-xl border border-blue-100 bg-blue-50/40 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                      <BellRing className="h-4 w-4 text-blue-700" /> Device Push Notifications ({pushInfo.platform})
                    </h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Works on Android, iPhone (Home Screen PWA), Mac, and Windows. Status:{' '}
                      <strong className={pushInfo.permission === 'granted' ? 'text-emerald-700' : 'text-red-600'}>
                        {pushInfo.permission === 'granted' ? 'Enabled' : pushInfo.permission}
                      </strong>
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={handleEnablePush}
                      className="btn-primary px-4 py-2 text-xs cursor-pointer"
                    >
                      Enable Push on This Device
                    </button>
                    <button
                      type="button"
                      onClick={handleTestPush}
                      className="px-4 py-2 rounded-xl border border-slate-200 hover:border-blue-300 text-xs font-semibold text-slate-700 bg-white cursor-pointer"
                    >
                      Send Test Push
                    </button>
                  </div>
                </div>
                {pushInfo.isIOS && !pushInfo.isStandalone && (
                  <p className="text-xs text-blue-800 bg-blue-50 border border-blue-200 rounded-xl p-3">
                    iPhone/iPad tip: Tap the <strong>Share</strong> icon in Safari and select <strong>Add to Home Screen</strong>, then open Lead Note from your Home Screen to receive push notifications.
                  </p>
                )}
                {nativeStatus.available && (
                  <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
                    <div className="text-xs text-slate-600">
                      <span>Full-Screen Calls/Alarms: </span>
                      <strong className={nativeStatus.canUseFullScreenIntent ? 'text-emerald-700' : 'text-amber-700'}>
                        {nativeStatus.canUseFullScreenIntent ? 'Allowed' : 'Needs Permission'}
                      </strong>
                      <span className="mx-2 text-slate-300">|</span>
                      <span>Battery Optimization: </span>
                      <strong className={nativeStatus.isIgnoringBatteryOptimizations ? 'text-emerald-700' : 'text-amber-700'}>
                        {nativeStatus.isIgnoringBatteryOptimizations ? 'Unrestricted' : 'Optimized'}
                      </strong>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => void openNativeFullScreenIntentSettings()}
                        className="px-3 py-1.5 rounded-lg border border-slate-200 hover:border-blue-300 text-[11px] font-semibold text-slate-700 bg-white cursor-pointer"
                      >
                        Full-Screen Intent Settings
                      </button>
                      <button
                        type="button"
                        onClick={() => void requestNativeBatteryOptimizationExemption()}
                        className="px-3 py-1.5 rounded-lg border border-slate-200 hover:border-blue-300 text-[11px] font-semibold text-slate-700 bg-white cursor-pointer"
                      >
                        Battery Optimization Settings
                      </button>
                    </div>
                  </div>
                )}
              </div>

              <form onSubmit={(e) => saveSection(e, 'notifications', notif)} className="space-y-3">
                {[
                  { key: 'notification_email', label: 'Email Notifications' },
                  { key: 'notification_push', label: 'Push Notifications (Android, iPhone, Mac, Windows)' },
                  { key: 'notification_browser', label: 'Browser Alarm Notifications' },
                  { key: 'followup_reminders', label: 'Follow-up Reminders' },
                ].map((item) => (
                  <label key={item.key} className="flex items-center justify-between p-3 rounded-xl border border-slate-200 cursor-pointer">
                    <span className="text-sm font-medium">{item.label}</span>
                    <input
                      type="checkbox"
                      checked={(notif as any)[item.key]}
                      onChange={(e) => setNotif({ ...notif, [item.key]: e.target.checked })}
                      className="h-4 w-4 accent-blue-700"
                    />
                  </label>
                ))}
                <button type="submit" className="btn-primary px-5 py-2.5 text-sm inline-flex items-center gap-1.5 cursor-pointer">
                  <Save className="h-4 w-4" /> Save Notifications
                </button>
              </form>
            </div>
          )}
        </div>

        {/* 2. Alarm Settings */}
        <div className="card overflow-hidden">
          <button
            type="button"
            onClick={() => toggleSection('alarms')}
            className="w-full p-4 sm:p-5 flex items-center justify-between gap-3 text-left hover:bg-slate-50 transition cursor-pointer"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="h-10 w-10 rounded-xl bg-amber-50 text-amber-700 flex items-center justify-center shrink-0">
                <BellRing className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <p className="font-bold text-sm text-slate-900">Alarm Settings</p>
                <p className="text-xs text-slate-500 truncate">Ringtone sound, snooze duration & max snooze count</p>
              </div>
            </div>
            {openSection === 'alarms' ? <ChevronDown className="h-4 w-4 text-slate-400 shrink-0" /> : <ChevronRight className="h-4 w-4 text-slate-400 shrink-0" />}
          </button>
          {openSection === 'alarms' && (
            <form onSubmit={(e) => saveSection(e, 'alarms', alarm)} className="px-4 sm:px-5 pb-5 pt-3 border-t border-slate-100 space-y-4">
              <div className="grid sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-semibold mb-1">Clock / Alarm Ringtone</label>
                  <div className="flex items-center gap-2">
                    <select
                      value={alarm.alarm_sound}
                      onChange={(e) => {
                        const val = e.target.value;
                        setAlarm({ ...alarm, alarm_sound: val });
                        setSavedAlarmSound(val);
                      }}
                      className="input-field flex-1"
                    >
                      <option value="chime">Crisp Chime</option>
                      <option value="bell">Classic Bell</option>
                      <option value="pulse">Digital Pulse</option>
                      <option value="wakeup">Morning Wakeup</option>
                      <option value="siren">Urgent Ring</option>
                    </select>
                    <button
                      type="button"
                      onClick={() => previewAlarmSound(alarm.alarm_sound)}
                      className="px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold shrink-0 cursor-pointer hover:bg-slate-50"
                    >
                      Preview
                    </button>
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Default Snooze (Mins)</label>
                  <select value={alarm.default_snooze_minutes} onChange={(e) => setAlarm({ ...alarm, default_snooze_minutes: Number(e.target.value) })} className="input-field">
                    <option value={5}>5 Minutes</option>
                    <option value={10}>10 Minutes</option>
                    <option value={15}>15 Minutes</option>
                    <option value={20}>20 Minutes</option>
                    <option value={30}>30 Minutes</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Max Snooze Count</label>
                  <input type="number" min={1} max={20} value={alarm.max_snooze_count} onChange={(e) => setAlarm({ ...alarm, max_snooze_count: Number(e.target.value) })} className="input-field" />
                </div>
              </div>
              <label className="flex items-center gap-2 text-sm font-medium cursor-pointer">
                <input type="checkbox" checked={alarm.unlimited_snooze} onChange={(e) => setAlarm({ ...alarm, unlimited_snooze: e.target.checked })} className="h-4 w-4 accent-blue-700" />
                Allow Unlimited Snooze Until Dismissed
              </label>
              <button type="submit" className="btn-primary px-5 py-2.5 text-sm inline-flex items-center gap-1.5 cursor-pointer">
                <Save className="h-4 w-4" /> Save Alarm Settings
              </button>
            </form>
          )}
        </div>

        {/* 3. Account & Security Settings */}
        <div className="card overflow-hidden">
          <button
            type="button"
            onClick={() => toggleSection('account')}
            className="w-full p-4 sm:p-5 flex items-center justify-between gap-3 text-left hover:bg-slate-50 transition cursor-pointer"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="h-10 w-10 rounded-xl bg-indigo-50 text-indigo-700 flex items-center justify-center shrink-0">
                <User className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <p className="font-bold text-sm text-slate-900">Account & Password</p>
                <p className="text-xs text-slate-500 truncate">Update name, username, mobile, photo & password</p>
              </div>
            </div>
            {openSection === 'account' ? <ChevronDown className="h-4 w-4 text-slate-400 shrink-0" /> : <ChevronRight className="h-4 w-4 text-slate-400 shrink-0" />}
          </button>
          {openSection === 'account' && (
            <form onSubmit={(e) => saveSection(e, 'account', account)} className="px-4 sm:px-5 pb-5 pt-3 border-t border-slate-100 space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-100">
                <div className="flex items-center gap-4">
                  <div className="relative h-16 w-16 rounded-full bg-blue-50 text-blue-800 flex items-center justify-center font-bold text-xl overflow-hidden border border-slate-200 shrink-0">
                    {account.avatar_url ? (
                      <img src={account.avatar_url} alt="Profile" className="h-full w-full object-cover" />
                    ) : (
                      account.full_name?.charAt(0)?.toUpperCase() || 'U'
                    )}
                  </div>
                  <div>
                    <h2 className="font-bold text-base text-slate-900 leading-tight">{account.full_name || 'Your Account'}</h2>
                    <p className="text-xs font-semibold text-blue-700">@{account.username || 'username'}</p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <label className="px-3.5 py-2 rounded-xl bg-blue-50 hover:bg-blue-100 text-blue-800 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer">
                    <Camera className="h-3.5 w-3.5" /> Change Photo
                    <input type="file" accept="image/*" className="hidden" onChange={(e) => e.target.files?.[0] && void handleAvatarUpload(e.target.files[0])} />
                  </label>
                  {account.user_code && (
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard.writeText(account.user_code);
                        setMsg(`Copied User ID: ${account.user_code}`);
                      }}
                      className="px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      ID: {account.user_code} <Copy className="h-3 w-3" />
                    </button>
                  )}
                </div>
              </div>

              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold mb-1">Full Name</label>
                  <input value={account.full_name} onChange={(e) => setAccount({ ...account, full_name: e.target.value })} className="input-field" />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Unique Username</label>
                  <div className="relative">
                    <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 text-sm font-semibold pointer-events-none">@</span>
                    <input
                      value={account.username}
                      onChange={(e) => setAccount({ ...account, username: e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, '') })}
                      className="input-field pl-8"
                      placeholder="your_username"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Mobile</label>
                  <div className="flex gap-2">
                    <select
                      value={countryCode}
                      onChange={(e) => setCountryCode(e.target.value)}
                      className="input-field w-24 shrink-0 text-xs font-semibold"
                      aria-label="Country Code"
                    >
                      {COUNTRY_CODES.map((c) => (
                        <option key={c.code} value={c.code}>{c.label}</option>
                      ))}
                    </select>
                    <input value={account.mobile} onChange={(e) => setAccount({ ...account, mobile: e.target.value })} className="input-field flex-1" />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Designation</label>
                  <input value={account.designation} onChange={(e) => setAccount({ ...account, designation: e.target.value })} className="input-field" />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold mb-1">Bio</label>
                  <textarea rows={2} value={account.bio} onChange={(e) => setAccount({ ...account, bio: e.target.value })} className="input-field" placeholder="Tell people what you do..." />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold mb-1">New Password (Optional)</label>
                  <div className="relative">
                    <input
                      type={showNewPass ? 'text' : 'password'}
                      value={account.password}
                      onChange={(e) => setAccount({ ...account, password: e.target.value })}
                      className="input-field pr-10"
                      placeholder="Leave blank to keep current"
                    />
                    <button
                      type="button"
                      onClick={() => setShowNewPass(!showNewPass)}
                      className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                      aria-label="Toggle password visibility"
                    >
                      {showNewPass ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>
              </div>
              <button type="submit" className="btn-primary px-5 py-2.5 text-sm inline-flex items-center gap-1.5 cursor-pointer">
                <Save className="h-4 w-4" /> Save Account
              </button>
            </form>
          )}
        </div>

        {/* 4. Business & Billing Settings */}
        <div className="card overflow-hidden">
          <button
            type="button"
            onClick={() => toggleSection('business')}
            className="w-full p-4 sm:p-5 flex items-center justify-between gap-3 text-left hover:bg-slate-50 transition cursor-pointer"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="h-10 w-10 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
                <Briefcase className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <p className="font-bold text-sm text-slate-900">Business & Billing Settings</p>
                <p className="text-xs text-slate-500 truncate">Company name, GSTIN, quotation & invoice prefixes</p>
              </div>
            </div>
            {openSection === 'business' ? <ChevronDown className="h-4 w-4 text-slate-400 shrink-0" /> : <ChevronRight className="h-4 w-4 text-slate-400 shrink-0" />}
          </button>
          {openSection === 'business' && (
            <form onSubmit={(e) => saveSection(e, 'business', biz)} className="px-4 sm:px-5 pb-5 pt-3 border-t border-slate-100 space-y-4">
              <div className="grid sm:grid-cols-2 gap-4">
                <input value={biz.business_name} onChange={(e) => setBiz({ ...biz, business_name: e.target.value })} className="input-field" placeholder="Business Name" />
                <input value={biz.gstin} onChange={(e) => setBiz({ ...biz, gstin: e.target.value })} className="input-field" placeholder="GSTIN" />
                <input value={biz.website} onChange={(e) => setBiz({ ...biz, website: e.target.value })} className="input-field" placeholder="Website" />
                <input value={biz.currency} onChange={(e) => setBiz({ ...biz, currency: e.target.value })} className="input-field" placeholder="Currency (INR)" />
                <input value={biz.quotation_prefix} onChange={(e) => setBiz({ ...biz, quotation_prefix: e.target.value })} className="input-field" placeholder="Quotation Prefix (QT)" />
                <input value={biz.invoice_prefix} onChange={(e) => setBiz({ ...biz, invoice_prefix: e.target.value })} className="input-field" placeholder="Invoice Prefix (INV)" />
              </div>
              <textarea rows={2} value={biz.address} onChange={(e) => setBiz({ ...biz, address: e.target.value })} className="input-field" placeholder="Business Billing Address" />
              <textarea rows={2} value={biz.terms_and_conditions} onChange={(e) => setBiz({ ...biz, terms_and_conditions: e.target.value })} className="input-field" placeholder="Default Quotation Terms & Conditions" />
              <button type="submit" className="btn-primary px-5 py-2.5 text-sm inline-flex items-center gap-1.5 cursor-pointer">
                <Save className="h-4 w-4" /> Save Business Settings
              </button>
            </form>
          )}
        </div>

        {/* 5. Privacy & Data Settings */}
        <div className="card overflow-hidden">
          <button
            type="button"
            onClick={() => toggleSection('privacy')}
            className="w-full p-4 sm:p-5 flex items-center justify-between gap-3 text-left hover:bg-slate-50 transition cursor-pointer"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="h-10 w-10 rounded-xl bg-slate-100 text-slate-700 flex items-center justify-center shrink-0">
                <Lock className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <p className="font-bold text-sm text-slate-900">Privacy, QR & Data</p>
                <p className="text-xs text-slate-500 truncate">Public profile visibility, data export & account deletion</p>
              </div>
            </div>
            {openSection === 'privacy' ? <ChevronDown className="h-4 w-4 text-slate-400 shrink-0" /> : <ChevronRight className="h-4 w-4 text-slate-400 shrink-0" />}
          </button>
          {openSection === 'privacy' && (
            <div className="px-4 sm:px-5 pb-5 pt-3 border-t border-slate-100 space-y-4">
              <form onSubmit={(e) => saveSection(e, 'privacy', privacy)} className="space-y-3">
                {[
                  { key: 'is_public', label: 'Enable Public Networking Profile' },
                  { key: 'qr_visible', label: 'Allow QR Code Scanning' },
                  { key: 'show_phone', label: 'Show Phone Number on Public QR Profile' },
                  { key: 'show_email', label: 'Show Email Address on Public QR Profile' },
                  { key: 'show_website', label: 'Show Website on Public QR Profile' },
                  { key: 'show_services', label: 'Show Services Offered on Public QR Profile' },
                ].map((item) => (
                  <label key={item.key} className="flex items-center justify-between p-3 rounded-xl border border-slate-200 cursor-pointer">
                    <span className="text-sm font-medium">{item.label}</span>
                    <input
                      type="checkbox"
                      checked={(privacy as any)[item.key]}
                      onChange={(e) => setPrivacy({ ...privacy, [item.key]: e.target.checked })}
                      className="h-4 w-4 accent-blue-700"
                    />
                  </label>
                ))}
                <button type="submit" className="btn-primary px-5 py-2.5 text-sm inline-flex items-center gap-1.5 cursor-pointer">
                  <Save className="h-4 w-4" /> Save Privacy
                </button>
              </form>

              <div className="pt-3 border-t border-slate-100 flex flex-col sm:flex-row items-center justify-between gap-3">
                <button type="button" onClick={() => void downloadWithAuth('/settings/export-data', 'linkwell-data-export.json')} className="w-full sm:w-auto text-center px-4 py-2.5 rounded-xl border border-slate-300 hover:bg-slate-50 text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer">
                  <Download className="h-4 w-4" /> Export All My Data (JSON)
                </button>
                <button type="button" onClick={handleDeleteAccount} className="w-full sm:w-auto px-4 py-2.5 rounded-xl bg-red-50 text-red-700 text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer">
                  <Trash2 className="h-4 w-4" /> Delete Account Permanently
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
      <ProfilePhotoCropModal
        open={Boolean(cropFile)}
        file={cropFile}
        onCancel={() => setCropFile(null)}
        onApply={(dataUrl) => {
          setAccount((a) => ({ ...a, avatar_url: dataUrl }));
          setCropFile(null);
          setMsg('Photo resized & ready â€” click "Save Account" to save your changes.');
        }}
      />
    </div>
  );
}
