import { useEffect, useId, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronDown, ExternalLink } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { useSeo } from '@/lib/seo';
import pages from '@/content/publicPages.json';
import { PublicShell } from './PublicPages';

export type PublicMentor = { id: string; slug: string; full_name: string; headline: string; bio: string; expertise: string[]; languages: string[]; photo_path: string | null; photo_alt: string | null; profile_url: string | null; is_featured: boolean };

async function load(limit?: number): Promise<PublicMentor[]> {
  const { supabase } = await import('@/lib/supabase');
  let q = supabase.from('public_mentors').select('id,slug,full_name,headline,bio,expertise,languages,photo_path,photo_alt,profile_url,is_featured').eq('is_published', true).order('is_featured', { ascending: false }).order('sort_order').order('full_name');
  if (limit) q = q.limit(limit);
  const { data, error } = await q; if (error) throw error; return (data ?? []) as PublicMentor[];
}

export function useMentors(limit?: number) {
  const [state, setState] = useState<{ rows: PublicMentor[]; loading: boolean; error: boolean }>({ rows: [], loading: true, error: false });
  useEffect(() => { let off = false; load(limit).then((rows) => !off && setState({ rows, loading: false, error: false })).catch(() => !off && setState({ rows: [], loading: false, error: true })); return () => { off = true; }; }, [limit]);
  return state;
}

export function photoUrl(path: string | null): string | null {
  if (!path) return null;
  const base = import.meta.env.VITE_SUPABASE_URL as string | undefined;
  return base ? `${base.replace(/\/$/, '')}/storage/v1/object/public/mentor-photos/${path}` : null;
}

const BIO_SHORT = 120; // characters shown before "See more"
const TAGS_SHORT = 3;

/** Compact by default: photo, name, headline, a short bio and three tags. "See more" reveals the rest in place. */
export function MentorCard({ m, level = 3 }: { m: PublicMentor; level?: 2 | 3 }) {
  const H = `h${level}` as 'h2' | 'h3';
  const [open, setOpen] = useState(false);
  const uid = useId();
  const src = photoUrl(m.photo_path); const initials = m.full_name.split(/\s+/).map((x) => x[0]).slice(0, 2).join('').toUpperCase();
  const longBio = m.bio.length > BIO_SHORT;
  const hiddenTags = Math.max(0, m.expertise.length - TAGS_SHORT);
  const hasMore = longBio || hiddenTags > 0 || m.languages.length > 0 || !!m.profile_url;
  const bio = open || !longBio ? m.bio : `${m.bio.slice(0, BIO_SHORT).replace(/\s+\S*$/, '')}…`;
  const tags = open ? m.expertise : m.expertise.slice(0, TAGS_SHORT);
  return (
    <article className="glass flex h-full flex-col gap-3 rounded-glass p-4">
      <div className="flex items-center gap-3">
        {src ? <img src={src} alt={m.photo_alt || `Photo of ${m.full_name}`} width={56} height={56} loading="lazy" decoding="async" className="h-14 w-14 shrink-0 rounded-full border border-[var(--glass-border)] object-cover" />
          : <span aria-hidden className="grid h-14 w-14 shrink-0 place-items-center rounded-full bg-sage text-lg font-semibold text-forest">{initials}</span>}
        <div className="min-w-0"><H className="text-base leading-snug">{m.full_name}</H>{m.headline && <p className={`text-sm text-[var(--muted)] ${open ? '' : 'line-clamp-2'}`}>{m.headline}</p>}</div>
      </div>
      {m.bio && <p id={`${uid}-bio`} className="text-sm">{bio}</p>}
      {tags.length > 0 && <ul className="flex flex-wrap gap-1.5" aria-label="Expertise">{tags.map((x) => <li key={x} className="rounded-full bg-sage px-2.5 py-0.5 text-xs font-medium text-forest">{x}</li>)}{!open && hiddenTags > 0 && <li className="rounded-full px-2 py-0.5 text-xs text-[var(--muted)]">+{hiddenTags} more</li>}</ul>}
      {open && (m.languages.length > 0 || m.profile_url) && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--glass-border)] pt-3 text-xs text-[var(--muted)]">
          {m.languages.length > 0 && <span>Speaks {m.languages.join(', ')}</span>}
          {m.profile_url && <a href={m.profile_url} target="_blank" rel="noopener noreferrer nofollow" className="inline-flex items-center gap-1 underline">Profile <ExternalLink className="h-3 w-3" aria-hidden /><span className="sr-only">(opens in a new tab)</span></a>}
        </div>
      )}
      {hasMore && <button type="button" aria-expanded={open} aria-controls={`${uid}-bio`} onClick={() => setOpen((v) => !v)} className="mt-auto inline-flex min-h-[44px] w-fit items-center gap-1 text-sm font-medium text-forest hover:underline">{open ? 'See less' : 'See more'}<ChevronDown className={`h-4 w-4 transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden /></button>}
    </article>
  );
}

/** Placeholder cards shown while mentors load, same size as the real ones so nothing jumps. */
export function MentorSkeletons({ count = 4 }: { count?: number }) {
  return <ul className="mt-8 grid items-start gap-4 sm:grid-cols-2" role="status" aria-label="Loading mentors">{Array.from({ length: count }, (_, i) => (
    <li key={i} className="glass rounded-glass p-4" aria-hidden><div className="flex items-center gap-3"><div className="skeleton h-14 w-14 rounded-full" /><div className="flex-1 space-y-2"><div className="skeleton h-4 w-2/3 rounded" /><div className="skeleton h-3 w-full rounded" /></div></div><div className="mt-4 space-y-2"><div className="skeleton h-3 w-full rounded" /><div className="skeleton h-3 w-5/6 rounded" /></div><div className="mt-4 flex gap-2"><div className="skeleton h-5 w-16 rounded-full" /><div className="skeleton h-5 w-20 rounded-full" /></div></li>))}<li className="sr-only">Loading mentors…</li></ul>;
}

/** Homepage section: featured mentors first, hidden entirely when none are published. */
export function MentorsSection({ title = 'Meet the people who will guide you', lead = 'Our mentors are reviewed by DAIRA before they appear here.', showBecome }: { title?: string; lead?: string; showBecome?: boolean }) {
  const { rows, loading } = useMentors(6);
  if (loading || rows.length === 0) return null;
  return (
    <section aria-labelledby="mentors-h" className="mx-auto max-w-7xl px-4 py-16 lg:py-24">
      <div className="flex flex-wrap items-end justify-between gap-3"><div><h2 id="mentors-h" className="t-section text-[var(--heading)]">{title}</h2><p className="mt-2 max-w-2xl text-lg text-[var(--muted)]">{lead}</p></div><div className="flex flex-wrap gap-2"><Link to="/mentors" className="btn-primary">Meet Our Mentors</Link>{showBecome && <Link to="/for-mentors" className="btn-ghost">Become a Mentor</Link>}</div></div>
      <ul className="mt-8 grid items-start gap-4 sm:grid-cols-2 lg:grid-cols-3">{rows.map((m) => <li key={m.id}><MentorCard m={m} /></li>)}</ul>
    </section>
  );
}

export default function MentorsPage() {
  const { session } = useAuth(); const { rows, loading, error } = useMentors();
  const page = (pages as Record<string, { title: string; description: string; h1: string; lead: string }>)['/mentors'];
  useSeo({ path: '/mentors', title: page.title, description: page.description });
  return (
    <PublicShell path="/mentors">
      <h1 className="t-page">{page.h1}</h1>
      <p className="mt-4 text-lg">{page.lead}</p>
      {loading ? <MentorSkeletons />
        : error ? <p className="mt-8" role="alert">We could not load the mentors just now. Please try again shortly.</p>
        : rows.length === 0 ? <p className="mt-8 rounded-glass border border-[var(--glass-border)] p-5">Our mentors will be introduced here soon.</p>
        : <ul className="mt-8 grid items-start gap-4 sm:grid-cols-2">{rows.map((m) => <li key={m.id}><MentorCard m={m} level={2} /></li>)}</ul>}
      <div className="mt-10 flex flex-wrap gap-3">{session ? <Link to="/app/mentors" className="btn-primary">Book a session</Link> : <Link to="/register" className="btn-primary">Create a free account to book</Link>}<Link to="/for-mentors" className="btn-ghost">Become a mentor</Link></div>
    </PublicShell>
  );
}
