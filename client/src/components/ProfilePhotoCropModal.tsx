import { PointerEvent, useEffect, useRef, useState } from 'react';
import { Check, Minus, Plus, RotateCw, X } from 'lucide-react';

interface ProfilePhotoCropModalProps {
  open: boolean;
  file: File | null;
  onCancel: () => void;
  onApply: (dataUrl: string) => void;
  outputSize?: number;
  maxDataUrlBytes?: number;
}

const CROP_VIEW_SIZE = 280;

export function ProfilePhotoCropModal({
  open,
  file,
  onCancel,
  onApply,
  outputSize = 420,
  maxDataUrlBytes = 350_000,
}: ProfilePhotoCropModalProps) {
  const [imgSrc, setImgSrc] = useState<string | null>(null);
  const [imgEl, setImgEl] = useState<HTMLImageElement | null>(null);
  const [zoom, setZoom] = useState(1);
  const [rotation, setRotation] = useState(0);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const dragRef = useRef<{ active: boolean; startX: number; startY: number; origX: number; origY: number }>({
    active: false,
    startX: 0,
    startY: 0,
    origX: 0,
    origY: 0,
  });

  useEffect(() => {
    if (!open || !file) {
      setImgSrc(null);
      setImgEl(null);
      return;
    }
    const url = URL.createObjectURL(file);
    setImgSrc(url);
    setZoom(1);
    setRotation(0);
    setOffset({ x: 0, y: 0 });

    const image = new Image();
    image.onload = () => setImgEl(image);
    image.src = url;

    return () => URL.revokeObjectURL(url);
  }, [open, file]);

  if (!open || !imgSrc) return null;

  const baseScale = imgEl
    ? Math.max(
        CROP_VIEW_SIZE / (rotation % 180 === 0 ? imgEl.naturalWidth : imgEl.naturalHeight),
        CROP_VIEW_SIZE / (rotation % 180 === 0 ? imgEl.naturalHeight : imgEl.naturalWidth)
      )
    : 1;

  const handlePointerDown = (e: PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      active: true,
      startX: e.clientX,
      startY: e.clientY,
      origX: offset.x,
      origY: offset.y,
    };
  };

  const handlePointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current.active) return;
    const dx = e.clientX - dragRef.current.startX;
    const dy = e.clientY - dragRef.current.startY;
    setOffset({
      x: dragRef.current.origX + dx,
      y: dragRef.current.origY + dy,
    });
  };

  const handlePointerUp = () => {
    dragRef.current.active = false;
  };

  const handleApply = () => {
    if (!imgEl) return;
    const canvas = document.createElement('canvas');
    canvas.width = outputSize;
    canvas.height = outputSize;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const ratio = outputSize / CROP_VIEW_SIZE;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, outputSize, outputSize);
    ctx.save();
    ctx.translate(outputSize / 2 + offset.x * ratio, outputSize / 2 + offset.y * ratio);
    ctx.rotate((rotation * Math.PI) / 180);
    const drawScale = baseScale * zoom * ratio;
    ctx.scale(drawScale, drawScale);
    ctx.drawImage(imgEl, -imgEl.naturalWidth / 2, -imgEl.naturalHeight / 2);
    ctx.restore();

    let quality = 0.88;
    let dataUrl = canvas.toDataURL('image/jpeg', quality);
    while (dataUrl.length > maxDataUrlBytes && quality > 0.35) {
      quality -= 0.08;
      dataUrl = canvas.toDataURL('image/jpeg', quality);
    }
    onApply(dataUrl);
  };

  return (
    <div
      className="fixed inset-0 z-[80] bg-slate-900/80 flex items-center justify-center ios-modal-overlay"
      role="dialog"
      aria-modal="true"
      aria-label="Adjust profile photo"
    >
      <div className="bg-white rounded-2xl w-full max-w-sm p-4 sm:p-5 space-y-4 shadow-2xl ios-modal-card animate-fade-up">
        <div className="flex items-center justify-between pb-2 border-b border-slate-100">
          <div>
            <h3 className="font-bold text-base text-slate-900">Adjust Profile Photo</h3>
            <p className="text-[11px] text-slate-500">Drag to reposition &amp; zoom to fit</p>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="p-2 rounded-xl bg-slate-100 text-slate-600 cursor-pointer"
            aria-label="Close"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Instagram-style square viewport with circular crop guide */}
        <div className="flex justify-center">
          <div
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            className="relative overflow-hidden rounded-2xl bg-slate-900 touch-none select-none cursor-grab active:cursor-grabbing"
            style={{ width: CROP_VIEW_SIZE, height: CROP_VIEW_SIZE }}
          >
            {imgEl && (
              <img
                src={imgSrc}
                alt="Crop preview"
                draggable={false}
                className="pointer-events-none absolute left-1/2 top-1/2 max-w-none"
                style={{
                  width: imgEl.naturalWidth,
                  height: imgEl.naturalHeight,
                  transform: `translate(-50%, -50%) translate(${offset.x}px, ${offset.y}px) rotate(${rotation}deg) scale(${baseScale * zoom})`,
                  transformOrigin: 'center center',
                }}
              />
            )}
            {/* Circular mask overlay */}
            <div
              className="pointer-events-none absolute inset-0 rounded-full border-2 border-white/90"
              style={{ boxShadow: '0 0 0 9999px rgba(15, 23, 42, 0.48)' }}
            />
          </div>
        </div>

        {/* Zoom & Rotate controls */}
        <div className="space-y-2.5">
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(1, Number((z - 0.15).toFixed(2))))}
              className="p-2 rounded-lg bg-slate-100 text-slate-700 cursor-pointer"
              aria-label="Zoom out"
            >
              <Minus className="h-4 w-4" />
            </button>
            <input
              type="range"
              min={1}
              max={3}
              step={0.02}
              value={zoom}
              onChange={(e) => setZoom(Number(e.target.value))}
              className="flex-1 accent-blue-700"
              aria-label="Zoom"
            />
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(3, Number((z + 0.15).toFixed(2))))}
              className="p-2 rounded-lg bg-slate-100 text-slate-700 cursor-pointer"
              aria-label="Zoom in"
            >
              <Plus className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => {
                setRotation((r) => (r + 90) % 360);
                setOffset({ x: 0, y: 0 });
              }}
              className="p-2 rounded-lg bg-blue-50 text-blue-700 cursor-pointer"
              title="Rotate 90°"
              aria-label="Rotate"
            >
              <RotateCw className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="flex gap-2.5 pt-1">
          <button
            type="button"
            onClick={onCancel}
            className="flex-1 py-2.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleApply}
            className="btn-primary flex-1 py-2.5 text-xs gap-1.5 cursor-pointer"
          >
            <Check className="h-4 w-4" /> Use Photo
          </button>
        </div>
      </div>
    </div>
  );
}
