import { LucideIcon } from 'lucide-react';

interface StatCardProps {
  label: string;
  value: string | number;
  icon: LucideIcon;
  tone?: 'default' | 'success' | 'danger' | 'warning';
  loading?: boolean;
  onClick?: () => void;
}

export function StatCard({ label, value, icon: Icon, tone = 'default', loading, onClick }: StatCardProps) {
  const toneClasses =
    tone === 'danger'
      ? 'text-red-600'
      : tone === 'success'
      ? 'text-emerald-600'
      : tone === 'warning'
      ? 'text-amber-600'
      : 'text-slate-900';

  const iconBg =
    tone === 'danger'
      ? 'bg-red-50 text-red-600'
      : tone === 'success'
      ? 'bg-emerald-50 text-emerald-600'
      : tone === 'warning'
      ? 'bg-amber-50 text-amber-600'
      : 'bg-slate-100 text-slate-700';

  const Tag = onClick ? 'button' : 'div';

  return (
    <Tag
      type={onClick ? 'button' : undefined}
      onClick={onClick}
      className={`w-full text-left rounded-2xl border border-slate-200 bg-white p-4 shadow-sm transition ${
        onClick ? 'cursor-pointer hover:border-slate-400' : ''
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 truncate">
          {label}
        </span>
        <span className={`h-8 w-8 rounded-xl flex items-center justify-center shrink-0 ${iconBg}`}>
          <Icon className="h-4 w-4" />
        </span>
      </div>
      <div className={`mt-2 text-2xl font-extrabold tabular-nums ${toneClasses}`}>
        {loading ? <span className="inline-block h-7 w-16 rounded-lg bg-slate-200 animate-pulse" /> : value}
      </div>
    </Tag>
  );
}
