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
      ? 'text-red-600 dark:text-red-400'
      : tone === 'success'
      ? 'text-emerald-600 dark:text-emerald-400'
      : tone === 'warning'
      ? 'text-amber-600 dark:text-amber-400'
      : 'text-slate-900 dark:text-white';

  const iconBg =
    tone === 'danger'
      ? 'bg-red-50 text-red-600 dark:bg-red-950/60 dark:text-red-400'
      : tone === 'success'
      ? 'bg-emerald-50 text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-400'
      : tone === 'warning'
      ? 'bg-amber-50 text-amber-600 dark:bg-amber-950/60 dark:text-amber-400'
      : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300';

  const Tag = onClick ? 'button' : 'div';

  return (
    <Tag
      type={onClick ? 'button' : undefined}
      onClick={onClick}
      className={`w-full text-left rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-sm transition ${
        onClick ? 'cursor-pointer hover:border-slate-400 dark:hover:border-slate-600' : ''
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 truncate">
          {label}
        </span>
        <span className={`h-8 w-8 rounded-xl flex items-center justify-center shrink-0 ${iconBg}`}>
          <Icon className="h-4 w-4" />
        </span>
      </div>
      <div className={`mt-2 text-2xl font-extrabold tabular-nums ${toneClasses}`}>
        {loading ? <span className="inline-block h-7 w-16 rounded-lg bg-slate-200 dark:bg-slate-800 animate-pulse" /> : value}
      </div>
    </Tag>
  );
}
