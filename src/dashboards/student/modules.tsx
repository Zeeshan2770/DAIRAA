import { useMemo, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Bookmark, BookmarkCheck, Compass, GraduationCap, HandHeart, Landmark, MapPin, Search, Sparkles, Users } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';
import { fmtDate, unwrap, useAsync } from '@/lib/hooks';
import { Skeleton, cx } from '@/ui/primitives';
import { ActivityTimeline, Avatar, MyAvatar, PhotoAvatar, BookingStatus, GlassPanel, ProgressRing, SectionHead, StatusBadge, TextEmpty, type Tone } from '../ui';

/** One module = one independent load, so a failure in one place never blanks the dashboard. */
function Module<T>({ load, deps, children, rows = 2 }: { load: () => Promise<T>; deps: unknown[]; children: (d: T) => ReactNode; rows?: number }) {
  const d = useAsync(load, deps);
  if (d.loading && !d.data) return <div className="grid gap-2" aria-busy="true">{Array.from({ length: rows }).map((_, i) => <Skeleton key={i} className="h-14" />)}</div>;
  if (d.error || !d.data) return <TextEmpty>This section could not load right now. <button className="font-semibold text-accent underline" onClick={d.reload}>Try again</button></TextEmpty>;
  return <>{children(d.data)}</>;
}

/* ---------- Welcome ---------- */
export function profileCompletion(p: { full_name: string; country: string | null; education_level: string | null; institution: string | null; academic_interests: string[]; areas_of_interest: string[] }) {
  const checks: [string, boolean][] = [['Full name', !!p.full_name], ['Country', !!p.country], ['Education level', !!p.education_level], ['Current institution', !!p.institution], ['Academic interests', p.academic_interests.length > 0], ['Areas of interest', p.areas_of_interest.length > 0]];
  return { pct: Math.round((checks.filter(([, ok]) => ok).length / checks.length) * 100), missing: checks.filter(([, ok]) => !ok).map(([n]) => n) };
}

export function StudentWelcome() {
  const { profile } = useAuth(); const p = profile!;
  const c = profileCompletion(p);
  // The shell already owns the live unread channel; a second subscription would collide, so this is a plain count.
  const unreadCount = useAsync(async () => (await supabase.from('notifications').select('id', { count: 'exact', head: true }).is('read_at', null)).count ?? 0, [p.id]).data ?? 0;
  const first = p.full_name.split(' ')[0] || 'friend';
  return (
    <header className="persona-hero dash-rise gl-elev overflow-hidden p-6 sm:p-8" aria-labelledby="welcome-h">
      <div className="flex flex-wrap items-start justify-between gap-5">
        <div className="flex min-w-0 items-center gap-4">
          <MyAvatar size={64} />
          <div className="min-w-0">
            <p className="dash-eyebrow">{new Intl.DateTimeFormat(undefined, { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date())}</p>
            <h1 id="welcome-h" className="text-3xl text-[var(--heading)] sm:text-4xl">Welcome back, {first}.</h1>
            <p className="mt-1 text-[var(--fg)]">Your next opportunity could be closer than you think.</p>
          </div>
        </div>
        <Link to="/app/notifications" className="inline-flex min-h-[44px] items-center gap-2 rounded-full bg-[var(--card)] px-4 text-sm font-semibold text-[var(--heading)] ring-1 ring-[var(--glass-border)]">
          {unreadCount ? <><span className="h-2.5 w-2.5 rounded-full bg-[#D99A25]" aria-hidden />{unreadCount} unread {unreadCount === 1 ? 'notification' : 'notifications'}</> : 'No unread notifications'}
        </Link>
      </div>
      <nav aria-label="Where to start" className="mt-6 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        {[['/app/universities?tab=scholarships', 'Explore scholarships', HandHeart], ['/app/universities', 'Find universities', Landmark], ['/app/mentors', 'Discover mentors', Users], ['/app/universities?tab=matcher', 'University matcher', Sparkles]].map(([to, label, Icon]) => {
          const I = Icon as typeof Users;
          return <Link key={to as string} to={to as string} className="gl-solid gl-lift flex min-h-[56px] items-center gap-3 px-4 text-sm font-semibold text-[var(--heading)]"><I className="h-5 w-5 text-accent" aria-hidden />{label as string}<ArrowRight className="ml-auto h-4 w-4 text-[var(--muted)]" aria-hidden /></Link>;
        })}
      </nav>
      {c.pct < 100 && <p className="mt-4 text-sm text-[var(--fg)]">Next step: <Link to="/app/profile" className="font-semibold text-accent underline">finish your profile</Link> so suggestions fit you ({c.pct}% complete).</p>}
    </header>
  );
}

export function ProfileCard() {
  const { profile } = useAuth(); const c = profileCompletion(profile!);
  return (
    <GlassPanel aria-labelledby="pc-h" i={1}>
      <SectionHead id="pc-h" eyebrow="Your profile" title="Make suggestions fit you" to="/app/profile" linkLabel="Edit profile" />
      <div className="flex items-center gap-5">
        <ProgressRing value={c.pct} label="Profile completion" />
        <div className="min-w-0 text-sm text-[var(--fg)]">
          {c.pct === 100 ? <p>Your profile is complete.</p> : <><p>Still to add: <strong>{c.missing.join(', ')}</strong>.</p><p className="mt-1 text-[var(--muted)]">All optional. Share only what you are comfortable with.</p></>}
        </div>
      </div>
    </GlassPanel>
  );
}

/* ---------- Opportunities ---------- */
type Opp = { id: string; title: string; kind: string; deadline: string | null; url: string | null };
export function OpportunityDiscovery() {
  const { profile } = useAuth(); const p = profile!;
  const [kind, setKind] = useState('all');
  const [savedIds, setSaved] = useState<Set<string> | null>(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState('');
  return (
    <GlassPanel surface="elevated" aria-labelledby="opp-h" i={2}>
      <SectionHead id="opp-h" eyebrow="Discover" title="Opportunities worth exploring." to="/app/opportunities" linkLabel="All opportunities" />
      <Module rows={3} deps={[p.id]} load={async () => {
        const today = new Date().toISOString().slice(0, 10);
        const [o, s] = await Promise.all([
          supabase.from('opportunities').select('id,title,kind,deadline,url').eq('is_published', true).order('deadline', { ascending: true, nullsFirst: false }).limit(40),
          supabase.from('saved_opportunities').select('opportunity_id').eq('user_id', p.id),
        ]);
        return { opps: (unwrap(o) as Opp[]).filter((x) => !x.deadline || x.deadline >= today), saved: new Set((unwrap(s) as { opportunity_id: string }[]).map((x) => x.opportunity_id)) };
      }}>
        {(d) => {
          const have = savedIds ?? d.saved;
          const terms = [...p.academic_interests, ...p.areas_of_interest, ...p.opportunity_preferences].map((t) => t.toLowerCase());
          const ranked = d.opps.map((o) => ({ o, hit: terms.find((t) => o.title.toLowerCase().includes(t) || o.kind.includes(t.replace(/s$/, ''))) })).sort((a, b) => Number(!!b.hit) - Number(!!a.hit));
          const kinds = ['all', ...Array.from(new Set(d.opps.map((o) => o.kind)))];
          const list = ranked.filter((x) => kind === 'all' || x.o.kind === kind).slice(0, 6);
          const toggle = async (o: Opp) => {
            setBusy(o.id); setErr('');
            const on = have.has(o.id);
            const r = on ? await supabase.from('saved_opportunities').delete().eq('user_id', p.id).eq('opportunity_id', o.id) : await supabase.from('saved_opportunities').insert({ user_id: p.id, opportunity_id: o.id });
            setBusy('');
            if (r.error) { setErr('That could not be saved. Please try again.'); return; }
            const n = new Set(have); if (on) n.delete(o.id); else n.add(o.id); setSaved(n);
          };
          return (
            <>
              <div role="group" aria-label="Filter by type" className="mb-4 flex flex-wrap gap-2">
                {kinds.map((k) => <button key={k} type="button" aria-pressed={kind === k} onClick={() => setKind(k)} className={cx('min-h-[40px] rounded-full px-4 text-sm font-medium capitalize ring-1 ring-[var(--glass-border)]', kind === k ? 'bg-forest text-ivory' : 'bg-[var(--card)] text-[var(--heading)]')}>{k === 'all' ? 'All' : k}</button>)}
              </div>
              {err && <p role="alert" className="mb-3 text-sm text-[#8A1F2B]">{err}</p>}
              {!list.length ? <TextEmpty to="/app/opportunities" cta="Browse all opportunities">Nothing is listed for this type right now.</TextEmpty> : (
                <ul className="grid gap-3 md:grid-cols-2">
                  {list.map(({ o, hit }) => (
                    <li key={o.id} className="gl-solid gl-lift flex flex-col gap-2 p-4">
                      <div className="flex items-start justify-between gap-2"><StatusBadge tone="info">{o.kind}</StatusBadge>{o.deadline && <span className="text-xs font-medium text-[var(--muted)]">Deadline {fmtDate(o.deadline)}</span>}</div>
                      <h3 className="font-sans text-base font-semibold text-[var(--heading)]">{o.title}</h3>
                      <p className="text-xs text-[var(--muted)]">{hit ? `Suggested because you chose “${hit}”. This does not mean you are eligible; check the requirements.` : 'Shown by soonest deadline. Check the requirements before you apply.'}</p>
                      <div className="mt-auto flex items-center justify-between gap-2 pt-1">
                        <Link to="/app/opportunities" className="inline-flex min-h-[44px] items-center gap-1 text-sm font-semibold text-accent hover:underline">View details<ArrowRight className="h-4 w-4" aria-hidden /></Link>
                        <button type="button" onClick={() => void toggle(o)} disabled={busy === o.id} aria-pressed={have.has(o.id)} aria-label={have.has(o.id) ? `Remove ${o.title} from saved` : `Save ${o.title}`} className="grid min-h-[44px] min-w-[44px] place-items-center rounded-xl hover:bg-black/5">
                          {have.has(o.id) ? <BookmarkCheck className="h-5 w-5 text-accent" aria-hidden /> : <Bookmark className="h-5 w-5" aria-hidden />}
                        </button>
                      </div>
                    </li>))}
                </ul>)}
            </>);
        }}
      </Module>
    </GlassPanel>
  );
}

/* ---------- Scholarships and universities (read from the published directory) ---------- */
type Spot = { universities: { slug: string; name: string; city: string | null; province: string | null; sector: string | null; programs_public: number; deadline_status: string | null }[]; scholarships: { name: string; kind: string | null; eligibility: string | null; amount_text: string | null; deadline_text: string | null; open_status: string; university_name: string; university_slug: string }[] };
const SCH: Record<string, [string, Tone]> = { open: ['Open, per the source', 'success'], not_confirmed: ['Status not confirmed', 'warning'], unknown: ['Status unknown', 'neutral'] };
const spot = async (): Promise<Spot> => { const r = (unwrap(await supabase.rpc('public_home_spotlight')) ?? {}) as Partial<Spot>; return { universities: Array.isArray(r.universities) ? r.universities : [], scholarships: Array.isArray(r.scholarships) ? r.scholarships : [] }; };

export function ScholarshipWidget() {
  return (
    <GlassPanel aria-labelledby="sch-h" i={3}>
      <SectionHead id="sch-h" eyebrow="Funding" title="Funding your educational journey." to="/app/universities?tab=scholarships" linkLabel="All scholarships" />
      <Module load={spot} deps={[]} rows={3}>
        {(d) => !d.scholarships.length ? <TextEmpty to="/scholarships" cta="Open the scholarships page">No scholarship records are published yet.</TextEmpty> : (
          <ul className="grid gap-3">
            {d.scholarships.slice(0, 4).map((s) => { const [t, tone] = SCH[s.open_status] ?? SCH.unknown; return (
              <li key={s.university_slug + s.name} className="gl-solid p-4">
                <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-sans text-sm font-semibold text-[var(--heading)]">{s.name}</h3><StatusBadge tone={tone}>{t}</StatusBadge></div>
                <p className="text-xs text-[var(--muted)]">{s.university_name}{s.kind ? ` · ${s.kind}` : ''}</p>
                {s.eligibility && <p className="mt-1 line-clamp-2 text-sm text-[var(--fg)]">{s.eligibility}</p>}
                {(s.deadline_text || s.amount_text) && <p className="mt-1 text-xs text-[var(--muted)]">{[s.deadline_text && `Deadline: ${s.deadline_text}`, s.amount_text && `Amount: ${s.amount_text}`].filter(Boolean).join(' · ')}</p>}
              </li>); })}
          </ul>)}
      </Module>
      <p className="mt-3 text-xs text-[var(--muted)]">Details come from each provider and can change. Confirm eligibility and dates with the provider.</p>
    </GlassPanel>
  );
}

export function UniversityWidget() {
  const { profile } = useAuth();
  return (
    <GlassPanel aria-labelledby="uni-h" i={4}>
      <SectionHead id="uni-h" eyebrow="Universities" title="Find the right university for your ambitions." to="/app/universities" linkLabel="Explore all" />
      <Module load={async () => {
        const [s, saved] = await Promise.all([spot(), supabase.from('saved_universities').select('university_id,universities(name,city)').eq('user_id', profile!.id).limit(4)]);
        return { s, saved: unwrap(saved) as unknown as { universities: { name: string; city: string | null } | null }[] };
      }} deps={[profile?.id]} rows={3}>
        {({ s, saved }) => (
          <>
            {!s.universities.length ? <TextEmpty to="/universities" cta="Open the directory">No universities are published yet.</TextEmpty> : (
              <ul className="grid gap-3 sm:grid-cols-2">
                {s.universities.slice(0, 4).map((u) => (
                  <li key={u.slug}><Link to={`/universities/${u.slug}`} className="gl-solid gl-lift block p-4">
                    <h3 className="font-sans text-sm font-semibold text-[var(--heading)]">{u.name}</h3>
                    <p className="mt-0.5 flex items-center gap-1 text-xs text-[var(--muted)]"><MapPin className="h-3.5 w-3.5" aria-hidden />{[u.city, u.province].filter(Boolean).join(', ') || 'Location not listed'}</p>
                    <p className="mt-2 text-xs text-[var(--fg)]">{u.programs_public > 0 ? `${u.programs_public} programmes listed` : 'Programmes not listed yet'}{u.deadline_status ? ' · admission dates on file' : ''}</p>
                  </Link></li>))}
              </ul>)}
            <div className="mt-4 border-t border-[var(--glass-border)] pt-3">
              <p className="dash-eyebrow">Your saved universities</p>
              {saved.length ? <ul className="mt-2 flex flex-wrap gap-2">{saved.map((x, i) => x.universities && <li key={i}><Link to="/app/universities?tab=saved" className="inline-flex min-h-[40px] items-center rounded-full bg-[var(--bg-2)] px-3 text-sm text-[var(--heading)]">{x.universities.name}</Link></li>)}</ul> : <p className="mt-1 text-sm text-[var(--muted)]">Nothing saved yet. Save universities from the explorer to compare them later.</p>}
            </div>
          </>)}
      </Module>
    </GlassPanel>
  );
}

export function MatcherPanel() {
  return (
    <GlassPanel surface="elevated" aria-labelledby="match-h" i={5} className="persona-hero">
      <p className="dash-eyebrow">University matcher</p>
      <h2 id="match-h" className="t-card text-[var(--heading)]">Not sure where to start?</h2>
      <p className="mt-2 max-w-xl text-[var(--fg)]">Explore university options based on your interests, preferences and available academic information. Results are a starting point for your own research, not a prediction of admission.</p>
      <Link to="/app/universities?tab=matcher" className="btn-primary mt-4"><Sparkles className="h-4 w-4" aria-hidden />Find my university matches</Link>
    </GlassPanel>
  );
}

/* ---------- Mentors, mentorship space ---------- */
type Mentor = { id: string; full_name: string; avatar_url: string | null; avatar_path: string | null; headline: string; expertise: string[]; categories: string[] };
export function MentorDiscovery() {
  return (
    <GlassPanel aria-labelledby="men-h" i={6}>
      <SectionHead id="men-h" eyebrow="Guidance" title="Guidance from people who understand your journey." to="/app/mentors" linkLabel="Explore all mentors" />
      <Module rows={3} deps={[]} load={async () => unwrap(await supabase.from('mentor_public').select('id,full_name,avatar_url,avatar_path,headline,expertise,categories').order('featured', { ascending: false }).limit(3)) as unknown as Mentor[]}>
        {(m) => !m.length ? <TextEmpty to="/app/mentors" cta="See the mentors page">No mentors are available to book yet.</TextEmpty> : (
          <ul className="grid gap-3 sm:grid-cols-3">
            {m.map((x) => (
              <li key={x.id}><Link to={`/app/mentors/${x.id}`} className="gl-solid gl-lift flex h-full flex-col gap-2 p-4">
                <div className="flex items-center gap-3"><PhotoAvatar name={x.full_name} path={x.avatar_path} fallback={x.avatar_url} size={44} /><h3 className="font-sans text-sm font-semibold text-[var(--heading)]">{x.full_name}</h3></div>
                <p className="line-clamp-2 text-sm text-[var(--fg)]">{x.headline || 'Mentor on DAIRA'}</p>
                {x.expertise.length > 0 && <p className="mt-auto text-xs text-[var(--muted)]">{x.expertise.slice(0, 3).join(' · ')}</p>}
              </Link></li>))}
          </ul>)}
      </Module>
    </GlassPanel>
  );
}

export function MentorshipSpace() {
  const { profile } = useAuth();
  return (
    <GlassPanel aria-labelledby="ms-h" i={7}>
      <SectionHead id="ms-h" eyebrow="Mentorship" title="My mentorship space" to="/app/bookings" linkLabel="All sessions" />
      <Module rows={2} deps={[profile?.id]} load={async () => unwrap(await supabase.from('mentorship_bookings').select('id,service_title,mentor_name,starts_at,status').eq('participant_id', profile!.id).order('starts_at', { ascending: false }).limit(30)) as unknown as { id: string; service_title: string; mentor_name: string; starts_at: string; status: string }[]}>
        {(b) => {
          if (!b.length) return <TextEmpty to="/app/mentors" cta="Discover mentors">You have not booked a session yet.</TextEmpty>;
          const now = Date.now();
          const live = b.filter((x) => ['pending', 'awaiting_payment', 'payment_verification', 'confirmed'].includes(x.status) && new Date(x.starts_at).getTime() >= now - 3600e3).sort((a, c) => a.starts_at.localeCompare(c.starts_at));
          const done = b.filter((x) => x.status === 'completed').length;
          return (
            <>
              <p className="mb-3 text-sm text-[var(--muted)]">{live.length} upcoming or waiting · {done} completed</p>
              {live.length ? <ul className="grid gap-2">{live.slice(0, 3).map((x) => <li key={x.id}><Link to="/app/bookings" className="gl-solid gl-lift flex flex-wrap items-center justify-between gap-2 p-3 text-sm"><span><span className="block font-medium text-[var(--heading)]">{x.service_title}</span><span className="text-xs text-[var(--muted)]">with {x.mentor_name} · {new Date(x.starts_at).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}</span></span><BookingStatus status={x.status} /></Link></li>)}</ul> : <TextEmpty to="/app/mentors" cta="Book another session">Nothing upcoming right now.</TextEmpty>}
            </>);
        }}
      </Module>
    </GlassPanel>
  );
}

/* ---------- Financial assistance ---------- */
const ASST: Record<string, string> = { draft: 'Draft, not submitted yet', submitted: 'Submitted', initial_review: 'Being reviewed', info_required: 'We need more information from you', financial_assessment: 'Being assessed', awaiting_approval: 'Waiting for a decision', approved: 'Approved', partially_approved: 'Partly approved', rejected: 'Not approved this time', withdrawn: 'Withdrawn', expired: 'Expired' };
export function FinancialPanel() {
  return (
    <GlassPanel aria-labelledby="fa-h" i={8}>
      <SectionHead id="fa-h" eyebrow="Financial assistance" title="Understand your financial assistance options." to="/app/assistance" linkLabel="Open assistance" />
      <Module rows={1} deps={[]} load={async () => ((await supabase.rpc('my_dfap')).data ?? []) as { status: string; reference: string }[]}>
        {(a) => (
          <>
            {a[0] ? <p className="text-sm text-[var(--fg)]">Your application <strong>{a[0].reference}</strong>: {ASST[a[0].status] ?? a[0].status.replace(/_/g, ' ')}.</p> : <p className="text-sm text-[var(--fg)]">You have not started an application.</p>}
            <p className="mt-2 text-xs text-[var(--muted)]">An assessment gives guidance and does not guarantee funding. Only you and authorised DAIRA reviewers can see your answers.</p>
            {!a[0] && <Link to="/app/assistance" className="btn-ghost mt-3">See how it works</Link>}
          </>)}
      </Module>
    </GlassPanel>
  );
}

/* ---------- Learning, notifications, activity ---------- */
export function LearningCentre() {
  return (
    <GlassPanel aria-labelledby="lc-h" i={9}>
      <SectionHead id="lc-h" eyebrow="Learning centre" title="Keep learning. Keep moving forward." to="/resources" linkLabel="Resource library" />
      <Module rows={3} deps={[]} load={async () => unwrap(await supabase.from('blog_posts').select('slug,title,excerpt,tags,published_at').eq('status', 'published').order('published_at', { ascending: false }).limit(3)) as unknown as { slug: string; title: string; excerpt: string | null; tags: string[] }[]}>
        {(p) => !p.length ? <TextEmpty to="/app/learning" cta="Open the learning hub">No articles are published yet.</TextEmpty> : (
          <ul className="grid gap-3 md:grid-cols-3">
            {p.map((x) => <li key={x.slug}><Link to={`/blog/${x.slug}`} className="gl-solid gl-lift flex h-full flex-col gap-1 p-4">
              {x.tags[0] && <StatusBadge tone="info">{x.tags[0]}</StatusBadge>}
              <h3 className="font-sans text-sm font-semibold text-[var(--heading)]">{x.title}</h3>
              {x.excerpt && <p className="line-clamp-3 text-sm text-[var(--fg)]">{x.excerpt}</p>}
              <span className="mt-auto pt-2 text-sm font-semibold text-accent">Read more</span>
            </Link></li>)}
          </ul>)}
      </Module>
      <p className="mt-3 text-sm"><Link to="/app/learning" className="font-semibold text-accent hover:underline">Your learning hub</Link> · <Link to="/app/courses" className="font-semibold text-accent hover:underline">Courses</Link></p>
    </GlassPanel>
  );
}

export function NotificationPreview() {
  const { profile } = useAuth();
  return (
    <GlassPanel aria-labelledby="nt-h" i={10}>
      <SectionHead id="nt-h" eyebrow="Updates" title="Notifications" to="/app/notifications" linkLabel="Open centre" />
      <Module rows={2} deps={[profile?.id]} load={async () => unwrap(await supabase.from('notifications').select('id,title,body,link,created_at,read_at').eq('user_id', profile!.id).order('created_at', { ascending: false }).limit(4)) as unknown as { id: string; title: string; body: string | null; link: string | null; created_at: string; read_at: string | null }[]}>
        {(n) => !n.length ? <TextEmpty>You are all caught up. Updates about sessions, assistance and DAIRA announcements appear here.</TextEmpty> : (
          <ul className="grid gap-2">{n.map((x) => <li key={x.id}><Link to={x.link && x.link.startsWith('/') ? x.link : '/app/notifications'} className="gl-solid gl-lift flex items-start gap-3 p-3"><span aria-hidden className={cx('mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full', x.read_at ? 'bg-[var(--glass-border)]' : 'bg-[#D99A25]')} /><span className="min-w-0 text-sm"><span className={cx('block', !x.read_at && 'font-semibold')}>{!x.read_at && <span className="sr-only">Unread: </span>}{x.title}</span><time dateTime={x.created_at} className="text-xs text-[var(--muted)]">{new Date(x.created_at).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}</time></span></Link></li>)}</ul>)}
      </Module>
    </GlassPanel>
  );
}

const LABEL: Record<string, string> = { saved_opportunity: 'Saved an opportunity', saved_university: 'Saved a university' };
export function ActivityPanel() {
  const { profile } = useAuth();
  return (
    <GlassPanel aria-labelledby="ac-h" i={11}>
      <SectionHead id="ac-h" eyebrow="Your activity" title="Recent activity" />
      <Module rows={3} deps={[profile?.id]} load={async () => unwrap(await supabase.from('user_activity_logs').select('id,action,created_at').eq('user_id', profile!.id).order('created_at', { ascending: false }).limit(6)) as unknown as { id: number; action: string; created_at: string }[]}>
        {(a) => <ActivityTimeline empty="Nothing recorded yet. Saving an opportunity or booking a session will show up here." events={a.map((x) => ({ id: String(x.id), title: LABEL[x.action] ?? x.action.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase()), at: x.created_at }))} />}
      </Module>
    </GlassPanel>
  );
}

export function MoreToExplore() {
  const items: [string, string, typeof Compass][] = [['/app/universities', 'Universities', Landmark], ['/app/universities?tab=scholarships', 'Scholarships', HandHeart], ['/app/opportunities', 'Opportunities', Compass], ['/app/mentors', 'Mentors', Users], ['/app/learning', 'Learning', GraduationCap], ['/resources', 'Resource library', Search]];
  return (
    <GlassPanel surface="elevated" aria-labelledby="more-h" i={12} className="persona-hero">
      <h2 id="more-h" className="t-card text-[var(--heading)]">There is more to explore.</h2>
      <ul className="mt-4 grid grid-cols-2 gap-2 md:grid-cols-3 lg:grid-cols-6">
        {items.map(([to, label, I]) => <li key={label}><Link to={to} className="gl-solid gl-lift flex min-h-[72px] flex-col justify-between p-3 text-sm font-semibold text-[var(--heading)]"><I className="h-5 w-5 text-accent" aria-hidden />{label}</Link></li>)}
      </ul>
    </GlassPanel>
  );
}

export function useStudentCompletion() { const { profile } = useAuth(); return useMemo(() => profileCompletion(profile!), [profile]); }
