import { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Html5Qrcode } from 'html5-qrcode';
import { Copy, Download, Flashlight, RefreshCw, ScanLine, Upload, UserPlus, CheckCircle2, Camera } from 'lucide-react';
import { api } from '../lib/api';

export function MyQrPage() {
  const queryClient = useQueryClient();
  const [copied, setCopied] = useState(false);

  const { data, isLoading } = useQuery({
    queryKey: ['my-qr'],
    queryFn: () => api<{ token: string; profileUrl: string; qrDataUrl: string; scanCount: number }>('/qr/my-code'),
  });

  const handleRegenerate = async () => {
    if (!confirm('Regenerating your QR code will revoke the previous QR token. Continue?')) return;
    await api('/qr/regenerate', { method: 'POST' });
    queryClient.invalidateQueries({ queryKey: ['my-qr'] });
  };

  const copyLink = () => {
    if (!data?.profileUrl) return;
    navigator.clipboard.writeText(data.profileUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="max-w-lg mx-auto space-y-5">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">My Networking QR Code</h1>
        <p className="text-sm text-slate-500">Share your secure digital business card at events & meetings</p>
      </div>

      <div className="card p-7 text-center space-y-5">
        {isLoading || !data ? (
          <p className="text-sm text-slate-500 py-12">Generating your QR code...</p>
        ) : (
          <>
            <div className="inline-block p-4 rounded-2xl bg-blue-50 border border-blue-200">
              <img src={data.qrDataUrl} alt="My Lead Note QR Code" className="w-60 h-60 mx-auto rounded-xl" />
            </div>

            <div className="text-xs text-slate-500">
              Total Profile Scans: <strong className="text-blue-800">{data.scanCount}</strong>
            </div>

            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-2 text-xs">
              <span className="truncate text-slate-700 font-mono">{data.profileUrl}</span>
              <button type="button" onClick={copyLink} className="px-2.5 py-1.5 rounded-lg bg-blue-100 text-blue-800 font-semibold shrink-0 cursor-pointer">
                {copied ? 'Copied!' : <Copy className="h-3.5 w-3.5" />}
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <a
                href={data.qrDataUrl}
                download="linkwell-my-qr.png"
                className="btn-primary py-3 text-xs flex items-center justify-center gap-1.5"
              >
                <Download className="h-4 w-4" /> Download QR
              </a>
              <button
                type="button"
                onClick={handleRegenerate}
                className="py-3 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <RefreshCw className="h-4 w-4" /> Regenerate Token
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

export function QrScannerPage() {
  const scannerRef = useRef<Html5Qrcode | null>(null);
  const [cameras, setCameras] = useState<{ id: string; label: string }[]>([]);
  const [selectedCam, setSelectedCam] = useState('');
  const [scanning, setScanning] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [eventId, setEventId] = useState('');
  const [whereWeMet, setWhereWeMet] = useState('');
  const [resolved, setResolved] = useState<any>(null);
  const [error, setError] = useState('');
  const [connectedMsg, setConnectedMsg] = useState('');

  const { data: eventsData } = useQuery({
    queryKey: ['events'],
    queryFn: () => api<{ events: any[] }>('/events'),
  });

  useEffect(() => {
    let cancelled = false;

    const initRearCamera = async () => {
      try {
        const devices = await Html5Qrcode.getCameras();
        if (cancelled) return;
        setCameras(devices);
        // Pick the primary main rear camera (avoiding ultra-wide/macro/telephoto when labeled)
        const primaryBack =
          devices.find((d) => /back|rear|environment/i.test(d.label) && !/ultra|wide|macro|tele|0\.5|2x|3x/i.test(d.label)) ||
          devices.find((d) => /back|rear|environment/i.test(d.label)) ||
          devices[0];
        if (primaryBack) setSelectedCam(primaryBack.id);

        if (cancelled) return;
        const html5Qr = new Html5Qrcode('qr-reader-box');
        scannerRef.current = html5Qr;
        await html5Qr.start(
          primaryBack ? primaryBack.id : { facingMode: { ideal: 'environment' } },
          { fps: 12, qrbox: { width: 240, height: 240 } },
          (decodedText) => {
            void html5Qr.stop().then(() => setScanning(false));
            void resolveQrValue(decodedText);
          },
          () => {}
        );
        if (!cancelled) setScanning(true);
        else if (html5Qr.isScanning) await html5Qr.stop().catch(() => {});
      } catch {
        if (cancelled) return;
        try {
          const html5Qr = new Html5Qrcode('qr-reader-box');
          scannerRef.current = html5Qr;
          await html5Qr.start(
            { facingMode: 'environment' },
            { fps: 12, qrbox: { width: 240, height: 240 } },
            (decodedText) => {
              void html5Qr.stop().then(() => setScanning(false));
              void resolveQrValue(decodedText);
            },
            () => {}
          );
          if (!cancelled) setScanning(true);
          else if (html5Qr.isScanning) await html5Qr.stop().catch(() => {});
        } catch {
          if (!cancelled) {
            setError('Camera access denied or unavailable. You can upload a QR image from your gallery instead.');
          }
        }
      }
    };

    const timer = window.setTimeout(() => {
      void initRearCamera();
    }, 150);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      if (scannerRef.current?.isScanning) {
        void scannerRef.current.stop().catch(() => {});
      }
    };
  }, []);

  const resolveQrValue = async (value: string) => {
    setError('');
    setConnectedMsg('');
    try {
      const res = await api<any>('/qr/scan-resolve', {
        method: 'POST',
        body: JSON.stringify({ qrValue: value }),
      });
      setResolved(res);
    } catch (err: any) {
      setError(err.message || 'Invalid Lead Note QR code');
    }
  };

  const startCamera = async () => {
    setError('');
    setResolved(null);
    try {
      const html5Qr = new Html5Qrcode('qr-reader-box');
      scannerRef.current = html5Qr;
      await html5Qr.start(
        selectedCam || { facingMode: 'environment' },
        { fps: 10, qrbox: { width: 240, height: 240 } },
        (decodedText) => {
          void html5Qr.stop().then(() => setScanning(false));
          void resolveQrValue(decodedText);
        },
        () => {}
      );
      setScanning(true);
    } catch {
      setError('Camera access denied or unavailable. You can upload a QR image from your gallery instead.');
    }
  };

  const stopCamera = async () => {
    if (scannerRef.current?.isScanning) {
      await scannerRef.current.stop();
    }
    setScanning(false);
    setTorchOn(false);
  };

  const toggleTorch = async () => {
    if (!scannerRef.current) return;
    try {
      const next = !torchOn;
      await scannerRef.current.applyVideoConstraints({ advanced: [{ torch: next }] } as any);
      setTorchOn(next);
    } catch {
      setError('Flashlight is not supported on this device/camera.');
    }
  };

  const handleGalleryUpload = async (file: File) => {
    setError('');
    setResolved(null);
    try {
      const html5Qr = new Html5Qrcode('qr-file-temp');
      const decoded = await html5Qr.scanFile(file, true);
      await resolveQrValue(decoded);
    } catch {
      setError('No valid QR code found in the uploaded image.');
    }
  };

  const sendConnectionRequest = async () => {
    if (!resolved?.profile?.user_id) return;
    try {
      await api('/network/requests', {
        method: 'POST',
        body: JSON.stringify({
          recipientId: resolved.profile.user_id,
          eventId: eventId || undefined,
          eventName: whereWeMet.trim() || undefined,
        }),
      });
      setConnectedMsg('Connection request sent! Recipient will be notified.');
    } catch (err: any) {
      setError(err.message || 'Could not send connection request');
    }
  };

  return (
    <div className="max-w-xl mx-auto space-y-5">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">QR Code Scanner</h1>
        <p className="text-sm text-slate-500">Scan a participant's Lead Note QR code or upload from gallery</p>
      </div>

      <div className="card p-5 space-y-4">
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">Associate with Networking Event (Optional)</label>
          <select value={eventId} onChange={(e) => setEventId(e.target.value)} className="input-field">
            <option value="">No specific event</option>
            {(eventsData?.events || []).map((ev) => (
              <option key={ev.id} value={ev.id}>{ev.name}</option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">Where Are You Meeting? (Optional)</label>
          <input
            value={whereWeMet}
            onChange={(e) => setWhereWeMet(e.target.value)}
            placeholder="e.g., Coimbatore Trade Centre, Coffee Shop..."
            className="input-field"
          />
        </div>

        {cameras.length > 1 && !resolved?.profile && (
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Select Camera</label>
            <select value={selectedCam} onChange={(e) => setSelectedCam(e.target.value)} className="input-field">
              {cameras.map((c) => (
                <option key={c.id} value={c.id}>{c.label || 'Camera'}</option>
              ))}
            </select>
          </div>
        )}

        <div className={`relative w-full rounded-2xl overflow-hidden bg-slate-950 min-h-[260px] ${resolved?.profile ? 'hidden' : ''}`}>
          <div id="qr-reader-box" className="w-full min-h-[260px] flex items-center justify-center" />
          {scanning && (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
              <div className="relative h-56 w-56 rounded-2xl border-2 border-blue-400/50">
                <span className="absolute -top-0.5 -left-0.5 h-6 w-6 border-t-4 border-l-4 border-blue-400 rounded-tl-xl" />
                <span className="absolute -top-0.5 -right-0.5 h-6 w-6 border-t-4 border-r-4 border-blue-400 rounded-tr-xl" />
                <span className="absolute -bottom-0.5 -left-0.5 h-6 w-6 border-b-4 border-l-4 border-blue-400 rounded-bl-xl" />
                <span className="absolute -bottom-0.5 -right-0.5 h-6 w-6 border-b-4 border-r-4 border-blue-400 rounded-br-xl" />
                <div className="animate-scan-laser mx-2 h-0.5 rounded-full bg-gradient-to-r from-transparent via-blue-400 to-transparent shadow-[0_0_12px_#60a5fa]" />
              </div>
            </div>
          )}
        </div>
        <div id="qr-file-temp" className="hidden" />

        {resolved?.profile ? (
          <div className="animate-phonepe-reveal rounded-2xl border-2 border-blue-600 bg-white overflow-hidden shadow-xl">
            <div className="bg-gradient-to-r from-blue-700 via-blue-600 to-indigo-700 px-5 py-3.5 text-white flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="animate-ring-pop h-8 w-8 rounded-full bg-emerald-400 text-slate-950 flex items-center justify-center shadow-md">
                  <CheckCircle2 className="h-5 w-5" />
                </div>
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-wider text-blue-100">QR Verified</p>
                  <p className="text-xs font-extrabold">Lead Note Member Profile</p>
                </div>
              </div>
              <ScanLine className="h-5 w-5 text-blue-200" />
            </div>

            <div className="p-5 space-y-4">
              <div className="flex items-center gap-3.5">
                <div className="ig-ring shrink-0 shadow-md">
                  <div className="h-16 w-16 rounded-full bg-blue-700 text-white text-xl font-bold flex items-center justify-center overflow-hidden border-2 border-white">
                    {resolved.profile.avatar_url ? (
                      <img src={resolved.profile.avatar_url} alt={resolved.profile.name} className="h-full w-full object-cover" />
                    ) : (
                      resolved.profile.name?.charAt(0)?.toUpperCase()
                    )}
                  </div>
                </div>
                <div className="min-w-0 flex-1">
                  <h2 className="font-bold text-lg text-slate-900 truncate">{resolved.profile.name}</h2>
                  {(resolved.profile.username || resolved.profile.user_code) && (
                    <p className="text-xs font-bold text-blue-700 truncate">
                      {resolved.profile.username ? `@${resolved.profile.username}` : ''}
                      {resolved.profile.username && resolved.profile.user_code ? ' â€¢ ' : ''}
                      {resolved.profile.user_code || ''}
                    </p>
                  )}
                  {resolved.profile.designation && (
                    <p className="text-xs text-slate-700 font-medium truncate">{resolved.profile.designation}</p>
                  )}
                  {resolved.profile.business_name && (
                    <p className="text-xs text-slate-500 truncate">{resolved.profile.business_name}</p>
                  )}
                </div>
              </div>

              {resolved.profile.services_offered && (
                <p className="text-xs text-slate-600 bg-slate-50 p-3 rounded-xl">{resolved.profile.services_offered}</p>
              )}

              {connectedMsg ? (
                <div className="p-3 rounded-xl bg-emerald-50 text-emerald-800 text-sm font-semibold flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4" /> Requested â€” Connection request sent!
                </div>
              ) : resolved.isSelf ? (
                <p className="text-xs text-slate-500">This is your own QR code.</p>
              ) : resolved.isConnected ? (
                <p className="text-xs font-semibold text-emerald-700">Already connected in My Network.</p>
              ) : resolved.hasPendingRequest ? (
                <p className="text-xs font-semibold text-amber-700">Requested â€” Connection request pending.</p>
              ) : (
                <button type="button" onClick={sendConnectionRequest} className="btn-primary w-full py-3 text-sm flex items-center justify-center gap-2 cursor-pointer">
                  <UserPlus className="h-4 w-4" /> Connect & Save to Network
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  setResolved(null);
                  setConnectedMsg('');
                  setError('');
                  void startCamera();
                }}
                className="w-full py-2.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-slate-700 flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Camera className="h-3.5 w-3.5" /> Scan Another QR
              </button>
            </div>
          </div>
        ) : (
          <div className="flex flex-wrap gap-2.5">
            {!scanning ? (
              <button type="button" onClick={startCamera} className="btn-primary flex-1 py-3 text-xs flex items-center justify-center gap-1.5 cursor-pointer">
                <Camera className="h-4 w-4" /> Start Camera Scan
              </button>
            ) : (
              <>
                <button type="button" onClick={stopCamera} className="flex-1 py-3 rounded-xl bg-red-600 text-white text-xs font-semibold cursor-pointer">
                  Stop Camera
                </button>
                <button type="button" onClick={toggleTorch} className={`px-4 py-3 rounded-xl border text-xs font-semibold flex items-center gap-1.5 cursor-pointer ${torchOn ? 'bg-amber-100 border-amber-400 text-amber-900' : 'border-slate-300'}`}>
                  <Flashlight className="h-4 w-4" /> Flash
                </button>
              </>
            )}

            <label className="flex-1 py-3 px-4 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 flex items-center justify-center gap-1.5 cursor-pointer">
              <Upload className="h-4 w-4 text-blue-700" /> Upload QR Image
              <input type="file" accept="image/*" className="hidden" onChange={(e) => e.target.files?.[0] && handleGalleryUpload(e.target.files[0])} />
            </label>
          </div>
        )}

        {error && <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-sm text-red-700">{error}</div>}
      </div>
    </div>
  );
}
