import { Link } from 'react-router-dom';
import type { ReactNode } from 'react';
import { ArrowRight } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { GlassCard } from '@/ui/primitives';

/** Exact row count under the signed-in person's row-level security. null = could not be read (shown as a dash, never as zero). */
export async function count(table: string, filter?: (q: any) => any): Promise<number | null> { // eslint-disable-line @typescript-eslint/no-explicit-any
  let q = supabase.from(table).select('id', { count: 'exact', head: true });
  if (filter) q = filter(q);
  const { count: n, error } = await q;
  return error ? null : n ?? 0;
}

import { CountUp } from '@/ui/motion';
export function Header({ title, lead, actions }: { title: string; lead: string; actions?: ReactNode }) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-3">
      <div><h1 className="t-admin-title text-[var(--heading)]">{title}</h1><p className="mt-1 max-w-2xl text-sm text-[var(--muted)]">{lead}</p></div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </header>
  );
}

export function Tile({ label, value, to, tone, hint }: { label: string; value: number | null; to?: string; tone?: 'attention'; hint?: string }) {
  const body = (
    <GlassCard className={`h-full p-4 ${tone === 'attention' && value ? 'ring-1 ring-[#D99A25]' : ''}`}>
      <p className="text-xs font-medium uppercase tracking-wide text-[var(--muted)]">{label}</p>
      <p className="mt-1 font-display text-3xl font-semibold text-[var(--heading)]">{value === null ? '—' : <CountUp value={value} />}</p>
      {hint && <p className="mt-1 text-xs text-[var(--muted)]">{hint}</p>}
    </GlassCard>
  );
  return to ? <Link to={to} className="block rounded-2xl focus-visible:outline focus-visible:outline-2" aria-label={`${label}: ${value ?? 'unavailable'}`}>{body}</Link> : body;
}

export function Panel({ title, to, linkLabel, children }: { title: string; to?: string; linkLabel?: string; children: ReactNode }) {
  return (
    <GlassCard className="p-4">
      <div className="mb-3 flex items-center justify-between gap-2"><h2 className="t-card">{title}</h2>{to && <Link to={to} className="inline-flex items-center gap-1 text-sm font-medium text-forest hover:underline">{linkLabel ?? 'Open'} <ArrowRight className="h-3.5 w-3.5" aria-hidden /></Link>}</div>
      {children}
    </GlassCard>
  );
}

export const Empty = ({ text }: { text: string }) => <p className="text-sm text-[var(--muted)]">{text}</p>;
export const fmt = (iso: string) => new Date(iso).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });
export const day = (iso: string) => new Date(iso).toLocaleDateString([], { dateStyle: 'medium' });
export function Grid({ children, cols = 4 }: { children: ReactNode; cols?: 2 | 3 | 4 }) {
  return <div className={`grid gap-3 ${cols === 4 ? 'grid-cols-2 lg:grid-cols-4' : cols === 3 ? 'grid-cols-2 lg:grid-cols-3' : 'sm:grid-cols-2'}`}>{children}</div>;
}
