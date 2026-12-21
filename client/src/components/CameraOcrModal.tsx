import { useEffect, useRef, useState } from 'react';
import { CheckCircle2, ScanLine, Upload, X } from 'lucide-react';
import { runHighAccuracyOcr, warmUpOcrWorker } from '../lib/ocrParser';

export interface OcrCardData {
  full_name?: string;
  phone?: string;
  email?: string;
  designation?: string;
  business_name?: string;
  business_website?: string;
}

export function CameraOcrModal({
  open,
  onClose,
  onCaptureFile,
  onAutoExtract,
}: {
  open: boolean;
  onClose: () => void;
  onCaptureFile: (file: File) => void;
  onAutoExtract?: (data: OcrCardData, file: File) => void;
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const scanningRef = useRef(false);
  const doneRef = useRef(false);
  const [camError, setCamError] = useState('');
  const [status, setStatus] = useState<'starting' | 'scanning' | 'detected'>('starting');
  const [hint, setHint] = useState('Hold the business card inside the frame — auto-scanning...');

  useEffect(() => {
    if (!open) return;
    warmUpOcrWorker();
    let cancelled = false;
    let intervalId: number | null = null;
    doneRef.current = false;
    scanningRef.current = false;
    setCamError('');
    setStatus('starting');
    setHint('Hold the business card inside the frame — auto-scanning...');

    const runLiveScan = async () => {
      if (cancelled || doneRef.current || scanningRef.current) return;
      const video = videoRef.current;
      if (!video || !video.videoWidth || !video.videoHeight || video.readyState < 2) return;

      scanningRef.current = true;
      setStatus('scanning');
      try {
        const canvas = document.createElement('canvas');
        // Downscale modestly for faster continuous mobile Safari OCR
        const maxW = 960;
        const scale = Math.min(1, maxW / video.videoWidth);
        canvas.width = Math.round(video.videoWidth * scale);
        canvas.height = Math.round(video.videoHeight * scale);
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

        const blob = await new Promise<Blob | null>((resolve) =>
          canvas.toBlob((b) => resolve(b), 'image/jpeg', 0.85)
        );
        if (!blob || cancelled || doneRef.current) return;

        const file = new File([blob], `card-scan-${Date.now()}.jpg`, { type: 'image/jpeg' });
        const extracted = await runHighAccuracyOcr(file);
        if (cancelled || doneRef.current) return;

        const hasPhone = Boolean(extracted.phone && extracted.phone.replace(/\D/g, '').length >= 7);
        const hasEmail = Boolean(extracted.email && extracted.email.includes('@'));
        const hasName = Boolean(extracted.full_name && extracted.full_name.trim().length >= 3);
        const hasBiz = Boolean(extracted.business_name && extracted.business_name.trim().length >= 3);
        const score = (hasPhone ? 2 : 0) + (hasEmail ? 2 : 0) + (hasName ? 1 : 0) + (hasBiz ? 1 : 0);

        if (score >= 3 || (hasPhone && hasName) || (hasEmail && hasName)) {
          doneRef.current = true;
          setStatus('detected');
          setHint('Business card details detected! Filling form...');
          if (intervalId !== null) window.clearInterval(intervalId);

          window.setTimeout(() => {
            if (cancelled) return;
            onClose();
            if (onAutoExtract) {
              onAutoExtract(extracted, file);
            } else {
              onCaptureFile(file);
            }
          }, 350);
        } else if (score > 0) {
          setHint('Reading card... keep steady for clearer details.');
        }
      } catch {
        // Silently retry on next frame
      } finally {
        scanningRef.current = false;
      }
    };

    const startCam = async () => {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: 'environment' },
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
        }
        setStatus('scanning');
        intervalId = window.setInterval(() => {
          void runLiveScan();
        }, 900);
        window.setTimeout(() => void runLiveScan(), 450);
      } catch {
        if (!cancelled) {
          setCamError('Camera access denied or unavailable. You can upload a visiting card photo from gallery.');
        }
      }
    };

    void startCam();
    return () => {
      cancelled = true;
      doneRef.current = true;
      if (intervalId !== null) window.clearInterval(intervalId);
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
    };
  }, [open, onClose, onCaptureFile, onAutoExtract]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[70] bg-slate-900/75 flex items-center justify-center ios-modal-overlay"
      role="dialog"
      aria-modal="true"
      aria-label="Auto-Scan Business Card"
    >
      <div className="card w-full max-w-md p-4 sm:p-5 space-y-3.5 ios-modal-card animate-fade-up">
        <div className="flex items-center justify-between pb-2 border-b border-slate-100">
          <div className="min-w-0">
            <h3 className="font-bold text-base text-slate-900 flex items-center gap-1.5">
              <ScanLine className="h-4 w-4 text-blue-700 shrink-0" />
              Live OCR Card Scanner
            </h3>
            <p className="text-[11px] text-slate-500">Auto-reads details — no photo button needed</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl bg-slate-100 text-slate-600 cursor-pointer shrink-0"
            aria-label="Close scanner"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="relative w-full rounded-2xl overflow-hidden bg-slate-900 aspect-[16/10] flex items-center justify-center">
          <video ref={videoRef} playsInline autoPlay muted className="w-full h-full object-cover" />
          {/* Business card target frame */}
          {!camError && (
            <div className="pointer-events-none absolute inset-4 sm:inset-6 rounded-xl border-2 border-white/80 overflow-hidden">
              {status !== 'detected' && (
                <div className="h-0.5 w-full bg-blue-400 shadow-[0_0_12px_#60a5fa] animate-scan-laser" />
              )}
              {status === 'detected' && (
                <div className="absolute inset-0 bg-emerald-500/25 flex items-center justify-center">
                  <CheckCircle2 className="h-10 w-10 text-emerald-300 drop-shadow" />
                </div>
              )}
            </div>
          )}
        </div>

        <div
          className={`p-2.5 rounded-xl text-xs font-medium flex items-center gap-2 ${
            status === 'detected'
              ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
              : 'bg-blue-50 text-blue-800 border border-blue-100'
          }`}
        >
          {status === 'detected' ? (
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
          ) : (
            <span className="h-2 w-2 rounded-full bg-blue-600 animate-pulse shrink-0" />
          )}
          <span>{camError ? 'Camera unavailable' : hint}</span>
        </div>

        {camError && <p className="text-xs text-red-600 bg-red-50 p-2.5 rounded-xl">{camError}</p>}

        <div className="flex gap-2.5">
          <label className="w-full py-2.5 px-4 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 flex items-center justify-center gap-1.5 cursor-pointer">
            <Upload className="h-4 w-4 text-blue-700" /> Upload Card from Gallery
            <input
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) {
                  doneRef.current = true;
                  onClose();
                  onCaptureFile(f);
                }
                e.target.value = '';
              }}
            />
          </label>
        </div>
      </div>
    </div>
  );
}
