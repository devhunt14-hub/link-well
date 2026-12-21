import { useEffect, useRef, useState } from 'react';
import { EyeOff, Maximize2, Mic, MicOff, Minimize2, Phone, PhoneOff, Volume1, Volume2 } from 'lucide-react';
import { api } from '../lib/api';
import { useAuthStore } from '../store/authStore';
import { startCallRingtone, startRingbackSound, stopCallRingtone, stopRingbackSound } from '../lib/alarmAudio';
import { showOsNotification } from '../lib/pushNotifications';

interface CallTarget {
  calleeId: string;
  fullName: string;
  avatarUrl?: string | null;
}

const ICE_SERVERS: RTCIceServer[] = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
  { urls: 'stun:stun.relay.metered.ca:80' },
  {
    urls: 'turn:global.relay.metered.ca:80',
    username: 'e8dd65b92f6dde43e6126c18',
    credential: 'uWdWNmkhvyqTWx38',
  },
  {
    urls: 'turn:global.relay.metered.ca:80?transport=tcp',
    username: 'e8dd65b92f6dde43e6126c18',
    credential: 'uWdWNmkhvyqTWx38',
  },
  {
    urls: 'turn:global.relay.metered.ca:443',
    username: 'e8dd65b92f6dde43e6126c18',
    credential: 'uWdWNmkhvyqTWx38',
  },
  {
    urls: 'turns:global.relay.metered.ca:443?transport=tcp',
    username: 'e8dd65b92f6dde43e6126c18',
    credential: 'uWdWNmkhvyqTWx38',
  },
];

export function startInAppCall(target: CallTarget) {
  window.dispatchEvent(new CustomEvent('linkwell:start-call', { detail: target }));
}

export function CallOverlay() {
  const user = useAuthStore((s) => s.user);
  const isConnected = useAuthStore((s) => s.isConnected);
  const [callState, setCallState] = useState<'idle' | 'calling' | 'incoming' | 'active' | 'declined'>('idle');
  const [callId, setCallId] = useState<string | null>(null);
  const [peerInfo, setPeerInfo] = useState<{ name: string; avatar?: string | null }>({ name: '' });
  const [muted, setMuted] = useState(false);
  const [speakerOn, setSpeakerOn] = useState(true);
  const [audioConnected, setAudioConnected] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [callError, setCallError] = useState('');
  const [minimized, setMinimized] = useState(false);
  const [earpieceHidden, setEarpieceHidden] = useState(false);
  const [accepting, setAccepting] = useState(false);
  const lastTapRef = useRef(0);

  const pcRef = useRef<RTCPeerConnection | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const remoteAudioRef = useRef<HTMLAudioElement | null>(null);
  const addedCandidatesRef = useRef<Set<string>>(new Set());
  const incomingOfferRef = useRef<string | null>(null);
  const isCallerRef = useRef(false);
  const secondsRef = useRef(0);
  const speakerOnRef = useRef(true);
  const vibrateIntervalRef = useRef<number | null>(null);
  const dismissedCallIdsRef = useRef<Set<string>>(new Set());
  const declinedTimerRef = useRef<number | null>(null);
  const callIdRef = useRef<string | null>(null);

  useEffect(() => {
    callIdRef.current = callId;
  }, [callId]);

  const clearIncomingCallQueryParam = () => {
    try {
      const url = new URL(window.location.href);
      if (url.searchParams.has('incomingCall')) {
        url.searchParams.delete('incomingCall');
        window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`);
      }
    } catch {
      // ignore
    }
  };

  const stopRingAndVibrate = () => {
    stopCallRingtone();
    stopRingbackSound();
    if (vibrateIntervalRef.current !== null) {
      window.clearInterval(vibrateIntervalRef.current);
      vibrateIntervalRef.current = null;
    }
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(0);
    }
  };

  const cleanupMedia = () => {
    stopRingAndVibrate();
    if (pcRef.current) {
      pcRef.current.close();
      pcRef.current = null;
    }
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((t) => t.stop());
      localStreamRef.current = null;
    }
    if (remoteAudioRef.current) {
      remoteAudioRef.current.srcObject = null;
    }
    addedCandidatesRef.current.clear();
    incomingOfferRef.current = null;
    setMuted(false);
    setSpeakerOn(true);
    speakerOnRef.current = true;
    setAudioConnected(false);
    setSeconds(0);
    secondsRef.current = 0;
    setMinimized(false);
    setEarpieceHidden(false);
    setAccepting(false);
  };

  const endCall = (reason: 'ended' | 'rejected' = 'ended') => {
    const id = callIdRef.current || callId;
    const dur = secondsRef.current;
    if (id) {
      dismissedCallIdsRef.current.add(id);
    }
    if (declinedTimerRef.current !== null) {
      window.clearTimeout(declinedTimerRef.current);
      declinedTimerRef.current = null;
    }
    stopRingAndVibrate();
    clearIncomingCallQueryParam();
    cleanupMedia();
    setCallState('idle');
    setCallId(null);
    setCallError('');
    if (id) {
      void api(`/network/calls/${id}/end`, {
        method: 'POST',
        body: JSON.stringify({ reason, durationSeconds: dur }),
      }).catch(() => {});
    }
  };

  const applyAudioOutputMode = async (useSpeaker: boolean) => {
    const el = remoteAudioRef.current as (HTMLAudioElement & { setSinkId?: (id: string) => Promise<void> }) | null;
    if (!el) return;

    el.muted = false;
    el.volume = useSpeaker ? 1.0 : 0.28;

    try {
      if (typeof el.setSinkId === 'function' && navigator.mediaDevices?.enumerateDevices) {
        const devices = await navigator.mediaDevices.enumerateDevices();
        const outputs = devices.filter((d) => d.kind === 'audiooutput');
        if (outputs.length > 0) {
          const speakerDev =
            outputs.find((d) => /speaker|loud|built-in/i.test(d.label)) ||
            outputs[outputs.length - 1];
          const earpieceDev =
            outputs.find((d) => /earpiece|receiver|handset|headset|communications/i.test(d.label)) ||
            outputs.find((d) => d.deviceId !== speakerDev?.deviceId) ||
            outputs[0];

          const target = useSpeaker ? speakerDev : earpieceDev;
          if (target?.deviceId) {
            await el.setSinkId(target.deviceId).catch(() => {});
          }
        }
      }
    } catch {
      // Fallback to volume-based speaker/earpiece level on browsers without setSinkId
    }

    void el.play().catch(() => {});
  };

  const attachRemoteAudio = (stream: MediaStream) => {
    const el = remoteAudioRef.current;
    if (!el) return;
    el.srcObject = stream;
    void applyAudioOutputMode(speakerOnRef.current);
  };

  const toggleSpeaker = async () => {
    const nextSpeaker = !speakerOnRef.current;
    speakerOnRef.current = nextSpeaker;
    setSpeakerOn(nextSpeaker);
    if (nextSpeaker) {
      setEarpieceHidden(false);
    }
    await applyAudioOutputMode(nextSpeaker);
  };

  // Earpiece proximity & ambient light sensor listeners (auto-hide screen when phone is near ear during active call)
  useEffect(() => {
    if (callState !== 'active' && callState !== 'calling') {
      setEarpieceHidden(false);
      return;
    }

    const onProximity = (ev: Event) => {
      const near = Boolean((ev as any).near);
      if (!speakerOnRef.current || !near) {
        setEarpieceHidden(near);
      }
    };
    window.addEventListener('userproximity', onProximity);

    const onDeviceLight = (ev: Event) => {
      if (speakerOnRef.current) return;
      const lux = Number((ev as any).value);
      if (!Number.isFinite(lux)) return;
      if (lux < 5) setEarpieceHidden(true);
      else if (lux >= 15) setEarpieceHidden(false);
    };
    window.addEventListener('devicelight', onDeviceLight);

    let proxSensor: any = null;
    try {
      const ProxSensor = (window as any).ProximitySensor;
      if (ProxSensor) {
        proxSensor = new ProxSensor({ frequency: 5 });
        proxSensor.addEventListener('reading', () => {
          const isNear = Boolean(proxSensor.near) || (typeof proxSensor.distance === 'number' && proxSensor.distance <= 3);
          if (!speakerOnRef.current || !isNear) {
            setEarpieceHidden(isNear);
          }
        });
        proxSensor.start();
      }
    } catch {
      // ProximitySensor not supported or permission not granted
    }

    let lightSensor: any = null;
    try {
      const LightSensor = (window as any).AmbientLightSensor;
      if (LightSensor) {
        lightSensor = new LightSensor({ frequency: 5 });
        lightSensor.addEventListener('reading', () => {
          if (speakerOnRef.current) return;
          const lux = Number(lightSensor.illuminance);
          if (!Number.isFinite(lux)) return;
          if (lux < 5) setEarpieceHidden(true);
          else if (lux >= 15) setEarpieceHidden(false);
        });
        lightSensor.start();
      }
    } catch {
      // AmbientLightSensor not supported or permission not granted
    }

    return () => {
      window.removeEventListener('userproximity', onProximity);
      window.removeEventListener('devicelight', onDeviceLight);
      try {
        proxSensor?.stop?.();
      } catch {
        // ignore
      }
      try {
        lightSensor?.stop?.();
      } catch {
        // ignore
      }
    };
  }, [callState]);

  // Ring & vibrate + background push notification on incoming/outgoing call + 90s (1.5 min) auto-end
  useEffect(() => {
    if (callState === 'calling') {
      startRingbackSound();
    } else if (callState === 'incoming') {
      startCallRingtone();
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        navigator.vibrate([500, 300, 500, 300, 500]);
        vibrateIntervalRef.current = window.setInterval(() => {
          navigator.vibrate([500, 300, 500, 300, 500]);
        }, 2500);
      }
      void showOsNotification(
        'Incoming Voice Call',
        `${peerInfo.name} is calling you on Lead Note`,
        '/network?tab=messages',
        {
          requireInteraction: true,
          renotify: true,
          vibrate: [500, 300, 500, 300, 500],
          tag: `linkwell-call-${callId}`,
        }
      );
    } else {
      stopRingAndVibrate();
    }

    let autoEndTimer: number | null = null;
    if (callState === 'calling' || callState === 'incoming') {
      autoEndTimer = window.setTimeout(() => {
        void endCall('ended');
      }, 90_000); // 1.30 mins (90 seconds)
    }

    return () => {
      stopRingAndVibrate();
      if (autoEndTimer !== null) window.clearTimeout(autoEndTimer);
    };
  }, [callState, callId, peerInfo.name]);

  // Outgoing call trigger from chat header
  useEffect(() => {
    const onStartCall = async (ev: Event) => {
      const detail = (ev as CustomEvent<CallTarget>).detail;
      if (!detail?.calleeId || callState !== 'idle') return;

      setCallError('');
      setPeerInfo({ name: detail.fullName, avatar: detail.avatarUrl });
      setCallState('calling');
      isCallerRef.current = true;

      try {
        // Unlock remote audio element on user gesture
        if (remoteAudioRef.current) {
          void remoteAudioRef.current.play().catch(() => {});
        }

        const stream = await navigator.mediaDevices.getUserMedia({
          audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
        });
        localStreamRef.current = stream;

        const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS });
        pcRef.current = pc;

        pc.oniceconnectionstatechange = () => {
          const st = pc.iceConnectionState;
          if (st === 'connected' || st === 'completed') {
            setAudioConnected(true);
          } else if (st === 'failed') {
            setCallError('Audio connection failed (network firewall).');
          }
        };

        stream.getAudioTracks().forEach((track) => {
          track.enabled = true;
          pc.addTrack(track, stream);
        });
        pc.ontrack = (event) => {
          const remoteStream = event.streams[0] || new MediaStream([event.track]);
          attachRemoteAudio(remoteStream);
        };

        const pendingLocalCandidates: RTCIceCandidateInit[] = [];
        let createdCallId: string | null = null;

        pc.onicecandidate = (e) => {
          if (!e.candidate) return;
          const cand = e.candidate.toJSON();
          if (createdCallId) {
            void api(`/network/calls/${createdCallId}/candidate`, {
              method: 'POST',
              body: JSON.stringify({ candidate: cand }),
            }).catch(() => {});
          } else {
            pendingLocalCandidates.push(cand);
          }
        };

        const offer = await pc.createOffer({ offerToReceiveAudio: true });
        await pc.setLocalDescription(offer);

        const res = await api<{ call: { id: string } }>('/network/calls/start', {
          method: 'POST',
          body: JSON.stringify({
            calleeId: detail.calleeId,
            offerSdp: JSON.stringify(offer),
          }),
        });

        createdCallId = res.call.id;
        setCallId(createdCallId);

        for (const cand of pendingLocalCandidates) {
          await api(`/network/calls/${createdCallId}/candidate`, {
            method: 'POST',
            body: JSON.stringify({ candidate: cand }),
          }).catch(() => {});
        }
      } catch (err: any) {
        setCallError(err.message || 'Microphone permission is required for voice calls.');
        window.setTimeout(() => {
          cleanupMedia();
          setCallState('idle');
          setCallId(null);
          setCallError('');
        }, 2500);
      }
    };

    window.addEventListener('linkwell:start-call', onStartCall);
    return () => window.removeEventListener('linkwell:start-call', onStartCall);
  }, [callState]);

  // Reset call state on logout / user switch
  useEffect(() => {
    if (!user) {
      if (declinedTimerRef.current !== null) {
        window.clearTimeout(declinedTimerRef.current);
        declinedTimerRef.current = null;
      }
      dismissedCallIdsRef.current.clear();
      cleanupMedia();
      setCallState('idle');
      setCallId(null);
      setCallError('');
    }
  }, [user?.id]);

  // Listen for instant call:ended socket events
  useEffect(() => {
    const onSocketCallEnded = (ev: Event) => {
      const detail = (ev as CustomEvent<{ id?: string; status?: string }>).detail;
      const endedId = detail?.id;
      if (endedId) {
        dismissedCallIdsRef.current.add(endedId);
      }
      if (!endedId || endedId === callIdRef.current) {
        clearIncomingCallQueryParam();
        cleanupMedia();
        setCallId(null);
        if (detail?.status === 'rejected' && isCallerRef.current) {
          setCallState('declined');
          if (declinedTimerRef.current !== null) window.clearTimeout(declinedTimerRef.current);
          declinedTimerRef.current = window.setTimeout(() => setCallState('idle'), 2200);
        } else {
          setCallState('idle');
        }
      }
    };
    window.addEventListener('linkwell:call-ended', onSocketCallEnded);
    return () => window.removeEventListener('linkwell:call-ended', onSocketCallEnded);
  }, []);

  // Poll for incoming calls when idle
  useEffect(() => {
    if (!user || callState !== 'idle') return;
    const handleIncomingCall = (call: any) => {
      if (call && call.status === 'ringing' && !dismissedCallIdsRef.current.has(call.id)) {
        isCallerRef.current = false;
        incomingOfferRef.current = call.offer_sdp;
        setCallId(call.id);
        setPeerInfo({ name: call.caller_name || 'Connection', avatar: call.caller_avatar });
        setCallState('incoming');
      }
    };
    const onSocketIncoming = (ev: Event) => {
      handleIncomingCall((ev as CustomEvent).detail);
    };
    window.addEventListener('linkwell:incoming-call', onSocketIncoming);

    const poll = async () => {
      try {
        const params = new URLSearchParams(window.location.search);
        const paramCallId = params.get('incomingCall');
        if (paramCallId) {
          const byId = await api<{ call: any | null }>(`/network/calls/${paramCallId}`).catch(() => ({ call: null }));
          if (byId.call && byId.call.status === 'ringing') {
            handleIncomingCall(byId.call);
            return;
          }
        }
        const res = await api<{ call: any | null }>('/network/calls/incoming');
        if (res.call) handleIncomingCall(res.call);
      } catch {
        // ignore transient poll errors
      }
    };
    void poll();
    const onPushIncoming = () => {
      void poll();
    };
    window.addEventListener('linkwell:incoming-call-push', onPushIncoming);
    const id = window.setInterval(() => void poll(), isConnected ? 6000 : 2500);
    return () => {
      window.removeEventListener('linkwell:incoming-call', onSocketIncoming);
      window.removeEventListener('linkwell:incoming-call-push', onPushIncoming);
      window.clearInterval(id);
    };
  }, [user, callState, isConnected]);

  // Poll active/ringing call state + exchange SDP & ICE candidates
  useEffect(() => {
    if (!callId || callState === 'idle') return;

    const syncCall = async () => {
      try {
        const res = await api<{ call: any }>(`/network/calls/${callId}`);
        const c = res.call;
        if (!c || c.status === 'ended') {
          dismissedCallIdsRef.current.add(callId);
          clearIncomingCallQueryParam();
          cleanupMedia();
          setCallState('idle');
          setCallId(null);
          return;
        }
        if (c.status === 'rejected') {
          dismissedCallIdsRef.current.add(callId);
          clearIncomingCallQueryParam();
          cleanupMedia();
          setCallId(null);
          if (isCallerRef.current) {
            setCallState('declined');
            if (declinedTimerRef.current !== null) window.clearTimeout(declinedTimerRef.current);
            declinedTimerRef.current = window.setTimeout(() => setCallState('idle'), 2200);
          } else {
            setCallState('idle');
          }
          return;
        }

        const pc = pcRef.current;
        if (isCallerRef.current && c.status === 'active' && c.answer_sdp && pc && !pc.currentRemoteDescription) {
          const answer = JSON.parse(c.answer_sdp);
          await pc.setRemoteDescription(new RTCSessionDescription(answer));
          setCallState('active');
        }

        if (pc && pc.remoteDescription) {
          const remoteCands: RTCIceCandidateInit[] = isCallerRef.current
            ? c.calleeCandidates || []
            : c.callerCandidates || [];
          for (const cand of remoteCands) {
            const key = JSON.stringify(cand);
            if (!addedCandidatesRef.current.has(key)) {
              addedCandidatesRef.current.add(key);
              await pc.addIceCandidate(new RTCIceCandidate(cand)).catch(() => {});
            }
          }
        }
      } catch {
        // ignore
      }
    };

    const id = window.setInterval(() => void syncCall(), audioConnected ? 3000 : 600);
    return () => window.clearInterval(id);
  }, [callId, callState, audioConnected]);

  // Active call duration timer
  useEffect(() => {
    if (callState !== 'active') return;
    const id = window.setInterval(() => {
      setSeconds((s) => {
        secondsRef.current = s + 1;
        return s + 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [callState]);

  const acceptIncomingCall = async () => {
    const activeCallId = callIdRef.current || callId;
    if (!activeCallId || !incomingOfferRef.current || accepting) return;
    setAccepting(true);
    stopRingAndVibrate();
    setCallError('');
    setCallState('active');
    try {
      if (remoteAudioRef.current) {
        void remoteAudioRef.current.play().catch(() => {});
      }

      const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS });
      pcRef.current = pc;

      pc.oniceconnectionstatechange = () => {
        const st = pc.iceConnectionState;
        if (st === 'connected' || st === 'completed') {
          setAudioConnected(true);
        } else if (st === 'failed') {
          setCallError('Audio connection failed (network firewall).');
        }
      };

      pc.ontrack = (event) => {
        const remoteStream = event.streams[0] || new MediaStream([event.track]);
        attachRemoteAudio(remoteStream);
      };

      pc.onicecandidate = (e) => {
        if (!e.candidate) return;
        void api(`/network/calls/${activeCallId}/candidate`, {
          method: 'POST',
          body: JSON.stringify({ candidate: e.candidate.toJSON() }),
        }).catch(() => {});
      };

      const offer = JSON.parse(incomingOfferRef.current);
      const [stream] = await Promise.all([
        navigator.mediaDevices.getUserMedia({
          audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
        }),
        pc.setRemoteDescription(new RTCSessionDescription(offer)),
      ]);
      localStreamRef.current = stream;

      stream.getAudioTracks().forEach((track) => {
        track.enabled = true;
        pc.addTrack(track, stream);
      });

      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);

      void api(`/network/calls/${activeCallId}/answer`, {
        method: 'POST',
        body: JSON.stringify({ answerSdp: JSON.stringify(answer) }),
      }).catch(() => {});
    } catch (err: any) {
      setCallError(err.message || 'Microphone access is required to answer.');
    } finally {
      setAccepting(false);
    }
  };

  const toggleMute = () => {
    if (!localStreamRef.current) return;
    const next = !muted;
    localStreamRef.current.getAudioTracks().forEach((t) => {
      t.enabled = !next;
    });
    setMuted(next);
  };

  const formatDuration = (s: number) => {
    const mins = Math.floor(s / 60).toString().padStart(2, '0');
    const secs = (s % 60).toString().padStart(2, '0');
    return `${mins}:${secs}`;
  };

  const handleEarpieceScreenTap = () => {
    const now = Date.now();
    if (now - lastTapRef.current < 380) {
      setEarpieceHidden(false);
      lastTapRef.current = 0;
    } else {
      lastTapRef.current = now;
    }
  };

  return (
    <>
      <audio ref={remoteAudioRef} autoPlay playsInline className="sr-only" />

      {/* Earpiece Proximity Blackout Screen (prevents accidental touches like normal phone call) */}
      {callState !== 'idle' && earpieceHidden && (
        <div
          onClick={handleEarpieceScreenTap}
          className="fixed inset-0 z-[150] bg-black flex flex-col items-center justify-end pb-12 select-none"
        >
          <p className="text-[11px] text-slate-700 font-medium">
            Earpiece active â€¢ Double-tap to show screen
          </p>
        </div>
      )}

      {/* Minimized Floating Call Window */}
      {callState !== 'idle' && minimized && (callState === 'active' || callState === 'calling') && (
        <div className="fixed bottom-20 right-3 lg:bottom-6 lg:right-6 z-[135] bg-slate-900 text-white rounded-2xl shadow-2xl border border-blue-500/50 px-3.5 py-2.5 flex items-center gap-3 animate-fade-up">
          <div className="h-10 w-10 rounded-full bg-blue-700 flex items-center justify-center overflow-hidden shrink-0 border-2 border-emerald-400">
            {peerInfo.avatar ? (
              <img src={peerInfo.avatar} alt={peerInfo.name} className="h-full w-full object-cover" />
            ) : (
              <span className="font-bold text-sm">{peerInfo.name?.charAt(0)?.toUpperCase() || 'U'}</span>
            )}
          </div>
          <div className="min-w-0">
            <p className="text-xs font-bold truncate max-w-[110px]">{peerInfo.name}</p>
            <p className="text-[11px] text-emerald-400 font-semibold">
              {callState === 'calling' ? 'Ringing...' : formatDuration(seconds)}
            </p>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={toggleMute}
              className={`h-8 w-8 rounded-full flex items-center justify-center cursor-pointer ${
                muted ? 'bg-white text-slate-900' : 'bg-slate-800 text-white hover:bg-slate-700'
              }`}
              title={muted ? 'Unmute' : 'Mute'}
            >
              {muted ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
            </button>
            <button
              type="button"
              onClick={() => setMinimized(false)}
              className="h-8 w-8 rounded-full bg-blue-700 hover:bg-blue-600 text-white flex items-center justify-center cursor-pointer"
              title="Expand Call"
            >
              <Maximize2 className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => void endCall('ended')}
              className="h-8 w-8 rounded-full bg-red-600 hover:bg-red-700 text-white flex items-center justify-center cursor-pointer"
              title="End Call"
            >
              <PhoneOff className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {/* Full-Screen Native-Style Incoming / Active Call Screen */}
      {callState !== 'idle' && !minimized && (
        <div className="fixed inset-0 z-[140] bg-gradient-to-b from-slate-950 via-blue-950 to-slate-950 text-white flex flex-col items-center justify-between py-12 px-6">
          {/* Top Bar with Minimize Button (available once calling or connected) */}
          <div className="w-full max-w-md flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-widest text-blue-300">
              Lead Note Voice Call
            </span>
            {(callState === 'active' || callState === 'calling') && (
              <button
                type="button"
                onClick={() => setMinimized(true)}
                className="p-2 rounded-full bg-white/10 hover:bg-white/20 text-white cursor-pointer flex items-center gap-1.5 text-xs font-semibold px-3"
                title="Minimize call window"
              >
                <Minimize2 className="h-4 w-4" /> Minimize
              </button>
            )}
          </div>

          {/* Caller Identity */}
          <div className="flex flex-col items-center text-center space-y-4">
            <div className={`h-28 w-28 rounded-full bg-blue-800 text-white font-extrabold text-3xl flex items-center justify-center overflow-hidden border-4 border-blue-400 shadow-2xl ${callState === 'incoming' || callState === 'calling' ? 'animate-pulse' : ''}`}>
              {peerInfo.avatar ? (
                <img src={peerInfo.avatar} alt={peerInfo.name} className="h-full w-full object-cover" />
              ) : (
                peerInfo.name?.charAt(0)?.toUpperCase() || 'U'
              )}
            </div>

            <div className="space-y-1.5">
              <h3 className="text-2xl font-bold text-white">{peerInfo.name}</h3>
              <p className={`text-sm font-semibold ${callState === 'declined' ? 'text-red-400' : 'text-blue-200'}`}>
                {callState === 'calling'
                  ? 'Ringing...'
                  : callState === 'incoming'
                  ? 'Incoming Voice Call...'
                  : callState === 'declined'
                  ? 'Call Declined'
                  : audioConnected
                  ? `Connected â€¢ ${formatDuration(seconds)}`
                  : `Connecting audio... â€¢ ${formatDuration(seconds)}`}
              </p>
            </div>

            {callError && <p className="text-xs text-red-200 bg-red-900/60 border border-red-500/40 px-3 py-2 rounded-xl">{callError}</p>}
          </div>

          {/* Call Controls */}
          <div className="w-full max-w-sm pb-4">
            {callState === 'declined' ? (
              <div className="text-center">
                <span className="inline-block px-5 py-2.5 rounded-full bg-red-500/20 text-red-300 text-sm font-bold">
                  Declined
                </span>
              </div>
            ) : callState === 'incoming' ? (
              <div className="flex items-center justify-around">
                <button
                  type="button"
                  onClick={() => void endCall('rejected')}
                  className="flex flex-col items-center gap-2 cursor-pointer"
                  title="Decline"
                >
                  <div className="h-16 w-16 rounded-full bg-red-600 hover:bg-red-700 text-white flex items-center justify-center shadow-xl">
                    <PhoneOff className="h-7 w-7" />
                  </div>
                  <span className="text-xs font-semibold text-red-300">Decline</span>
                </button>
                <button
                  type="button"
                  disabled={accepting}
                  onClick={() => void acceptIncomingCall()}
                  className="flex flex-col items-center gap-2 cursor-pointer group"
                  title="Accept Call"
                >
                  <div className="relative flex items-center justify-center">
                    <span
                      className={`absolute inset-0 rounded-full bg-emerald-400/50 ${
                        accepting ? 'animate-ping scale-125' : 'animate-ping opacity-40'
                      }`}
                    />
                    <div
                      className={`relative h-16 w-16 rounded-full bg-emerald-600 group-hover:bg-emerald-500 text-white flex items-center justify-center shadow-xl transition-all duration-300 ${
                        accepting ? 'scale-110 ring-4 ring-emerald-300/70' : 'group-active:scale-95'
                      }`}
                    >
                      <Phone className={`h-7 w-7 transition-transform duration-300 ${accepting ? 'rotate-12 scale-110' : ''}`} />
                    </div>
                  </div>
                  <span className="text-xs font-semibold text-emerald-300">
                    {accepting ? 'Connecting...' : 'Accept'}
                  </span>
                </button>
              </div>
            ) : (
              <div className="flex items-center justify-center gap-5">
                <button
                  type="button"
                  onClick={toggleMute}
                  className="flex flex-col items-center gap-1.5 cursor-pointer"
                  title={muted ? 'Unmute' : 'Mute'}
                >
                  <div
                    className={`h-13 w-13 rounded-full flex items-center justify-center border ${
                      muted ? 'bg-white text-slate-900 border-white' : 'bg-white/10 text-white border-white/20'
                    }`}
                  >
                    {muted ? <MicOff className="h-5 w-5" /> : <Mic className="h-5 w-5" />}
                  </div>
                  <span className="text-[11px] font-semibold text-blue-100">{muted ? 'Muted' : 'Mute'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => void toggleSpeaker()}
                  className="flex flex-col items-center gap-1.5 cursor-pointer"
                  title={speakerOn ? 'Switch to Earpiece' : 'Switch to Speaker'}
                >
                  <div
                    className={`h-13 w-13 rounded-full flex items-center justify-center border ${
                      speakerOn ? 'bg-blue-600 text-white border-blue-400' : 'bg-white/10 text-white border-white/20'
                    }`}
                  >
                    {speakerOn ? <Volume2 className="h-5 w-5" /> : <Volume1 className="h-5 w-5" />}
                  </div>
                  <span className="text-[11px] font-semibold text-blue-100">{speakerOn ? 'Speaker' : 'Earpiece'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setEarpieceHidden(true)}
                  className="flex flex-col items-center gap-1.5 cursor-pointer"
                  title="Hide screen for earpiece"
                >
                  <div className="h-13 w-13 rounded-full bg-white/10 hover:bg-white/20 text-white border border-white/20 flex items-center justify-center">
                    <EyeOff className="h-5 w-5" />
                  </div>
                  <span className="text-[11px] font-semibold text-blue-100">Hide Screen</span>
                </button>

                <button
                  type="button"
                  onClick={() => void endCall('ended')}
                  className="flex flex-col items-center gap-1.5 cursor-pointer"
                  title="End Call"
                >
                  <div className="h-14 w-14 rounded-full bg-red-600 hover:bg-red-700 text-white flex items-center justify-center shadow-xl">
                    <PhoneOff className="h-6 w-6" />
                  </div>
                  <span className="text-[11px] font-semibold text-red-300">End</span>
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
}
