import { useMotion } from './motion';
import { useBrand, mediaUrl } from '@/lib/brand';
import { forwardRef, useId, useState, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes } from 'react';
import { AnimatePresence, motion, } from 'framer-motion';
import { AlertCircle, CheckCircle2, Eye, EyeOff, Loader2 } from 'lucide-react';

export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ');

export function Ambient({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cx('ambient relative min-h-screen', className)}>{children}</div>;
}

export function GlassCard({ children, className, strong, role, 'aria-label': ariaLabel }: { children: ReactNode; className?: string; strong?: boolean; role?: string; 'aria-label'?: string }) {
  return <div role={role} aria-label={ariaLabel} className={cx(strong ? 'glass-strong' : 'glass', 'rounded-glass', className)}>{children}</div>;
}

type BtnProps = ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'gold' | 'ghost'; loading?: boolean };
export const Button = forwardRef<HTMLButtonElement, BtnProps>(function Button({ variant = 'primary', loading, children, disabled, className, ...rest }, ref) {
  return (
    <motion.button
      ref={ref as never}
      whileTap={{ scale: 0.98 }}
      className={cx(variant === 'primary' ? 'btn-primary' : variant === 'gold' ? 'btn-gold' : 'btn-ghost', className)}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      {...(rest as object)}
    >
      {loading && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
      {children}
    </motion.button>
  );
});

type FieldProps = InputHTMLAttributes<HTMLInputElement> & { label: string; error?: string; hint?: string };
export const TextField = forwardRef<HTMLInputElement, FieldProps>(function TextField({ label, error, hint, id, className, type, ...rest }, ref) {
  const gen = useId();
  const fid = id ?? gen;
  const [show, setShow] = useState(false);
  const isPw = type === 'password';
  return (
    <div className={className}>
      <label htmlFor={fid} className="mb-1.5 block text-sm font-medium">{label}</label>
      <div className="relative">
        <input
          ref={ref}
          id={fid}
          type={isPw && show ? 'text' : type}
          className={cx('field', isPw && 'pr-12')}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${fid}-err` : hint ? `${fid}-hint` : undefined}
          {...rest}
        />
        {isPw && (
          <button type="button" onClick={() => setShow((s) => !s)} aria-label={show ? 'Hide password' : 'Show password'} aria-pressed={show}
            className="absolute right-2 top-1/2 grid h-9 w-9 -translate-y-1/2 place-items-center rounded-lg text-[var(--muted)] hover:bg-black/5">
            <AnimatePresence mode="wait" initial={false}>
              <motion.span key={show ? 'off' : 'on'} initial={{ opacity: 0, scale: 0.7 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.7 }} transition={{ duration: 0.12 }}>
                {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </motion.span>
            </AnimatePresence>
          </button>
        )}
      </div>
      {error ? <p id={`${fid}-err`} role="alert" className="mt-1.5 flex items-center gap-1 text-xs text-[#B3303A]"><AlertCircle className="h-3.5 w-3.5" />{error}</p>
        : hint ? <p id={`${fid}-hint`} className="mt-1.5 text-xs text-[var(--muted)]">{hint}</p> : null}
    </div>
  );
});

type SelProps = SelectHTMLAttributes<HTMLSelectElement> & { label: string; error?: string; options: { value: string; label: string }[]; placeholder?: string };
export function SelectField({ label, error, options, placeholder, className, id, ...rest }: SelProps) {
  const gen = useId();
  const fid = id ?? gen;
  return (
    <div className={className}>
      <label htmlFor={fid} className="mb-1.5 block text-sm font-medium">{label}</label>
      <select id={fid} className="field appearance-none" aria-invalid={error ? true : undefined} {...rest}>
        {placeholder && <option value="">{placeholder}</option>}
        {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
      {error && <p role="alert" className="mt-1.5 text-xs text-[#B3303A]">{error}</p>}
    </div>
  );
}

export function Chips({ options, value, onChange, label }: { options: string[]; value: string[]; onChange: (v: string[]) => void; label: string }) {
  const toggle = (o: string) => onChange(value.includes(o) ? value.filter((x) => x !== o) : [...value, o]);
  return (
    <fieldset>
      <legend className="mb-2 text-sm font-medium">{label}</legend>
      <div className="flex flex-wrap gap-2">
        {options.map((o) => {
          const on = value.includes(o);
          return (
            <button key={o} type="button" aria-pressed={on} onClick={() => toggle(o)}
              className={cx('rounded-full border px-3.5 py-2 text-sm transition min-h-[40px]', on ? 'border-forest bg-forest text-ivory' : 'glass-solid hover:border-gold')}>
              {o}
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}

export function Banner({ kind, children }: { kind: 'error' | 'success' | 'info'; children: ReactNode }) {
  const Icon = kind === 'success' ? CheckCircle2 : AlertCircle;
  const tone = kind === 'error' ? 'border-[#B3303A]/40 bg-[#B3303A]/10 text-[#8A2530]' : kind === 'success' ? 'border-forest/30 bg-forest/10 text-forest' : 'border-gold/50 bg-gold/15';
  return (
    <motion.div initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} role={kind === 'error' ? 'alert' : 'status'}
      className={cx('flex items-start gap-2 rounded-xl border px-3.5 py-3 text-sm', tone)}>
      <Icon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden /> <div>{children}</div>
    </motion.div>
  );
}

export function Skeleton({ className }: { className?: string }) { return <div className={cx('skeleton', className)} aria-hidden />; }

export function EmptyState({ icon, title, body, action }: { icon: ReactNode; title: string; body?: string; action?: ReactNode }) {
  return (
    <div className="grid place-items-center gap-2 rounded-glass border border-dashed border-[var(--glass-border)] px-6 py-10 text-center">
      <div className="grid h-12 w-12 place-items-center rounded-2xl bg-sage text-forest">{icon}</div>
      <h2 className="text-lg">{title}</h2>
      {body && <p className="max-w-sm text-sm text-[var(--muted)]">{body}</p>}
      {action}
    </div>
  );
}

export function Logo({ light }: { light?: boolean }) {
  const brand = useBrand();
  const pick = (light ? brand.slots?.logo_dark : undefined) ?? brand.slots?.logo_light;
  if (pick) return <img src={mediaUrl(pick.path)} alt={pick.alt || brand.site_name || 'DAIRA'} className="h-9 w-auto max-w-[200px] object-contain" />;
  return (
    <div className="flex items-center gap-2.5">
      <svg width="30" height="30" viewBox="0 0 32 32" aria-hidden>
        <circle cx="16" cy="16" r="13" fill="none" stroke={light ? '#649BE8' : '#2058A5'} strokeWidth="2.5" />
        <circle cx="16" cy="16" r="5" fill="#649BE8" />
        <circle cx="25" cy="10" r="2.5" fill={light ? '#D8E8FF' : '#2058A5'} />
      </svg>
      <span className={cx('font-display text-xl font-semibold tracking-wide', light ? 'text-ivory' : 'text-forest')}>DAIRA</span>
    </div>
  );
}

export function useMotionSafe() {
  const { m } = useMotion();
  const reduce = !m.enabled;
  return { reduce, t: (d: number) => (reduce ? 0 : d * (m.scale || 1)) };
}
