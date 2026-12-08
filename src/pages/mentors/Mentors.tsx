import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { BadgeCheck, GraduationCap, Search, Sparkles, Star } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { unwrap, useAsync } from '@/lib/hooks';
import { Banner, Button, Chips, EmptyState, GlassCard, Skeleton, TextField } from '@/ui/primitives';
import { PhotoAvatar } from '@/dashboards/ui';
import { FORMATS, MENTOR_CATEGORIES } from './common';

export type MentorRow = { id: string; full_name: string; avatar_url: string | null; avatar_path: string | null; links: { platform: string; url: string }[]; country: string | null; headline: string; bio: string; expertise: string[]; categories: string[]; languages: string[]; formats: string[]; approach: string | null; timezone: string; featured: boolean; completed_sessions: number; review_count: number; rating: number | null };

/** Transparent matching: every point comes from something the person selected, and the reasons are shown. Not a guarantee of fit. */
function score(m: MentorRow, goals: string[], langs: string[], fmts: string[]) {
  const reasons: string[] = []; let pts = 0;
  const cat = goals.filter((g) => m.categories.some((c) => c.toLowerCase() === g.toLowerCase()));
  if (cat.length) { pts += 3 * cat.length; reasons.push(`Mentors ${cat.join(', ')}`); }
  const lang = langs.filter((l) => m.languages.some((x) => x.toLowerCase() === l.toLowerCase()));
  if (lang.length) { pts += 2; reasons.push(`Speaks ${lang.join(', ')}`); }
  const fm = fmts.filter((f) => m.formats.includes(f));
  if (fm.length) { pts += 1; reasons.push(`Offers ${fm.map((f) => FORMATS[f]).join(', ')}`); }
  return { pts, reasons };
}

export default function Mentors() {
  const [q, setQ] = useState('');
  const [goals, setGoals] = useState<string[]>([]);
  const [langs, setLangs] = useState<string[]>([]);
  const [fmts, setFmts] = useState<string[]>([]);
  const [exp, setExp] = useState<string[]>([]);
  const data = useAsync(async () => unwrap(await supabase.from('mentor_public').select('*').limit(300)) as unknown as MentorRow[], []);

  const allLangs = useMemo(() => [...new Set((data.data ?? []).flatMap((m) => m.languages))].sort(), [data.data]);
  const allExp = useMemo(() => { const c = new Map<string, number>(); for (const m of data.data ?? []) for (const x of m.expertise) { const k = x.trim(); if (k) c.set(k, (c.get(k) ?? 0) + 1); } return [...c.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 16).map(([k]) => k); }, [data.data]);
  const matching = goals.length + langs.length + fmts.length > 0;
  const rows = useMemo(() => {
    const term = q.trim().toLowerCase();
    return (data.data ?? [])
      .filter((m) => !term || [m.full_name, m.headline, ...m.expertise, ...m.categories].join(' ').toLowerCase().includes(term))
      .filter((m) => !exp.length || m.expertise.some((x) => exp.some((e) => e.toLowerCase() === x.trim().toLowerCase())))
      .map((m) => ({ m, ...score(m, goals, langs, fmts) }))
      .filter((r) => !matching || r.pts > 0)
      .sort((a, b) => b.pts - a.pts || Number(b.m.featured) - Number(a.m.featured) || a.m.full_name.localeCompare(b.m.full_name));
  }, [data.data, q, goals, langs, fmts, exp, matching]);

  return (
    <div className="grid gap-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div><h1 className="text-3xl">Find a mentor</h1><p className="max-w-xl text-sm text-[var(--muted)]">Every mentor here has been reviewed by DAIRA. Mentors give guidance and support, not counselling or therapy.</p></div>
        <Link to="/app/mentoring" className="btn-ghost"><GraduationCap className="h-4 w-4" aria-hidden />Mentor workspace / apply</Link>
      </div>
      <GlassCard strong className="grid gap-4 p-5">
        <h2 className="flex items-center gap-2 font-sans text-sm font-semibold uppercase tracking-wide text-[var(--muted)]"><Sparkles className="h-4 w-4" aria-hidden />Guided matching (optional)</h2>
        <Chips label="What do you want help with?" options={MENTOR_CATEGORIES} value={goals} onChange={setGoals} />
        {allLangs.length > 0 && <Chips label="Preferred language" options={allLangs} value={langs} onChange={setLangs} />}
        {allExp.length > 0 && <Chips label="Expertise (shows only mentors with at least one)" options={allExp} value={exp} onChange={setExp} />}
        <Chips label="Preferred format" options={Object.values(FORMATS)} value={fmts.map((f) => FORMATS[f])} onChange={(v) => setFmts(Object.entries(FORMATS).filter(([, l]) => v.includes(l)).map(([k]) => k))} />
        <p className="text-xs text-[var(--muted)]">Matching only uses what you select here. It explains each suggestion and never guarantees a good fit; you can always browse everyone.</p>
        {(matching || exp.length > 0) && <div><Button variant="ghost" onClick={() => { setGoals([]); setLangs([]); setFmts([]); setExp([]); }}>Clear all choices</Button></div>}
      </GlassCard>
      <div className="relative"><Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--muted)]" aria-hidden /><TextField label="Search mentors" className="[&_label]:sr-only [&_input]:pl-10" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Name, subject or topic" /></div>
      {data.data && <p role="status" aria-live="polite" className="text-sm text-[var(--muted)]">{rows.length} of {data.data.length} mentor{data.data.length === 1 ? '' : 's'} shown</p>}
      {data.error && <Banner kind="error">{data.error}</Banner>}
      {data.loading && !data.data ? <div className="grid gap-3 md:grid-cols-2"><Skeleton className="h-44" /><Skeleton className="h-44" /></div>
        : rows.length === 0 ? <EmptyState icon={<GraduationCap className="h-5 w-5" />} title={matching || exp.length > 0 ? 'No mentor matches those choices' : 'No mentors available yet'} body={matching || exp.length > 0 ? 'Try removing a filter, or browse everyone.' : 'Approved mentors will appear here.'} />
        : <div className="grid gap-3 md:grid-cols-2">{rows.map(({ m, reasons }) => (
          <Link key={m.id} to={`/app/mentors/${m.id}`} className="glass block rounded-glass p-5 transition hover:-translate-y-0.5">
            <div className="flex items-start gap-3">
              <PhotoAvatar name={m.full_name} path={m.avatar_path} fallback={m.avatar_url} size={48} />
              <div className="min-w-0"><h2 className="font-sans text-lg font-semibold leading-tight">{m.full_name}</h2><p className="line-clamp-2 text-sm text-[var(--muted)]">{m.headline}</p></div>
              {m.featured && <span className="ml-auto rounded-full bg-gold/25 px-2.5 py-0.5 text-xs font-semibold">Featured</span>}
            </div>
            <div className="mt-3 flex flex-wrap gap-1.5">{m.categories.slice(0, 4).map((c) => <span key={c} className="rounded-full bg-sage px-2.5 py-0.5 text-xs font-medium text-forest">{c}</span>)}</div>
            <p className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[var(--muted)]">
              {m.rating != null ? <span className="flex items-center gap-1"><Star className="h-3.5 w-3.5" aria-hidden />{m.rating} ({m.review_count} reviews)</span> : <span>{m.review_count > 0 ? `${m.review_count} review${m.review_count > 1 ? 's' : ''}` : 'No reviews yet'}</span>}
              {m.completed_sessions > 0 && <span className="flex items-center gap-1"><BadgeCheck className="h-3.5 w-3.5" aria-hidden />{m.completed_sessions} sessions completed</span>}
              {m.languages.length > 0 && <span>{m.languages.join(', ')}</span>}
            </p>
            {matching && reasons.length > 0 && <p className="mt-2 rounded-lg bg-gold/15 px-3 py-2 text-xs"><strong>Why suggested:</strong> {reasons.join(' · ')}</p>}
          </Link>))}</div>}
    </div>
  );
}
