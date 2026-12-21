import { FormEvent, useState } from 'react';
import { Flag, X } from 'lucide-react';
import { api } from '../lib/api';

interface ReportUserModalProps {
  open: boolean;
  reportedUserId: string;
  reportedName?: string;
  onClose: () => void;
  onSubmitted?: (message: string) => void;
}

export function ReportUserModal({
  open,
  reportedUserId,
  reportedName,
  onClose,
  onSubmitted,
}: ReportUserModalProps) {
  const [reason, setReason] = useState<'violence' | 'spam' | 'fake_profile' | 'harassment' | 'fraud' | 'other'>('violence');
  const [description, setDescription] = useState('');
  const [evidenceUrl, setEvidenceUrl] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  if (!open) return null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const res = await api<{ message: string }>('/complaints', {
        method: 'POST',
        body: JSON.stringify({
          reportedUserId,
          reason,
          description: description.trim(),
          evidenceUrl: evidenceUrl.trim() || undefined,
        }),
      });
      setDescription('');
      setEvidenceUrl('');
      onSubmitted?.(res.message || 'Report submitted.');
      onClose();
    } catch (err: any) {
      setError(err?.message || 'Could not submit report');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[100] bg-slate-950/70 flex items-center justify-center ios-modal-overlay" role="dialog" aria-modal="true">
      <div className="w-full max-w-md rounded-2xl bg-white p-5 space-y-4 shadow-2xl ios-modal-card animate-fade-up">
        <div className="flex items-start justify-between gap-2 pb-2 border-b border-slate-100">
          <div>
            <h3 className="font-bold text-base text-slate-900 flex items-center gap-1.5">
              <Flag className="h-4 w-4 text-red-600" /> Report {reportedName || 'User'}
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">Our moderation team will review your report confidentially.</p>
          </div>
          <button type="button" onClick={onClose} className="p-1.5 rounded-lg bg-slate-100 cursor-pointer" aria-label="Close">
            <X className="h-4 w-4" />
          </button>
        </div>

        {error && <p className="text-xs text-red-700 bg-red-50 p-2.5 rounded-xl font-semibold">{error}</p>}

        <form onSubmit={handleSubmit} className="space-y-3">
          <div>
            <label className="block text-xs font-semibold mb-1">Reason *</label>
            <select value={reason} onChange={(e) => setReason(e.target.value as any)} className="input-field">
              <option value="violence">Violence / Abuse</option>
              <option value="spam">Spam</option>
              <option value="fake_profile">Fake Profile</option>
              <option value="harassment">Harassment</option>
              <option value="fraud">Fraud</option>
              <option value="other">Other</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">Description *</label>
            <textarea
              required
              minLength={5}
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Describe what happened..."
              className="input-field"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">Evidence URL (optional)</label>
            <input
              type="url"
              value={evidenceUrl}
              onChange={(e) => setEvidenceUrl(e.target.value)}
              placeholder="https://..."
              className="input-field"
            />
          </div>
          <div className="flex gap-2 pt-1">
            <button type="button" onClick={onClose} className="btn-secondary flex-1 py-2.5 text-xs cursor-pointer">
              Cancel
            </button>
            <button type="submit" disabled={submitting} className="flex-1 py-2.5 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold cursor-pointer disabled:opacity-50">
              {submitting ? 'Submitting...' : 'Submit Report'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
