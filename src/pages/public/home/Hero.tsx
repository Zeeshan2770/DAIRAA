import { useEffect, useId, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, Search } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';
import { DEADLINE_LABEL } from '../Universities';
import { useMentors, photoUrl } from '../Mentors';
import { InView, SectionHead, type Spotlight } from './shared';
import { DairaOpportunityEcosystem, type EcosystemFeatured } from './ecosystem/DairaOpportunityEcosystem';

const rise = (i: number) => ({ '--i': i }) as React.CSSProperties;

export function Hero({ spot }: { spot: Spotlight | null }) {
  const { session } = useAuth();
  const { rows: mentors } = useMentors(1); const m = mentors[0]; const mp = m ? photoUrl(m.photo_path) : null;
  const u = spot?.universities[0]; const s = spot?.scholarships.find((x) => x.open_status === 'open') ?? spot?.scholarships[0];
  const dl = u?.deadline_status ? DEADLINE_LABEL[u.deadline_status] : null;
  // Real records feed the floating cards; anything missing is shown as a clearly labelled example by the component itself.
  const featured: EcosystemFeatured = {
    university: u ? { name: u.name, place: [u.city, u.province].filter(Boolean).join(', '), status: dl?.text, programCount: u.programs_public, href: `/universities/${u.slug}` } : null,
    scholarship: s ? { name: s.name, org: s.university_name, category: s.kind ?? undefined, href: `/universities/${s.university_slug}` } : null,
    mentor: m ? { name: m.full_name, headline: m.headline, photoUrl: mp, photoAlt: m.photo_alt ?? '', href: '/mentors' } : null,
  };
  return (
    <section aria-labelledby="hero-h" className="home-hero relative overflow-hidden">
      <div className="relative z-10 mx-auto grid max-w-7xl items-center gap-10 px-4 pb-16 pt-10 sm:pt-16 lg:grid-cols-[1.05fr_1fr] lg:pb-24 lg:pt-20">
        <div>
          <p style={rise(0)} className="hero-rise inline-flex items-center gap-2 rounded-full border border-[var(--glass-border)] bg-[var(--glass-bg)] px-3 py-1 text-xs font-medium text-forest backdrop-blur"><span className="ping-dot h-1.5 w-1.5 rounded-full bg-azure" aria-hidden />Connecting Potential. Creating Possibilities.</p>
          <h1 id="hero-h" style={rise(1)} className="hero-rise t-hero mt-5 text-[var(--heading)]">Your Potential Deserves an Opportunity.</h1>
          <p style={rise(2)} className="hero-rise mt-3 text-xl font-semibold text-accent">Discover Universities. Find Scholarships. Meet Mentors. Build Your Future.</p>
          <p style={rise(3)} className="hero-rise mt-5 max-w-xl text-lg text-[var(--muted)]">From choosing the right university to discovering scholarships, receiving guidance and connecting with mentors, DAIRA brings the opportunities that shape your future into one place.</p>
          <div style={rise(4)} className="hero-rise mt-8 flex flex-wrap gap-3">
            <a href="#discover" className="btn-primary sheen group">Explore Opportunities <ArrowRight className="ml-1.5 h-4 w-4 transition-transform group-hover:translate-x-0.5" aria-hidden /></a>
            <a href="#story" className="btn-ghost">Discover DAIRA</a>
            {session && <Link to="/app" className="btn-ghost">My dashboard</Link>}
          </div>
        </div>

        <DairaOpportunityEcosystem featured={featured} />
      </div>
    </section>
  );
}

type Hit = { kind: string; title: string; path: string; snippet: string | null };
const TABS = [['universities', 'Universities', '/universities'], ['scholarships', 'Scholarships', '/scholarships'], ['programs', 'Programs', '/programs'], ['resources', 'Resources', '/resources']] as const;
const SHORTCUTS: Array<[string, string, boolean]> = [['Universities', '/universities', false], ['Scholarships', '/scholarships', false], ['International opportunities', '/app/opportunities', true], ['Financial assistance', '/app/assistance', true], ['Career guidance', '/programs', false], ['Mentorship', '/mentors', false]];
const KIND: Record<string, string> = { university: 'University', program: 'Programme guide', offering: 'Programme', resource: 'Resource' };

export function DiscoveryBar() {
  const nav = useNavigate(); const { session } = useAuth();
  const [tab, setTab] = useState<(typeof TABS)[number][0]>('universities'); const [q, setQ] = useState(''); const [hits, setHits] = useState<Hit[]>([]); const [busy, setBusy] = useState(false);
  const lid = useId(); const seq = useRef(0);
  useEffect(() => {
    const term = q.trim(); if (term.length < 2) { setHits([]); return; }
    const my = ++seq.current; setBusy(true);
    const t = setTimeout(async () => {
      try { const { data } = await supabase.rpc('public_search', { p_q: term, p_limit: 6 }); if (my === seq.current) setHits(Array.isArray(data) ? (data as Hit[]) : []); } catch { if (my === seq.current) setHits([]); } finally { if (my === seq.current) setBusy(false); }
    }, 250);
    return () => clearTimeout(t);
  }, [q]);
  const base = TABS.find(([k]) => k === tab)![2];
  const submit = (e: React.FormEvent) => { e.preventDefault(); nav(q.trim() ? `${base}?q=${encodeURIComponent(q.trim())}` : base); };
  return (
    <section id="discover" aria-labelledby="discover-h" className="relative -mt-6 scroll-mt-20 px-4 pb-16">
      <InView className="mx-auto max-w-4xl rounded-[1.75rem] border border-[var(--glass-border)] bg-[var(--card)] p-5 shadow-glass-lg sm:p-8">
        <h2 id="discover-h" className="t-section text-center text-[var(--heading)]">What opportunity are you looking for?</h2>
        <div role="tablist" aria-label="Search in" className="mt-5 flex flex-wrap justify-center gap-2">
          {TABS.map(([k, l]) => <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className={'min-h-[40px] rounded-full border px-4 text-sm font-medium transition bubble-chip ' + (tab === k ? 'border-transparent bg-forest text-ivory' : 'border-[var(--border)] hover:bg-[var(--bg-2)]')}>{l}</button>)}
        </div>
        <form role="search" onSubmit={submit} className="relative mt-4">
          <label htmlFor="home-q" className="sr-only">Search {tab}</label>
          <Search className="pointer-events-none absolute left-4 top-4 h-5 w-5 text-[var(--muted)]" aria-hidden />
          <input id="home-q" value={q} onChange={(e) => setQ(e.target.value)} maxLength={80} autoComplete="off" aria-controls={lid} placeholder={tab === 'scholarships' ? 'Search scholarships or a university' : tab === 'programs' ? 'Search a field, subject or career' : tab === 'resources' ? 'Search a test, subject or guide' : 'Search a university or city'} className="field !min-h-[56px] pl-12 pr-28 text-base" />
          <button className="btn-primary sheen absolute right-1.5 top-1.5 !min-h-[44px]">Search</button>
          <ul id={lid} className={hits.length ? 'mt-2 grid gap-1 rounded-xl border border-[var(--border)] bg-[var(--card)] p-1.5' : 'sr-only'} aria-live="polite">
            {hits.map((h, n) => <li key={h.path} className="hit-in" style={rise(n)}><Link to={h.path} className="flex items-baseline justify-between gap-3 rounded-lg px-3 py-2 hover:bg-[var(--bg-2)]"><span className="font-medium text-[var(--heading)]">{h.title}</span><span className="shrink-0 text-xs text-[var(--muted)]">{KIND[h.kind] ?? h.kind}</span></Link></li>)}
            {busy && !hits.length && <li>Searching…</li>}
          </ul>
        </form>
        <ul className="mt-5 flex flex-wrap justify-center gap-2" aria-label="Shortcuts">
          {SHORTCUTS.map(([l, to, app]) => <li key={l}><Link to={app && !session ? '/register' : to} className="bubble-chip inline-flex min-h-[40px] items-center rounded-full border border-[var(--border)] px-4 text-sm hover:border-azure hover:bg-[var(--bg-2)]">{l}</Link></li>)}
        </ul>
      </InView>
    </section>
  );
}
export { SectionHead, InView };
