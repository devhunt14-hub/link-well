import { useRef, useState } from 'react';
import { ImagePlus, Trash2, UploadCloud } from 'lucide-react';
import { useAuthStore } from '../../store/authStore';

interface LogoUploaderProps {
  label: string;
  target: 'app_logo_url' | 'partner_logo_url';
  value: string;
  onChange: (url: string) => void;
  onUploaded?: (url: string) => void;
}

export function LogoUploader({ label, target, value, onChange, onUploaded }: LogoUploaderProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');
  const token = useAuthStore((s) => s.token);

  const handleFile = async (file: File) => {
    setError('');
    if (!['image/png', 'image/jpeg', 'image/svg+xml', 'image/webp'].includes(file.type)) {
      setError('Only PNG, JPG, SVG, or WebP files are allowed.');
      return;
    }
    if (file.size > 1 * 1024 * 1024) {
      setError('Logo must be 1 MB or smaller.');
      return;
    }

    setUploading(true);
    try {
      const formData = new FormData();
      formData.append('logo', file);
      formData.append('target', target);

      const res = await fetch('/api/admin/uploads/logo', {
        method: 'POST',
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
        credentials: 'include',
        body: formData,
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error || 'Upload failed');
      onChange(json.url);
      onUploaded?.(json.url);
    } catch (err: any) {
      setError(err?.message || 'Upload failed');
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950/60 p-4 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-bold text-slate-800 dark:text-slate-200">{label}</span>
        <span className="text-[11px] text-slate-500">PNG / JPG / SVG / WebP, max 1 MB</span>
      </div>

      <div className="flex flex-col sm:flex-row sm:items-center gap-4">
        <div className="h-16 w-16 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 flex items-center justify-center overflow-hidden shrink-0">
          {value ? (
            <img src={value} alt={label} className="h-full w-full object-contain p-1" />
          ) : (
            <ImagePlus className="h-6 w-6 text-slate-400" />
          )}
        </div>

        <div className="flex-1 space-y-2 min-w-0">
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={uploading}
              onClick={() => inputRef.current?.click()}
              className="px-3.5 py-2 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <UploadCloud className="h-4 w-4" />
              {uploading ? 'Uploading...' : value ? 'Replace Logo' : 'Upload Logo'}
            </button>
            {value && (
              <button
                type="button"
                onClick={() => onChange('')}
                className="px-3 py-2 rounded-xl bg-red-50 dark:bg-red-950/50 text-red-700 dark:text-red-300 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" /> Remove
              </button>
            )}
          </div>
          <input
            ref={inputRef}
            type="file"
            accept="image/png,image/jpeg,image/svg+xml,image/webp"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void handleFile(file);
              e.target.value = '';
            }}
          />
          <input
            value={value}
            onChange={(e) => onChange(e.target.value)}
            placeholder="Or paste logo URL..."
            className="input-field text-xs dark:bg-slate-900 dark:border-slate-700 dark:text-white"
          />
        </div>
      </div>

      {error && <p className="text-xs text-red-600 dark:text-red-400 font-semibold">{error}</p>}
    </div>
  );
}
