let audioCtx: AudioContext | null = null;
let ringInterval: number | null = null;
let callRingInterval: number | null = null;
let ringbackInterval: number | null = null;
let pendingUnlockCallback: (() => void) | null = null;
let activeAlarmSoundType = 'chime';

const ALARM_PATTERNS: Record<string, { type: OscillatorType; freqs: number[]; step: number; dur: number }> = {
  chime: { type: 'triangle', freqs: [659.25, 880, 1046.5], step: 0.14, dur: 0.55 },
  bell: { type: 'sine', freqs: [987.77, 1318.51, 987.77, 1318.51], step: 0.18, dur: 0.45 },
  pulse: { type: 'square', freqs: [880, 880, 1174.66], step: 0.16, dur: 0.2 },
  wakeup: { type: 'triangle', freqs: [523.25, 659.25, 783.99, 1046.5], step: 0.12, dur: 0.5 },
  siren: { type: 'sawtooth', freqs: [740, 987.77, 740, 987.77], step: 0.2, dur: 0.28 },
};

export function getSavedAlarmSound(): string {
  try {
    return localStorage.getItem('linkwell_alarm_sound') || 'chime';
  } catch {
    return 'chime';
  }
}

export function setSavedAlarmSound(sound: string) {
  try {
    localStorage.setItem('linkwell_alarm_sound', sound);
  } catch {
    // ignore
  }
}

function getOrCreateAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AudioContextClass = window.AudioContext || (window as any).webkitAudioContext;
  if (!AudioContextClass) return null;
  if (!audioCtx || audioCtx.state === 'closed') {
    audioCtx = new AudioContextClass();
  }
  return audioCtx;
}

function playSilentUnlockBuffer(ctx: AudioContext) {
  try {
    const buffer = ctx.createBuffer(1, 1, 22050);
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(ctx.destination);
    source.start(0);
  } catch {
    // ignore
  }
}

export function unlockAudioContext() {
  const ctx = getOrCreateAudioContext();
  if (!ctx) return;
  if (ctx.state === 'suspended') {
    void ctx
      .resume()
      .then(() => {
        playSilentUnlockBuffer(ctx);
        if (pendingUnlockCallback) {
          const cb = pendingUnlockCallback;
          pendingUnlockCallback = null;
          cb();
        }
      })
      .catch(() => {});
  } else if (pendingUnlockCallback) {
    const cb = pendingUnlockCallback;
    pendingUnlockCallback = null;
    cb();
  }
}

// Automatically unlock WebAudio on first user gesture anywhere in the app
if (typeof window !== 'undefined') {
  const onGesture = () => unlockAudioContext();
  window.addEventListener('pointerdown', onGesture, { passive: true });
  window.addEventListener('touchstart', onGesture, { passive: true });
  window.addEventListener('click', onGesture, { passive: true });
  window.addEventListener('keydown', onGesture, { passive: true });
}

async function getReadyAudioContext(onUnlockRetry?: () => void): Promise<AudioContext | null> {
  const ctx = getOrCreateAudioContext();
  if (!ctx) return null;
  if (ctx.state === 'suspended') {
    try {
      await ctx.resume();
    } catch {
      // Autoplay blocked until user interacts
    }
  }
  if (ctx.state !== 'running') {
    if (onUnlockRetry) {
      pendingUnlockCallback = onUnlockRetry;
    }
    return null;
  }
  return ctx;
}

async function playAlarmBurst(soundOverride?: string) {
  try {
    const ctx = await getReadyAudioContext(() => {
      if (ringInterval !== null) void playAlarmBurst(soundOverride);
    });
    if (!ctx) return;

    const pattern = ALARM_PATTERNS[soundOverride || activeAlarmSoundType] || ALARM_PATTERNS.chime;
    const now = ctx.currentTime;
    pattern.freqs.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = pattern.type;
      osc.frequency.setValueAtTime(freq, now + idx * pattern.step);
      gain.gain.setValueAtTime(0.001, now + idx * pattern.step);
      gain.gain.exponentialRampToValueAtTime(0.32, now + idx * pattern.step + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * pattern.step + pattern.dur);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * pattern.step);
      osc.stop(now + idx * pattern.step + pattern.dur + 0.05);
    });
  } catch {
    // Ignore audio errors
  }
}

export function previewAlarmSound(sound: string) {
  unlockAudioContext();
  void playAlarmBurst(sound);
}

export async function playNotificationPopSound() {
  try {
    const ctx = await getReadyAudioContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    [587.33, 880].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.08);
      gain.gain.setValueAtTime(0.001, now + idx * 0.08);
      gain.gain.exponentialRampToValueAtTime(0.18, now + idx * 0.08 + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.08 + 0.16);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.08);
      osc.stop(now + idx * 0.08 + 0.18);
    });
  } catch {
    // Ignore audio errors
  }
}

export function startAlarmSound(sound?: string) {
  stopAlarmSound();
  activeAlarmSoundType = sound || getSavedAlarmSound();
  void playAlarmBurst(activeAlarmSoundType);
  ringInterval = window.setInterval(() => {
    void playAlarmBurst(activeAlarmSoundType);
  }, 2000);
}

export function stopAlarmSound() {
  if (ringInterval !== null) {
    clearInterval(ringInterval);
    ringInterval = null;
  }
}

async function playCallRingPulse() {
  try {
    const ctx = await getReadyAudioContext(() => {
      if (callRingInterval !== null) void playCallRingPulse();
    });
    if (!ctx) return;

    const now = ctx.currentTime;
    // Classic telephone double-ring cadence: 0.38s on, 0.14s off, 0.38s on
    const bursts = [0, 0.52];
    for (const offset of bursts) {
      [440, 480].forEach((freq) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, now + offset);
        gain.gain.setValueAtTime(0.001, now + offset);
        gain.gain.exponentialRampToValueAtTime(0.3, now + offset + 0.03);
        gain.gain.setValueAtTime(0.3, now + offset + 0.33);
        gain.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.38);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + offset);
        osc.stop(now + offset + 0.4);
      });
    }
  } catch {
    // Ignore audio errors
  }
}

export function startCallRingtone() {
  stopCallRingtone();
  void playCallRingPulse();
  callRingInterval = window.setInterval(() => {
    void playCallRingPulse();
  }, 2200);
}

export function stopCallRingtone() {
  if (callRingInterval !== null) {
    clearInterval(callRingInterval);
    callRingInterval = null;
  }
}

async function playRingbackPulse() {
  try {
    const ctx = await getReadyAudioContext(() => {
      if (ringbackInterval !== null) void playRingbackPulse();
    });
    if (!ctx) return;

    const now = ctx.currentTime;
    [440, 480].forEach((freq) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.exponentialRampToValueAtTime(0.18, now + 0.04);
      gain.gain.setValueAtTime(0.18, now + 0.85);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 1.0);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 1.05);
    });
  } catch {
    // Ignore audio errors
  }
}

export function startRingbackSound() {
  stopRingbackSound();
  void playRingbackPulse();
  ringbackInterval = window.setInterval(() => {
    void playRingbackPulse();
  }, 2800);
}

export function stopRingbackSound() {
  if (ringbackInterval !== null) {
    clearInterval(ringbackInterval);
    ringbackInterval = null;
  }
}
