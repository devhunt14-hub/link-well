type StatusVariant = 'success' | 'danger' | 'warning' | 'info' | 'neutral';

const VARIANT_CLASSES: Record<StatusVariant, string> = {
  success: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300',
  danger: 'bg-red-100 text-red-700 dark:bg-red-950/70 dark:text-red-300',
  warning: 'bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300',
  info: 'bg-blue-100 text-blue-800 dark:bg-blue-950/70 dark:text-blue-300',
  neutral: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
};

export function StatusTag({ label, variant = 'neutral' }: { label: string; variant?: StatusVariant }) {
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wide whitespace-nowrap ${VARIANT_CLASSES[variant]}`}>
      {label}
    </span>
  );
}
