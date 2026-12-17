import { create } from 'zustand';
import { setToken } from '../lib/api';

export interface User {
  id: string;
  full_name: string;
  email: string;
  username?: string | null;
  user_code?: string | null;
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

export const useAuthStore = create<AuthState>((set) => ({
  user: null,
  token: localStorage.getItem('linkwell_token'),
  isConnected: false,
  activeAlarms: [],
  setAuth: (user, token) => {
    setToken(token);
    set({ user, token });
  },
  setUser: (user) => set({ user }),
  logout: () => {
    setToken(null);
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
