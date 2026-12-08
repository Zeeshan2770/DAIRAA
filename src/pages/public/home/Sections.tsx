import homeFaqs from '../../../content/homeFaqs.json';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Award, BookOpen, Briefcase, ChevronDown, Compass, GraduationCap, HeartHandshake, MapPin, Sparkles, University, Users } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';
import { fmtDate, unwrap, useAsync } from '@/lib/hooks';
import { readingMinutes } from '@/lib/mdlite.mjs';
import { Skeleton } from '@/ui/primitives';
import { MentorsSection } from '../Mentors';
import { DEADLINE_LABEL, SECTOR_LABEL } from '../Universities';
import { Badge } from '../Programs';
import { InView, SectionHead, type Spotlight } from './shared';

const wrap = 'mx-auto max-w-7xl px-4';

export function Ecosystem() {
  const { session } = useAuth(); const go = (to: string, app?: boolean) => (app && !session ? '/register' : to);
  const small = [
    { i: Award, t: 'Scholarships', h: 'Make Educational Opportunities More Accessible.', d: 'Discover scholarships and funding opportunities, understand their eligibility requirements and explore available support.', to: '/scholarships', cta: 'Find Scholarships' },
    { i: Sparkles, t: 'University Matcher', h: 'Turn Your Interests Into a Direction.', d: 'Explore university options using your preferences and the criteria DAIRA holds.', to: '/app/universities?tab=matcher', cta: 'Try University Matcher', app: true },
    { i: HeartHandshake, t: 'Financial Assistance', h: 'Understand Your Financial Aid Options.', d: 'Assess your circumstances and explore relevant financial assistance pathways.', to: '/app/assistance', cta: 'Explore Financial Aid', app: true },
    { i: Users, t: 'Mentorship', h: 'Learn From Someone Who Has Walked the Path.', d: 'Connect with mentors who can offer guidance based on their educational and professional experience.', to: '/mentors', cta: 'Meet Our Mentors' },
    { i: BookOpen, t: 'Learning Resources', h: 'Knowledge That Helps You Move Forward.', d: 'Explore guidance, resources, articles and preparation material.', to: '/resources', cta: 'Explore Resources' },
    { i: Briefcase, t: 'Opportunities', h: 'Discover What Comes Next.', d: 'Competitions, programmes, internships and other opportunities listed on the platform.', to: '/app/opportunities', cta: 'Explore Opportunities', app: true },
  ];
  return (
    <section aria-labelledby="eco-h" className={wrap + ' py-16 lg:py-24'}>
      <SectionHead id="eco-h" eyebrow="The DAIRA ecosystem" title="Everything You Need to Move Forward." />
      <div className="mt-10 grid gap-4 lg:grid-cols-3">
        <InView className="lg:col-span-2 lg:row-span-2">
          <Link to="/universities" className="group relative flex h-full min-h-[320px] flex-col justify-between overflow-hidden rounded-[1.75rem] bg-[#0F2744] p-8 text-white transition hover:shadow-glass-lg">
            <svg aria-hidden className="rings-spin absolute -right-16 -top-16 h-80 w-80 opacity-20 transition-transform duration-700 group-hover:rotate-12" viewBox="0 0 200 200" fill="none" stroke="#649BE8"><circle cx="100" cy="100" r="95" /><circle cx="100" cy="100" r="65" strokeDasharray="3 6" /><circle cx="100" cy="100" r="35" /></svg>
            <span className="relative grid h-12 w-12 place-items-center rounded-xl bg-white/10"><University className="h-6 w-6" aria-hidden /></span>
            <span className="relative"><span className="t-label text-[#9CC3FF]">University Discovery</span><span className="mt-2 block max-w-lg text-3xl font-bold leading-tight sm:text-4xl">Find the University That Fits Your Ambitions.</span>
              <span className="mt-3 block max-w-lg text-white/80">Explore universities, programs, academic pathways and admission information.</span>
              <span className="mt-6 inline-flex items-center gap-2 font-semibold">Explore Universities <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" aria-hidden /></span></span>
          </Link>
        </InView>
        {small.map(({ i: I, t, h, d, to, cta, app }, n) => (
          <InView key={t} delay={n * 60}>
            <Link to={go(to, app)} className="glow-card group flex h-full flex-col rounded-[1.5rem] border border-[var(--glass-border)] bg-[var(--card)] p-6 transition duration-300 hover:-translate-y-1 hover:border-azure hover:shadow-glass-lg">
              <span className="grid h-11 w-11 place-items-center rounded-xl bg-sage text-forest transition duration-300 group-hover:-rotate-6 group-hover:scale-110"><I className="h-5 w-5" aria-hidden /></span>
              <span className="mt-4 text-xs font-semibold uppercase tracking-wider text-accent">{t}</span>
              <span className="mt-1 text-lg font-bold leading-snug text-[var(--heading)]">{h}</span>
              <span className="mt-2 flex-1 text-sm text-[var(--muted)]">{d}</span>
              <span className="mt-4 inline-flex items-center gap-1.5 text-sm font-semibold text-accent">{cta}{app && !session ? ' (free account)' : ''} <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" aria-hidden /></span>
            </Link>
          </InView>))}
      </div>
    </section>
  );
}

export function UniversitySpotlight({ spot, loading }: { spot: Spotlight | null; loading: boolean }) {
  const list = spot?.universities ?? [];
  return (
    <section aria-labelledby="uni-h" className="bg-[var(--bg-2)] py-16 lg:py-24">
      <div className={wrap}>
        <div className="flex flex-wrap items-end justify-between gap-4"><SectionHead id="uni-h" eyebrow="University spotlight" title="Explore Universities. Discover Your Possibilities." /><Link to="/universities" className="btn-primary">Explore All Universities</Link></div>
        {loading ? <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-40" />)}</div>
          : list.length === 0 ? <p className="mt-8 text-[var(--muted)]">Universities will appear here as they are published.</p>
          : <ul className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{list.map((u, n) => { const dl = u.deadline_status ? DEADLINE_LABEL[u.deadline_status] : null; return (
            <InView as="li" key={u.slug} delay={n * 50}><Link to={`/universities/${u.slug}`} className="glow-card group flex h-full flex-col rounded-2xl border border-[var(--glass-border)] bg-[var(--card)] p-5 transition duration-300 hover:-translate-y-1 hover:border-azure hover:shadow-glass-lg">
              <span className="flex items-center gap-2 text-xs text-[var(--muted)]"><MapPin className="h-3.5 w-3.5" aria-hidden />{[u.city, u.province].filter(Boolean).join(', ') || 'Pakistan'}</span>
              <span className="mt-2 text-lg font-bold leading-snug text-[var(--heading)]">{u.name}</span>
              <span className="mt-3 flex flex-wrap gap-1.5">{u.sector && u.sector !== 'unknown' && <Badge>{SECTOR_LABEL[u.sector]}</Badge>}{dl && <Badge tone={dl.tone}>{dl.text}</Badge>}</span>
              <span className="mt-3 flex-1 text-sm text-[var(--muted)]">{u.programs_public > 0 ? `${u.programs_public} programme${u.programs_public === 1 ? '' : 's'} with an official source` : 'Admission links and details'}</span>
              <span className="mt-4 inline-flex items-center gap-1.5 text-sm font-semibold text-accent">View profile <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" aria-hidden /></span>
            </Link></InView>); })}</ul>}
      </div>
    </section>
  );
}

export const SCH_STATUS: Record<string, { text: string; tone: 'ok' | 'warn' | 'muted' }> = { open: { text: 'Open, per the source', tone: 'ok' }, not_confirmed: { text: 'Status not confirmed', tone: 'warn' }, unknown: { text: 'Status unknown', tone: 'muted' } };

export function ScholarshipSpotlight({ spot, loading }: { spot: Spotlight | null; loading: boolean }) {
  const list = spot?.scholarships ?? [];
  return (
    <section aria-labelledby="sch-h" className={wrap + ' py-16 lg:py-24'}>
      <div className="flex flex-wrap items-end justify-between gap-4"><SectionHead id="sch-h" eyebrow="Scholarship spotlight" title="An Opportunity Could Change Your Journey." lead="Each record shows its source and what it says about the status. Always confirm on the provider's own page." /><Link to="/scholarships" className="btn-primary">Explore All Scholarships</Link></div>
      {loading ? <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-40" />)}</div>
        : list.length === 0 ? <p className="mt-8 text-[var(--muted)]">Scholarships will appear here as they are published.</p>
        : <ul className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{list.map((s, n) => { const st = SCH_STATUS[s.open_status] ?? SCH_STATUS.unknown; return (
          <InView as="li" key={s.name + s.university_slug} delay={n * 50}><Link to={`/universities/${s.university_slug}`} className="glow-card group flex h-full flex-col rounded-2xl border border-[var(--glass-border)] bg-[var(--card)] p-5 transition duration-300 hover:-translate-y-1 hover:border-azure hover:shadow-glass-lg">
            <span className="flex flex-wrap gap-1.5"><Badge tone={st.tone}>{st.text}</Badge><Badge tone={s.source_type === 'official' ? 'ok' : 'warn'}>{s.source_type === 'official' ? 'Official source' : 'Secondary source'}</Badge></span>
            <span className="mt-3 text-lg font-bold leading-snug text-[var(--heading)]">{s.name}</span>
            <span className="mt-1 text-sm text-[var(--muted)]">{s.university_name}{s.kind ? ` · ${s.kind.replace(/_/g, ' ')}` : ''}</span>
            {s.eligibility && <span className="mt-3 text-sm">{s.eligibility}</span>}
            {(s.amount_text || s.deadline_text) && <span className="mt-3 text-sm font-medium text-[var(--heading)]">{[s.amount_text, s.deadline_text].filter(Boolean).join(' · ')}</span>}
          </Link></InView>); })}</ul>}
    </section>
  );
}

export function HowItWorks() {
  const steps = [['Discover', 'Explore universities, scholarships, educational resources and opportunities.', Compass], ['Understand', 'Review eligibility, requirements, available guidance and relevant information.', BookOpen], ['Connect', 'Find mentors and seek guidance where available.', Users], ['Move Forward', 'Use the information and opportunities you discovered to make more informed educational decisions.', GraduationCap]] as const;
  return (
    <section aria-labelledby="how-h" className="bg-[var(--bg-2)] py-16 lg:py-24">
      <div className={wrap}>
        <SectionHead id="how-h" eyebrow="How DAIRA works" title="A Clearer Journey Starts Here." center />
        <ol className="relative mt-14 grid gap-8 lg:grid-cols-4 lg:gap-6">
          <span aria-hidden className="absolute left-6 top-6 hidden h-0.5 w-[calc(100%-3rem)] bg-[var(--border)] lg:block"><span className="path-grow block h-full bg-azure" /></span>
          <span aria-hidden className="absolute bottom-6 left-6 top-6 w-0.5 bg-[var(--border)] lg:hidden" />
          {steps.map(([t, d, I], i) => (
            <InView as="li" key={t} delay={i * 120} className="relative pl-16 lg:pl-0 lg:pt-16">
              <span className="step-dot absolute left-0 top-0 grid h-12 w-12 place-items-center rounded-full border-4 border-[var(--bg-2)] bg-forest text-ivory shadow-glass"><I className="h-5 w-5" aria-hidden /></span>
              <p className="t-label text-accent">0{i + 1}</p><h3 className="t-card mt-1 text-[var(--heading)]">{t}</h3><p className="mt-2 text-[var(--muted)]">{d}</p>
            </InView>))}
        </ol>
      </div>
    </section>
  );
}

export function Mentors() { return <MentorsSection title="Guidance Can Make the Journey Clearer." lead="Sometimes, the most valuable thing a student can receive is guidance from someone who understands the path ahead. Our mentors are reviewed by DAIRA before they appear here." showBecome />; }

export function Stories() {
  return (
    <section aria-labelledby="stories-h" className={wrap + ' py-16 lg:py-24'}>
      <div className="grid items-center gap-8 rounded-[2rem] border border-[var(--glass-border)] bg-[var(--card)] p-8 shadow-glass sm:p-12 lg:grid-cols-[1.2fr_1fr]">
        <div><SectionHead id="stories-h" eyebrow="Student stories" title="Every Journey Has a Story." lead="DAIRA will share real, approved student experiences here: educational journeys, lessons learned and what mentorship and scholarships looked like in practice. We only publish stories from the people who lived them, with their permission." /></div>
        <div className="rounded-2xl bg-[var(--bg-2)] p-6"><p className="font-semibold text-[var(--heading)]">Have a journey worth sharing?</p><p className="mt-2 text-sm text-[var(--muted)]">Tell the DAIRA team about your experience. Nothing is published without your agreement.</p><Link to="/contact" className="btn-primary mt-4 inline-flex">Share your story</Link></div>
      </div>
    </section>
  );
}

type Post = { slug: string; title: string; excerpt: string | null; tags: string[]; published_at: string | null; body: string; cover_url: string | null };
export function Insights() {
  const d = useAsync(async () => unwrap(await supabase.from('blog_posts').select('slug,title,excerpt,tags,published_at,body,cover_url').eq('status', 'published').order('published_at', { ascending: false }).limit(3)) as unknown as Post[], []);
  const posts = d.data ?? [];
  return (
    <section aria-labelledby="ins-h" className="bg-[var(--bg-2)] py-16 lg:py-24">
      <div className={wrap}>
        <div className="flex flex-wrap items-end justify-between gap-4"><SectionHead id="ins-h" eyebrow="Knowledge and insights" title="Learn. Explore. Make Informed Decisions." /><Link to="/blog" className="btn-primary">Explore the DAIRA Journal</Link></div>
        {d.loading && !d.data ? <div className="mt-8 grid gap-4 md:grid-cols-3">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-48" />)}</div>
          : posts.length === 0 ? <p className="mt-8 text-[var(--muted)]">New articles will appear here as soon as they are published.</p>
          : <ul className="mt-8 grid gap-4 md:grid-cols-3">{posts.map((p, n) => (
            <InView as="li" key={p.slug} delay={n * 60}><Link to={`/blog/${p.slug}`} className="glow-card group flex h-full flex-col overflow-hidden rounded-2xl border border-[var(--glass-border)] bg-[var(--card)] transition duration-300 hover:-translate-y-1 hover:shadow-glass-lg">
              {p.cover_url && <img src={p.cover_url} alt="" loading="lazy" referrerPolicy="no-referrer" className="aspect-[16/9] w-full object-cover" />}
              <span className="flex flex-1 flex-col p-5">
                {p.tags[0] && <span className="t-label text-accent">{p.tags[0]}</span>}
                <span className="mt-1 text-lg font-bold leading-snug text-[var(--heading)]">{p.title}</span>
                {p.excerpt && <span className="mt-2 line-clamp-3 flex-1 text-sm text-[var(--muted)]">{p.excerpt}</span>}
                <span className="mt-4 text-xs text-[var(--muted)]">{p.published_at ? `${fmtDate(p.published_at)} · ` : ''}{readingMinutes(p.body)} min read</span>
                <span className="mt-2 inline-flex items-center gap-1.5 text-sm font-semibold text-accent">Read Article <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" aria-hidden /></span>
              </span></Link></InView>))}</ul>}
      </div>
    </section>
  );
}

export function WhyDaira() {
  const v = [['Accessibility', 'Making educational information easier to discover and understand.', Compass], ['Guidance', 'Helping students explore options with clearer information and relevant support.', Users], ['Connection', 'Bringing students, mentors, institutions and opportunities into a connected ecosystem.', Sparkles], ['Possibility', 'Encouraging students to explore pathways that may otherwise remain difficult to discover.', GraduationCap]] as const;
  return (
    <section aria-labelledby="why-h" className={wrap + ' py-16 lg:py-24'}>
      <SectionHead id="why-h" eyebrow="Why DAIRA?" title="Why the DAIRA Approach Matters." />
      <div className="mt-10 grid gap-x-12 gap-y-8 md:grid-cols-2">
        {v.map(([t, d, I], i) => <InView key={t} delay={i * 70} className="flex gap-4 border-t border-[var(--border)] pt-6"><span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-forest text-ivory"><I className="h-5 w-5" aria-hidden /></span><div><h3 className="t-card text-[var(--heading)]">{t}</h3><p className="mt-1 text-[var(--muted)]">{d}</p></div></InView>)}
      </div>
      <p className="mt-8 max-w-3xl text-sm text-[var(--muted)]">DAIRA helps students explore and understand their options. It does not guarantee admission, scholarships, employment or any educational outcome.</p>
    </section>
  );
}

export function Circle() {
  const p = [['For Students', 'Discover educational opportunities and guidance.', '/register', 'Start Exploring', GraduationCap], ['For Mentors', 'Share your experience and help students navigate their journeys.', '/for-mentors', 'Become a Mentor', Users], ['For Supporters and Partners', "Explore ways to support DAIRA's mission.", '/support', 'Support DAIRA', HeartHandshake]] as const;
  return (
    <section aria-labelledby="circle-h" className="bg-[var(--bg-2)] py-16 lg:py-24"><div className={wrap}>
      <SectionHead id="circle-h" eyebrow="Become part of the circle" title="Opportunity Grows When We Connect." lead="Whether you are exploring your educational future, sharing your experience or helping others discover new possibilities, there is a place for you in the DAIRA community." center />
      <div className="mt-10 grid gap-4 md:grid-cols-3">{p.map(([t, d, to, cta, I], n) => <InView key={t} delay={n * 80}><div className="flex h-full flex-col rounded-[1.5rem] border border-[var(--glass-border)] bg-[var(--card)] p-7"><span className="grid h-12 w-12 place-items-center rounded-2xl bg-sage text-accent"><I className="h-6 w-6" aria-hidden /></span><h3 className="t-card mt-4 text-[var(--heading)]">{t}</h3><p className="mt-2 flex-1 text-[var(--muted)]">{d}</p><Link to={to} className="btn-primary mt-5 self-start">{cta}</Link></div></InView>)}</div>
    </div></section>
  );
}

export const FAQS = homeFaqs as Array<[string, string]>;
export function Faq() {
  const [open, setOpen] = useState<number | null>(0);
  return (
    <section aria-labelledby="faq-h" className={wrap + ' max-w-4xl py-16 lg:py-24'}>
      <SectionHead id="faq-h" title="Frequently Asked Questions" center />
      <div className="mt-10 grid gap-3">{FAQS.map(([q, a], i) => (
        <div key={q} className="rounded-2xl border border-[var(--glass-border)] bg-[var(--card)]">
          <h3><button id={`faq-b${i}`} aria-expanded={open === i} aria-controls={`faq-p${i}`} onClick={() => setOpen(open === i ? null : i)} className="flex min-h-[56px] w-full items-center justify-between gap-4 rounded-2xl px-5 py-3 text-left font-semibold text-[var(--heading)]">{q}<ChevronDown className={'h-5 w-5 shrink-0 transition-transform ' + (open === i ? 'rotate-180' : '')} aria-hidden /></button></h3>
          <div className={'faq-panel grid ' + (open === i ? 'faq-open' : 'faq-closed')}><div id={`faq-p${i}`} role="region" aria-labelledby={`faq-b${i}`} aria-hidden={open !== i} className="min-h-0 overflow-hidden px-5 text-[var(--muted)]"><p className="pb-5">{a}</p></div></div>
        </div>))}</div>
    </section>
  );
}

export function FinalCta() {
  const { session } = useAuth();
  return (
    <section aria-labelledby="final-h" className="px-4 pb-16 lg:pb-24"><div className="relative mx-auto max-w-7xl overflow-hidden rounded-[2rem] bg-[#0F2744] px-6 py-16 text-center text-white sm:px-12">
      <svg aria-hidden className="rings-spin pointer-events-none absolute left-1/2 top-1/2 h-[520px] w-[520px] -translate-x-1/2 -translate-y-1/2 opacity-[.14]" viewBox="0 0 200 200" fill="none" stroke="#649BE8"><circle cx="100" cy="100" r="96" /><circle cx="100" cy="100" r="70" strokeDasharray="3 6" /><circle cx="100" cy="100" r="44" /><circle cx="100" cy="100" r="18" /></svg>
      <h2 id="final-h" className="t-section relative !text-white">Your Next Opportunity Could Start Here.</h2>
      <p className="relative mx-auto mt-3 max-w-xl text-lg text-white/80">Explore what is possible, discover new pathways and take your next step with DAIRA.</p>
      <div className="relative mt-8 flex flex-wrap justify-center gap-3"><a href="#discover" className="btn-gold sheen">Explore Opportunities</a>{!session && <Link to="/register" className="bubble-dark inline-flex min-h-[44px] items-center rounded-xl border border-white/40 px-5 font-semibold text-white hover:bg-white/10">Create Your Account</Link>}</div>
    </div></section>
  );
}
