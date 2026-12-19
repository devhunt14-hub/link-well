import { create } from 'zustand';
import { setToken } from '../lib/api';

export interface User {
  id: string;
  full_name: string;
  email: string;
  username?: string | null;
  user_code?: string | null;
  avatar_url?: string | null;
  role: 'user' | 'admin';
  is_verified: number;
  onboarding_completed: number;
}

export interface AlarmPayload {
  alarmId: string;
  meetingId: string;
  reminderId: string;
  title: string;
  contactName: string;
  businessName?: string | null;
  contactPhone?: string | null;
  contactEmail?: string | null;
  purpose: string;
  meetingDate: string;
  meetingTime: string;
  meetingType?: string;
  notes?: string;
  label?: string | null;
  location: string;
  snoozeCount: number;
  defaultSnoozeMinutes: number;
  maxSnoozeCount: number;
  unlimitedSnooze: boolean;
  alarmSound: string;
  triggeredAt: string;
}

interface AuthState {
  user: User | null;
  token: string | null;
  isConnected: boolean;
  activeAlarms: AlarmPayload[];
  setAuth: (user: User, token: string) => void;
  setUser: (user: User | null) => void;
  logout: () => void;
  setConnected: (val: boolean) => void;
  pushAlarm: (alarm: AlarmPayload) => void;
  removeAlarm: (alarmId: string) => void;
  setAlarms: (alarms: AlarmPayload[]) => void;
}

const USER_STORAGE_KEY = 'linkwell_user';

function readStoredUser(): User | null {
  try {
    const raw = localStorage.getItem(USER_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as User) : null;
  } catch {
    return null;
  }
}

function writeStoredUser(user: User | null) {
  try {
    if (user) {
      localStorage.setItem(USER_STORAGE_KEY, JSON.stringify(user));
    } else {
      localStorage.removeItem(USER_STORAGE_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

export const useAuthStore = create<AuthState>((set) => ({
  user: readStoredUser(),
  token: localStorage.getItem('linkwell_token'),
  isConnected: false,
  activeAlarms: [],
  setAuth: (user, token) => {
    setToken(token);
    writeStoredUser(user);
    set({ user, token });
  },
  setUser: (user) => {
    writeStoredUser(user);
    set({ user });
  },
  logout: () => {
    setToken(null);
    writeStoredUser(null);
    set({ user: null, token: null, activeAlarms: [] });
  },
  setConnected: (isConnected) => set({ isConnected }),
  pushAlarm: (alarm) =>
    set((state) => ({
      activeAlarms: state.activeAlarms.some((a) => a.alarmId === alarm.alarmId)
        ? state.activeAlarms
        : [alarm, ...state.activeAlarms],
    })),
  removeAlarm: (alarmId) =>
    set((state) => ({
      activeAlarms: state.activeAlarms.filter((a) => a.alarmId !== alarmId),
    })),
  setAlarms: (activeAlarms) => set({ activeAlarms }),
}));
