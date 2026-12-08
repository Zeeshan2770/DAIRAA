import { Link } from 'react-router-dom';
import type { CSSProperties, ElementType, ReactNode } from 'react';
import { ArrowRight } from 'lucide-react';
import { cx } from '@/ui/primitives';
import { useAuth } from '@/lib/auth';
import { useProfilePhoto } from '@/lib/profilePhoto';

/** Shared dashboard building blocks. Student and mentor pages compose these differently; nothing here knows about roles. */

export type Surface = 'glass' | 'elevated' | 'solid';
const SURFACE: Record<Surface, string> = { glass: 'gl', elevated: 'gl-elev', solid: 'gl-solid' };

/** Standard glass for overviews, elevated for the key section, solid wherever text or forms must be easy to read. */
export function GlassPanel({ surface = 'glass', as, className, children, i, ...rest }: { surface?: Surface; as?: ElementType; className?: string; children: ReactNode; i?: number } & Record<string, unknown>) {
  const Tag = (as ?? 'section') as ElementType;
  return <Tag className={cx(SURFACE[surface], 'dash-rise p-5', className)} style={{ '--i': i ?? 0 } as CSSProperties} {...rest}>{children}</Tag>;
}

export function SectionHead({ id, eyebrow, title, to, linkLabel }: { id?: string; eyebrow?: string; title: string; to?: string; linkLabel?: string }) {
  return (
    <div className="mb-4 flex flex-wrap items-end justify-between gap-2">
      <div>{eyebrow && <p className="dash-eyebrow">{eyebrow}</p>}<h2 id={id} className="t-card text-[var(--heading)]">{title}</h2></div>
      {to && <Link to={to} className="inline-flex min-h-[44px] items-center gap-1 text-sm font-semibold text-accent hover:underline">{linkLabel ?? 'See all'}<ArrowRight className="h-4 w-4" aria-hidden /></Link>}
    </div>
  );
}

export function PageIntro({ eyebrow, title, lead, actions, children }: { eyebrow: string; title: string; lead: string; actions?: ReactNode; children?: ReactNode }) {
  return (
    <header className="persona-hero dash-rise gl-elev overflow-hidden p-6 sm:p-8">
      <p className="dash-eyebrow">{eyebrow}</p>
      <h1 className="mt-1 text-3xl text-[var(--heading)] sm:text-4xl">{title}</h1>
      <p className="mt-2 max-w-2xl text-[var(--fg)]">{lead}</p>
      {actions && <div className="mt-5 flex flex-wrap gap-2">{actions}</div>}
      {children}
    </header>
  );
}

export function Avatar({ name, src, size = 48 }: { name: string; src?: string | null; size?: number }) {
  const initials = name.trim().split(/\s+/).slice(0, 2).map((p) => p[0]?.toUpperCase()).join('') || '?';
  const style = { width: size, height: size, fontSize: size * 0.36 } as CSSProperties;
  return src
    ? <img src={src} alt="" loading="lazy" className="shrink-0 rounded-full object-cover" style={style} />
    : <span aria-hidden className="grid shrink-0 place-items-center rounded-full bg-forest font-semibold text-ivory" style={style}>{initials}</span>;
}

/** Someone's uploaded photo (private bucket, short-lived address), else their old picture address, else initials. */
export function PhotoAvatar({ name, path, fallback, size = 48 }: { name: string; path?: string | null; fallback?: string | null; size?: number }) {
  const url = useProfilePhoto(path);
  return <Avatar name={name} src={url ?? fallback} size={size} />;
}

/** The signed-in person's own avatar: their uploaded photo, else the old picture address, else initials. */
export function MyAvatar({ size = 48 }: { size?: number }) {
  const { profile } = useAuth();
  const photo = useProfilePhoto(profile?.avatar_path);
  return <Avatar name={profile?.full_name ?? ''} src={photo ?? profile?.avatar_url} size={size} />;
}

const TONES = {
  neutral: 'bg-[var(--bg-2)] text-[var(--heading)]',
  info: 'bg-[#DCEBFF] text-[#183B63]',
  success: 'bg-[#DDF5E9] text-[#0C5A39]',
  warning: 'bg-[#FFF0CF] text-[#6B4A06]',
  danger: 'bg-[#FDE2E4] text-[#8A1F2B]',
} as const;
export type Tone = keyof typeof TONES;
/** Status is always text as well as colour. */
export function StatusBadge({ tone = 'neutral', children }: { tone?: Tone; children: ReactNode }) {
  return <span className={cx('inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold', TONES[tone])}>{children}</span>;
}

const BOOKING_TONE: Record<string, [string, Tone]> = {
  pending: ['Waiting for the mentor', 'warning'], awaiting_payment: ['Payment needed', 'warning'], payment_verification: ['Payment being checked', 'info'],
  confirmed: ['Confirmed', 'success'], cancelled: ['Cancelled', 'neutral'], completed: ['Completed', 'success'], no_show: ['Did not attend', 'danger'], refunded: ['Refunded', 'neutral'],
};
export function BookingStatus({ status, mentorView }: { status: string; mentorView?: boolean }) {
  const [label, tone] = BOOKING_TONE[status] ?? [status.replace(/_/g, ' '), 'neutral' as Tone];
  return <StatusBadge tone={tone}>{mentorView && status === 'pending' ? 'Needs your answer' : label}</StatusBadge>;
}

export function ProgressRing({ value, label, size = 96 }: { value: number; label: string; size?: number }) {
  const r = (size - 12) / 2; const c = 2 * Math.PI * r; const off = c * (1 - Math.min(Math.max(value, 0), 100) / 100);
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }} role="img" aria-label={`${label}: ${value}%`}>
      <svg width={size} height={size} className="-rotate-90" aria-hidden>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--glass-border)" strokeWidth="9" />
        <circle className="ring-fill" cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--forest)" strokeWidth="9" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={off} />
      </svg>
      <span className="absolute inset-0 grid place-items-center font-display text-xl font-semibold text-[var(--heading)]">{value}%</span>
    </div>
  );
}

export function TextEmpty({ children, to, cta }: { children: ReactNode; to?: string; cta?: string }) {
  return <div className="rounded-xl border border-dashed border-[var(--glass-border)] p-4 text-sm text-[var(--muted)]"><p>{children}</p>{to && cta && <Link to={to} className="mt-2 inline-flex min-h-[44px] items-center font-semibold text-accent hover:underline">{cta}</Link>}</div>;
}

export type TimelineEvent = { id: string; title: string; at: string; to?: string; detail?: string };
export function ActivityTimeline({ events, empty }: { events: TimelineEvent[]; empty: string }) {
  if (!events.length) return <TextEmpty>{empty}</TextEmpty>;
  return (
    <ol className="relative grid gap-4 border-l border-[var(--glass-border)] pl-5">
      {events.map((e) => {
        const body = <><span className="block text-sm font-medium text-[var(--heading)]">{e.title}</span>{e.detail && <span className="block text-sm text-[var(--muted)]">{e.detail}</span>}<time dateTime={e.at} className="block text-xs text-[var(--muted)]">{new Date(e.at).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}</time></>;
        return <li key={e.id} className="relative"><span aria-hidden className="absolute -left-[26px] top-1.5 h-2.5 w-2.5 rounded-full bg-forest ring-4 ring-[var(--bg)]" />{e.to ? <Link to={e.to} className="block hover:underline">{body}</Link> : <div>{body}</div>}</li>;
      })}
    </ol>
  );
}

export function StatTile({ label, value, hint, to, attention }: { label: string; value: number | null; hint?: string; to?: string; attention?: boolean }) {
  const inner = <><p className="dash-eyebrow">{label}</p><p className="mt-1 font-display text-3xl font-semibold text-[var(--heading)]">{value === null ? '—' : value}</p>{hint && <p className="mt-1 text-xs text-[var(--muted)]">{hint}</p>}</>;
  const cls = cx('gl-solid gl-lift block h-full p-4', attention && value ? 'ring-1 ring-[#D99A25]' : '');
  return to ? <Link to={to} className={cls} aria-label={`${label}: ${value ?? 'unavailable'}`}>{inner}</Link> : <div className={cls}>{inner}</div>;
}
