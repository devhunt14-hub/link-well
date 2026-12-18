let audioCtx: AudioContext | null = null;
let ringInterval: number | null = null;
let callRingInterval: number | null = null;
let ringbackInterval: number | null = null;
let pendingUnlockCallback: (() => void) | null = null;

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

async function playAlarmBurst() {
  try {
    const ctx = await getReadyAudioContext(() => {
      if (ringInterval !== null) void playAlarmBurst();
    });
    if (!ctx) return;

    const now = ctx.currentTime;
    const freqs = [659.25, 880, 1046.5]; // E5, A5, C6 crisp loud alarm chord
    freqs.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now + idx * 0.14);
      gain.gain.setValueAtTime(0.001, now + idx * 0.14);
      gain.gain.exponentialRampToValueAtTime(0.35, now + idx * 0.14 + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.14 + 0.55);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.14);
      osc.stop(now + idx * 0.14 + 0.6);
    });
  } catch {
    // Ignore audio errors
  }
}

export function startAlarmSound() {
  stopAlarmSound();
  void playAlarmBurst();
  ringInterval = window.setInterval(() => {
    void playAlarmBurst();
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
