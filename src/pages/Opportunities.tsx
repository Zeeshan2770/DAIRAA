import { useState } from 'react';
import { Bookmark, BookmarkCheck, Compass, ExternalLink, Search } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';
import { fmtDate, logActivity, unwrap, useAsync } from '@/lib/hooks';
import { validateExternalLink } from '@/lib/meetingUrl';
import { Banner, EmptyState, GlassCard, Skeleton, cx } from '@/ui/primitives';

type Opp = { id: string; title: string; kind: string; summary: string | null; url: string | null; deadline: string | null };
const KINDS = ['all', 'scholarship', 'fellowship', 'internship', 'competition', 'programme', 'other'];

export default function Opportunities() {
  const { profile } = useAuth();
  const [kind, setKind] = useState(() => { const k = new URLSearchParams(window.location.search).get('kind'); return k && KINDS.includes(k) ? k : 'all'; });
  const [q, setQ] = useState('');
  const list = useAsync(async () => {
    let query = supabase.from('opportunities').select('id,title,kind,summary,url,deadline').eq('is_published', true).order('deadline', { ascending: true, nullsFirst: false }).limit(100);
    if (kind !== 'all') query = query.eq('kind', kind);
    const saved = unwrap(await supabase.from('saved_opportunities').select('opportunity_id').eq('user_id', profile!.id)) as { opportunity_id: string }[];
    return { opps: unwrap(await query) as Opp[], saved: new Set(saved.map((s) => s.opportunity_id)) };
  }, [kind, profile?.id]);

  async function toggleSave(o: Opp, on: boolean) {
    if (on) await supabase.from('saved_opportunities').delete().eq('user_id', profile!.id).eq('opportunity_id', o.id);
    else { await supabase.from('saved_opportunities').insert({ user_id: profile!.id, opportunity_id: o.id }); void logActivity('saved_opportunity', 'opportunity', o.id); }
    await list.reload();
  }
  const shown = list.data?.opps.filter((o) => !q.trim() || (o.title + (o.summary ?? '')).toLowerCase().includes(q.trim().toLowerCase())) ?? [];

  return (
    <div className="grid gap-5">
      <div><h1 className="text-3xl">Opportunities</h1><p className="text-sm text-[var(--muted)]">Scholarships, fellowships and programmes curated by DAIRA.</p></div>
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-[220px] flex-1"><Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--muted)]" /><input className="field pl-10" placeholder="Search opportunities" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search opportunities" /></div>
        {KINDS.map((k) => <button key={k} aria-pressed={kind === k} onClick={() => setKind(k)} className={cx('min-h-[40px] rounded-full border px-3.5 text-sm capitalize', kind === k ? 'border-forest bg-forest text-ivory' : 'glass-solid')}>{k}</button>)}
      </div>
      {list.error && <Banner kind="error">{list.error}</Banner>}
      {list.loading && !list.data ? <div className="grid gap-3 md:grid-cols-2"><Skeleton className="h-36" /><Skeleton className="h-36" /></div>
        : shown.length === 0 ? <EmptyState icon={<Compass className="h-5 w-5" />} title="No opportunities found" body="Try a different category or search term. New opportunities are added regularly." />
        : <div className="grid gap-3 md:grid-cols-2">{shown.map((o) => {
          const on = list.data!.saved.has(o.id);
          const link = o.url ? validateExternalLink(o.url) : null;
          return (
            <GlassCard key={o.id} className="flex flex-col gap-2 p-5">
              <div className="flex items-start justify-between gap-3"><div><span className="text-xs font-semibold uppercase tracking-wide text-gold-dark">{o.kind}</span><h2 className="font-sans text-lg font-semibold leading-snug">{o.title}</h2></div>
                <button onClick={() => toggleSave(o, on)} aria-pressed={on} aria-label={on ? 'Remove from saved' : 'Save opportunity'} className="rounded-lg p-2 hover:bg-black/5">{on ? <BookmarkCheck className="h-5 w-5 text-forest" /> : <Bookmark className="h-5 w-5" />}</button></div>
              {o.summary && <p className="line-clamp-3 text-sm text-[var(--muted)]">{o.summary}</p>}
              <div className="mt-auto flex items-center justify-between pt-2 text-sm">
                <span className="text-[var(--muted)]">{o.deadline ? `Deadline ${fmtDate(o.deadline)}` : 'Rolling'}</span>
                {link?.ok && <a href={link.url} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1 font-semibold text-forest hover:underline">Details <ExternalLink className="h-3.5 w-3.5" /></a>}
              </div>
            </GlassCard>);
        })}</div>}
    </div>
  );
}
