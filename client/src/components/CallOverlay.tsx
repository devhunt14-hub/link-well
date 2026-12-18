import { useEffect, useRef, useState } from 'react';
import { Mic, MicOff, Phone, PhoneOff, Volume1, Volume2 } from 'lucide-react';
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
  const [callState, setCallState] = useState<'idle' | 'calling' | 'incoming' | 'active' | 'declined'>('idle');
  const [callId, setCallId] = useState<string | null>(null);
  const [peerInfo, setPeerInfo] = useState<{ name: string; avatar?: string | null }>({ name: '' });
  const [muted, setMuted] = useState(false);
  const [speakerOn, setSpeakerOn] = useState(true);
  const [audioConnected, setAudioConnected] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [callError, setCallError] = useState('');

  const pcRef = useRef<RTCPeerConnection | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const remoteAudioRef = useRef<HTMLAudioElement | null>(null);
  const addedCandidatesRef = useRef<Set<string>>(new Set());
  const incomingOfferRef = useRef<string | null>(null);
  const isCallerRef = useRef(false);
  const secondsRef = useRef(0);
  const speakerOnRef = useRef(true);
  const vibrateIntervalRef = useRef<number | null>(null);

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
  };

  const endCall = async (reason: 'ended' | 'rejected' = 'ended') => {
    const id = callId;
    const dur = secondsRef.current;
    cleanupMedia();
    setCallState('idle');
    setCallId(null);
    setCallError('');
    if (id) {
      await api(`/network/calls/${id}/end`, {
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
    await applyAudioOutputMode(nextSpeaker);
  };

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
        `${peerInfo.name} is calling you on LinkWell`,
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

  // Poll for incoming calls when idle
  useEffect(() => {
    if (!user || callState !== 'idle') return;
    const poll = async () => {
      try {
        const res = await api<{ call: any | null }>('/network/calls/incoming');
        if (res.call && res.call.status === 'ringing') {
          isCallerRef.current = false;
          incomingOfferRef.current = res.call.offer_sdp;
          setCallId(res.call.id);
          setPeerInfo({ name: res.call.caller_name || 'Connection', avatar: res.call.caller_avatar });
          setCallState('incoming');
        }
      } catch {
        // ignore transient poll errors
      }
    };
    const id = window.setInterval(() => void poll(), 2000);
    return () => window.clearInterval(id);
  }, [user, callState]);

  // Poll active/ringing call state + exchange SDP & ICE candidates
  useEffect(() => {
    if (!callId || callState === 'idle') return;

    const syncCall = async () => {
      try {
        const res = await api<{ call: any }>(`/network/calls/${callId}`);
        const c = res.call;
        if (!c || c.status === 'ended') {
          cleanupMedia();
          setCallState('idle');
          setCallId(null);
          return;
        }
        if (c.status === 'rejected') {
          cleanupMedia();
          setCallId(null);
          setCallState('declined');
          window.setTimeout(() => setCallState('idle'), 2200);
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

    const id = window.setInterval(() => void syncCall(), 800);
    return () => window.clearInterval(id);
  }, [callId, callState]);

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
    if (!callId || !incomingOfferRef.current) return;
    stopRingAndVibrate();
    setCallError('');
    try {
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

      pc.onicecandidate = (e) => {
        if (!e.candidate) return;
        void api(`/network/calls/${callId}/candidate`, {
          method: 'POST',
          body: JSON.stringify({ candidate: e.candidate.toJSON() }),
        }).catch(() => {});
      };

      const offer = JSON.parse(incomingOfferRef.current);
      await pc.setRemoteDescription(new RTCSessionDescription(offer));
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);

      await api(`/network/calls/${callId}/answer`, {
        method: 'POST',
        body: JSON.stringify({ answerSdp: JSON.stringify(answer) }),
      });

      setCallState('active');
    } catch (err: any) {
      setCallError(err.message || 'Microphone access is required to answer.');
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

  return (
    <>
      <audio ref={remoteAudioRef} autoPlay playsInline className="sr-only" />
      {callState !== 'idle' && (
        <div className="fixed inset-0 z-[80] bg-slate-900/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="card w-full max-w-xs p-6 text-center space-y-5 animate-fade-up border-2 border-blue-600">
            <div className="h-20 w-20 rounded-full bg-blue-100 text-blue-800 font-extrabold text-2xl mx-auto flex items-center justify-center overflow-hidden border-4 border-blue-600">
              {peerInfo.avatar ? (
                <img src={peerInfo.avatar} alt={peerInfo.name} className="h-full w-full object-cover" />
              ) : (
                peerInfo.name?.charAt(0)?.toUpperCase() || 'U'
              )}
            </div>

            <div className="space-y-1">
              <h3 className="text-lg font-bold text-slate-900">{peerInfo.name}</h3>
              <p className={`text-xs font-semibold ${callState === 'declined' ? 'text-red-600' : 'text-blue-700'}`}>
                {callState === 'calling'
                  ? 'Ringing...'
                  : callState === 'incoming'
                  ? 'Incoming Voice Call...'
                  : callState === 'declined'
                  ? 'Call Declined'
                  : audioConnected
                  ? `Connected • ${formatDuration(seconds)}`
                  : `Connecting audio... • ${formatDuration(seconds)}`}
              </p>
            </div>

            {callError && <p className="text-xs text-red-600 bg-red-50 p-2 rounded-xl">{callError}</p>}

            {callState === 'declined' ? (
              <div className="pt-2">
                <span className="inline-block px-4 py-2 rounded-full bg-red-50 text-red-600 text-xs font-bold">
                  Declined
                </span>
              </div>
            ) : callState === 'incoming' ? (
              <div className="flex items-center justify-center gap-4 pt-2">
                <button
                  type="button"
                  onClick={() => void endCall('rejected')}
                  className="h-14 w-14 rounded-full bg-red-600 hover:bg-red-700 text-white flex items-center justify-center shadow-lg cursor-pointer"
                  title="Decline"
                >
                  <PhoneOff className="h-6 w-6" />
                </button>
                <button
                  type="button"
                  onClick={() => void acceptIncomingCall()}
                  className="h-14 w-14 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white flex items-center justify-center shadow-lg cursor-pointer animate-pulse"
                  title="Accept Call"
                >
                  <Phone className="h-6 w-6" />
                </button>
              </div>
            ) : (
              <div className="flex items-center justify-center gap-4 pt-2">
                <button
                  type="button"
                  onClick={toggleMute}
                  className="flex flex-col items-center gap-1 cursor-pointer"
                  title={muted ? 'Unmute' : 'Mute'}
                >
                  <div
                    className={`h-12 w-12 rounded-full flex items-center justify-center border ${
                      muted ? 'bg-slate-900 text-white border-slate-900' : 'bg-slate-100 text-slate-700 border-slate-200'
                    }`}
                  >
                    {muted ? <MicOff className="h-5 w-5" /> : <Mic className="h-5 w-5" />}
                  </div>
                  <span className="text-[10px] font-semibold text-slate-600">{muted ? 'Muted' : 'Mute'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => void toggleSpeaker()}
                  className="flex flex-col items-center gap-1 cursor-pointer"
                  title={speakerOn ? 'Switch to Earpiece' : 'Switch to Speaker'}
                >
                  <div
                    className={`h-12 w-12 rounded-full flex items-center justify-center border ${
                      speakerOn ? 'bg-blue-700 text-white border-blue-700' : 'bg-slate-100 text-slate-700 border-slate-200'
                    }`}
                  >
                    {speakerOn ? <Volume2 className="h-5 w-5" /> : <Volume1 className="h-5 w-5" />}
                  </div>
                  <span className="text-[10px] font-semibold text-slate-600">{speakerOn ? 'Speaker' : 'Earpiece'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => void endCall('ended')}
                  className="flex flex-col items-center gap-1 cursor-pointer"
                  title="End Call"
                >
                  <div className="h-14 w-14 rounded-full bg-red-600 hover:bg-red-700 text-white flex items-center justify-center shadow-lg">
                    <PhoneOff className="h-6 w-6" />
                  </div>
                  <span className="text-[10px] font-semibold text-red-600">End</span>
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
}
