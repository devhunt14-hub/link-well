import { useEffect, useRef, useState } from 'react';
import { Clock } from 'lucide-react';
import { formatTime12h } from '../lib/dateFormat';

interface TimePicker12hProps {
  value: string; // HH:mm (24h internal format)
  onChange: (val: string) => void;
  placeholder?: string;
  required?: boolean;
  className?: string;
}

const HOURS_12 = [12, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
const MINUTES = Array.from({ length: 12 }, (_, i) => String(i * 5).padStart(2, '0'));

function parse24h(val: string): { hour12: number; minute: string; period: 'AM' | 'PM' } {
  const m = String(val || '').match(/^(\d{1,2}):(\d{2})/);
  if (!m) return { hour12: 10, minute: '00', period: 'AM' };
  const h24 = parseInt(m[1], 10);
  const min = m[2];
  const period: 'AM' | 'PM' = h24 >= 12 ? 'PM' : 'AM';
  const hour12 = h24 % 12 || 12;
  return { hour12, minute: min, period };
}

function to24h(hour12: number, minute: string, period: 'AM' | 'PM'): string {
  let h = hour12 % 12;
  if (period === 'PM') h += 12;
  return `${String(h).padStart(2, '0')}:${minute.padStart(2, '0')}`;
}

export function TimePicker12h({
  value,
  onChange,
  placeholder = 'Select time (12h)',
  required,
  className = '',
}: TimePicker12hProps) {
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState<'hour' | 'minute'>('hour');
  const parsed = parse24h(value);
  const [tempHour, setTempHour] = useState(parsed.hour12);
  const [tempMin, setTempMin] = useState(parsed.minute);
  const [tempPeriod, setTempPeriod] = useState<'AM' | 'PM'>(parsed.period);
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const p = parse24h(value);
    setTempHour(p.hour12);
    setTempMin(p.minute);
    setTempPeriod(p.period);
  }, [value]);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [open]);

  const selectHour = (h: number) => {
    setTempHour(h);
    onChange(to24h(h, tempMin, tempPeriod));
    setStep('minute');
  };

  const selectMinute = (m: string) => {
    setTempMin(m);
    onChange(to24h(tempHour, m, tempPeriod));
    setOpen(false);
    setStep('hour');
  };

  const selectPeriod = (p: 'AM' | 'PM') => {
    setTempPeriod(p);
    onChange(to24h(tempHour, tempMin, p));
  };

  return (
    <div ref={wrapRef} className={`relative ${className}`}>
      <input
        type="text"
        readOnly
        required={required}
        value={value ? formatTime12h(value) : ''}
        placeholder={placeholder}
        onClick={() => {
          setStep('hour');
          setOpen((v) => !v);
        }}
        className="input-field pr-9 cursor-pointer bg-white"
      />
      <Clock
        onClick={() => {
          setStep('hour');
          setOpen((v) => !v);
        }}
        className="h-4 w-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 cursor-pointer"
      />

      {open && (
        <div className="absolute z-[120] left-0 mt-1.5 w-64 rounded-2xl bg-white border border-slate-200 shadow-xl p-3 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setStep('hour')}
                className={`px-2 py-1 rounded-lg text-xs font-bold cursor-pointer ${
                  step === 'hour' ? 'bg-blue-700 text-white' : 'bg-slate-100 text-slate-700'
                }`}
              >
                {String(tempHour).padStart(2, '0')}
              </button>
              <span className="text-slate-400 font-bold">:</span>
              <button
                type="button"
                onClick={() => setStep('minute')}
                className={`px-2 py-1 rounded-lg text-xs font-bold cursor-pointer ${
                  step === 'minute' ? 'bg-blue-700 text-white' : 'bg-slate-100 text-slate-700'
                }`}
              >
                {tempMin}
              </button>
            </div>
            <div className="flex items-center gap-1">
              {(['AM', 'PM'] as const).map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => selectPeriod(p)}
                  className={`px-2 py-1 rounded-lg text-[11px] font-bold cursor-pointer ${
                    tempPeriod === p ? 'bg-blue-100 text-blue-800' : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  {p}
                </button>
              ))}
            </div>
          </div>

          {step === 'hour' ? (
            <div>
              <p className="text-[10px] font-semibold uppercase text-slate-400 mb-1.5">Pick Hour</p>
              <div className="grid grid-cols-4 gap-1.5">
                {HOURS_12.map((h) => (
                  <button
                    key={h}
                    type="button"
                    onClick={() => selectHour(h)}
                    className={`py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                      tempHour === h ? 'bg-blue-700 text-white' : 'bg-slate-50 text-slate-800 hover:bg-blue-50'
                    }`}
                  >
                    {h}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div>
              <p className="text-[10px] font-semibold uppercase text-slate-400 mb-1.5">Pick Minute</p>
              <div className="grid grid-cols-4 gap-1.5">
                {MINUTES.map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => selectMinute(m)}
                    className={`py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                      tempMin === m ? 'bg-blue-700 text-white' : 'bg-slate-50 text-slate-800 hover:bg-blue-50'
                    }`}
                  >
                    {m}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
