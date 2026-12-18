import { useEffect, useRef, useState } from 'react';
import { Camera, Upload, X } from 'lucide-react';

export function CameraOcrModal({
  open,
  onClose,
  onCaptureFile,
}: {
  open: boolean;
  onClose: () => void;
  onCaptureFile: (file: File) => void;
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [camError, setCamError] = useState('');

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setCamError('');

    const startCam = async () => {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' } },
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
      } catch {
        if (!cancelled) {
          setCamError('Camera access denied or unavailable. You can upload a visiting card photo from gallery.');
        }
      }
    };

    void startCam();
    return () => {
      cancelled = true;
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
    };
  }, [open]);

  if (!open) return null;

  const captureFrame = () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth) return;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    canvas.toBlob(
      (blob) => {
        if (blob) {
          const file = new File([blob], `card-${Date.now()}.jpg`, { type: 'image/jpeg' });
          onClose();
          onCaptureFile(file);
        }
      },
      'image/jpeg',
      0.9
    );
  };

  return (
    <div className="fixed inset-0 z-[70] bg-slate-900/75 flex items-center justify-center p-4">
      <div className="card w-full max-w-md p-5 space-y-3.5 animate-fade-up">
        <div className="flex items-center justify-between pb-2 border-b border-slate-100">
          <h3 className="font-bold text-base text-slate-900">OCR Visiting Card</h3>
          <button type="button" onClick={onClose} className="p-1.5 rounded-xl bg-slate-100 cursor-pointer">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="w-full rounded-2xl overflow-hidden bg-slate-900 aspect-video flex items-center justify-center">
          <video ref={videoRef} playsInline muted className="w-full h-full object-cover" />
        </div>

        {camError && <p className="text-xs text-red-600 bg-red-50 p-2.5 rounded-xl">{camError}</p>}

        <div className="flex gap-2.5">
          <button
            type="button"
            onClick={captureFrame}
            disabled={Boolean(camError)}
            className="btn-primary flex-1 py-2.5 text-xs flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <Camera className="h-4 w-4" /> Capture & Scan OCR
          </button>
          <label className="px-4 py-2.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 flex items-center justify-center gap-1.5 cursor-pointer">
            <Upload className="h-4 w-4 text-blue-700" /> Gallery
            <input
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) {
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
