import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ArrowDown, ArrowUp, Bookmark, Calendar, Compass, Eye, EyeOff, Megaphone, Settings2, Users, Video } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';
import { fmtDate, fmtDateTime, unwrap, useAsync } from '@/lib/hooks';
import MyDaira from './student/MyDaira';
import { ActivityPanel, FinancialPanel, LearningCentre, MatcherPanel, MentorDiscovery, MentorshipSpace, MoreToExplore, NotificationPreview, OpportunityDiscovery, ProfileCard, ScholarshipWidget, StudentWelcome, UniversityWidget } from '@/dashboards/student/modules';
import { Banner, Button, EmptyState, GlassCard, Skeleton, cx } from '@/ui/primitives';

type Opp = { id: string; title: string; kind: string; deadline: string | null; url: string | null };
type Sess = { id: string; title: string; scheduled_at: string; status: string; provider: string };
type App = { id: string; status: string; opportunities: { title: string } | null };
type Ann = { id: string; title: string; body: string; created_at: string };

const WIDGETS = ['completion', 'recommended', 'deadlines', 'applications', 'saved', 'live', 'programmes', 'announcements', 'activity', 'activityChart', 'participation', 'deadlineChart', 'events', 'learning'] as const;
type W = (typeof WIDGETS)[number];
/** These now have their own modules above, so the customisable grid below skips them. */
const COVERED: W[] = ['completion', 'recommended', 'saved'];
const TITLES: Record<W, string> = { completion: 'Profile completion', recommended: 'Recommended for you', deadlines: 'Upcoming deadlines', applications: 'Application progress', saved: 'Saved opportunities', live: 'Upcoming live classes', programmes: 'Active programmes', announcements: 'Announcements', activity: 'Recent activity', activityChart: 'Your activity, last 14 days', participation: 'Programme participation', deadlineChart: 'Days until deadlines', events: 'Upcoming events', learning: 'Learning progress' };

export default function Dashboard() {
  const { profile } = useAuth();
  const [order, setOrder] = useState<W[]>([...WIDGETS]);
  const [hidden, setHidden] = useState<W[]>([]);
  const [editing, setEditing] = useState(false);
  const [saveErr, setSaveErr] = useState('');

  const data = useAsync(async () => {
    const today = new Date().toISOString().slice(0, 10);
    const [opps, sess, apps, saved, anns, progs, acts, prefs, series, part, overview, evs, learn] = await Promise.all([
      supabase.from('opportunities').select('id,title,kind,deadline,url').eq('is_published', true).order('deadline', { ascending: true, nullsFirst: false }).limit(40),
      supabase.from('live_sessions').select('id,title,scheduled_at,status,provider').in('status', ['scheduled', 'live']).gte('scheduled_at', new Date(Date.now() - 3 * 3600e3).toISOString()).order('scheduled_at').limit(5),
      supabase.from('applications').select('id,status,opportunities(title)').eq('user_id', profile!.id),
      supabase.from('saved_opportunities').select('opportunities(id,title,kind,deadline,url)').eq('user_id', profile!.id).limit(6),
      supabase.from('announcements').select('id,title,body,created_at').order('created_at', { ascending: false }).limit(4),
      supabase.from('programme_members').select('programmes(id,name)').eq('user_id', profile!.id),
      supabase.from('user_activity_logs').select('id,action,created_at').eq('user_id', profile!.id).order('created_at', { ascending: false }).limit(6),
      supabase.from('dashboard_preferences').select('widget_order,hidden_widgets').eq('user_id', profile!.id).maybeSingle(),
      supabase.rpc('my_activity_by_day', { days: 14 }),
      supabase.rpc('my_participation'),
      supabase.rpc('staff_overview'),
      supabase.from('events').select('id,title,starts_at').eq('is_published', true).gte('starts_at', new Date().toISOString()).order('starts_at').limit(4),
      supabase.rpc('my_learning_summary'),
    ]);
    return {
      opps: unwrap(opps) as Opp[], sess: unwrap(sess) as Sess[], apps: unwrap(apps) as unknown as App[],
      saved: (unwrap(saved) as unknown as { opportunities: Opp | null }[]).map((s) => s.opportunities).filter(Boolean) as Opp[],
      anns: unwrap(anns) as Ann[], progs: (unwrap(progs) as unknown as { programmes: { id: string; name: string } | null }[]).map((p) => p.programmes).filter(Boolean) as { id: string; name: string }[],
      acts: unwrap(acts) as { id: number; action: string; created_at: string }[], prefs: prefs.data as { widget_order: string[]; hidden_widgets: string[] } | null, today,
      evs: (evs.data ?? []) as { id: string; title: string; starts_at: string }[], learn: ((learn.data ?? [])[0] ?? { available: 0, completed: 0 }) as { available: number; completed: number },
      series: (series.data ?? []) as { day: string; n: number }[], part: (part.data ?? []) as { programme: string; registered: number; attended: number }[],
      overview: ((overview.data ?? [])[0] ?? null) as { upcoming_sessions: number; live_sessions: number; open_reports: number; members: number } | null,
    };
  }, [profile?.id]);

  useEffect(() => {
    const p = data.data?.prefs;
    if (!p) return;
    const known = p.widget_order.filter((w): w is W => (WIDGETS as readonly string[]).includes(w));
    setOrder([...known, ...WIDGETS.filter((w) => !known.includes(w))]);
    setHidden(p.hidden_widgets.filter((w): w is W => (WIDGETS as readonly string[]).includes(w)));
  }, [data.data?.prefs]);

  async function persist(o: W[], h: W[]) {
    setOrder(o); setHidden(h); setSaveErr('');
    const { error } = await supabase.from('dashboard_preferences').upsert({ user_id: profile!.id, widget_order: o, hidden_widgets: h });
    if (error) setSaveErr('Your layout could not be saved.');
  }
  const move = (w: W, d: -1 | 1) => { const i = order.indexOf(w); const j = i + d; if (j < 0 || j >= order.length) return; const o = [...order]; [o[i], o[j]] = [o[j], o[i]]; void persist(o, hidden); };
  const toggleHide = (w: W) => void persist(order, hidden.includes(w) ? hidden.filter((x) => x !== w) : [...hidden, w]);

  const completion = useMemo(() => {
    if (!profile) return { pct: 0, missing: [] as string[] };
    const checks: [string, boolean][] = [['Full name', !!profile.full_name], ['Country', !!profile.country], ['Education level', !!profile.education_level], ['Institution', !!profile.institution], ['Academic interests', profile.academic_interests.length > 0], ['Areas of interest', profile.areas_of_interest.length > 0]];
    return { pct: Math.round((checks.filter(([, ok]) => ok).length / checks.length) * 100), missing: checks.filter(([, ok]) => !ok).map(([n]) => n) };
  }, [profile]);

  const d = data.data;
  const statusCounts = useMemo(() => { const m = new Map<string, number>(); d?.apps.forEach((a) => m.set(a.status, (m.get(a.status) ?? 0) + 1)); return [...m.entries()]; }, [d]);
  const recommended = useMemo(() => {
    if (!d || !profile) return [];
    const terms = [...profile.academic_interests, ...profile.areas_of_interest, ...profile.opportunity_preferences].map((t) => t.toLowerCase());
    const score = (o: Opp) => terms.filter((t) => o.title.toLowerCase().includes(t) || o.kind.includes(t.replace(/s$/, ''))).length;
    return d.opps.filter((o) => !o.deadline || o.deadline >= d.today).map((o) => ({ o, s: score(o) })).filter((x) => x.s > 0).sort((a, b) => b.s - a.s).slice(0, 4).map((x) => x.o);
  }, [d, profile]);

  const render: Record<W, () => ReactNode> = {
    completion: () => completion.pct === 100 ? <p className="text-sm text-[var(--muted)]">Your profile is complete.</p> : (
      <div><div className="flex items-baseline gap-2"><span className="font-display text-4xl text-forest">{completion.pct}%</span><span className="text-sm text-[var(--muted)]">complete</span></div>
        <div className="mt-3 h-2 overflow-hidden rounded-full bg-sage" role="progressbar" aria-label="Profile completion" aria-valuenow={completion.pct} aria-valuemin={0} aria-valuemax={100}><div className="h-full rounded-full bg-gold" style={{ width: `${completion.pct}%` }} /></div>
        <p className="mt-3 text-sm text-[var(--muted)]">Still to add: {completion.missing.join(', ')}.</p></div>),
    recommended: () => recommended.length ? <OppList items={recommended} /> : <Empty text="Add your interests to get recommendations that match what you care about." />,
    deadlines: () => { const up = d!.opps.filter((o) => o.deadline && o.deadline >= d!.today).slice(0, 5); return up.length ? <OppList items={up} showDeadline /> : <Empty text="No upcoming deadlines." />; },
    applications: () => statusCounts.length === 0 ? <Empty text="You have not started any applications yet." /> : (
      <div className="grid gap-2" aria-label="Application status distribution">
        {statusCounts.map(([s, n]) => (<div key={s} className="flex items-center gap-3 text-sm"><span className="w-28 capitalize">{s.replace('_', ' ')}</span>
          <div className="h-3 flex-1 rounded-full bg-sage"><div className="h-3 rounded-full bg-forest" style={{ width: `${(n / d!.apps.length) * 100}%` }} /></div><span className="w-6 text-right tabular-nums">{n}</span></div>))}
      </div>),
    saved: () => d!.saved.length ? <OppList items={d!.saved} /> : <Empty text="Bookmark opportunities to keep them here." />,
    live: () => d!.sess.length ? (<ul className="grid gap-2">{d!.sess.map((s) => (
      <li key={s.id}><Link to={`/app/live/${s.id}`} className="flex min-h-[44px] items-center justify-between gap-3 rounded-xl px-3 py-2 hover:bg-black/5"><span className="min-w-0"><span className="block truncate text-sm font-medium">{s.title}</span><span className="text-xs text-[var(--muted)]">{fmtDateTime(s.scheduled_at)}</span></span>
        {s.status === 'live' && <span className="rounded-full bg-[#B3303A] px-2.5 py-0.5 text-xs font-semibold text-white">LIVE</span>}</Link></li>))}</ul>) : <Empty text="No live classes scheduled." />,
    programmes: () => d!.progs.length ? <ul className="grid gap-1">{d!.progs.map((p) => <li key={p.id} className="rounded-xl px-3 py-2 text-sm">{p.name}</li>)}</ul> : <Empty text="You have not joined a programme yet." />,
    announcements: () => d!.anns.length ? <ul className="grid gap-3">{d!.anns.map((a) => <li key={a.id}><p className="text-sm font-medium">{a.title}</p><p className="line-clamp-2 text-sm text-[var(--muted)]">{a.body}</p><p className="text-xs text-[var(--muted)]">{fmtDate(a.created_at)}</p></li>)}</ul> : <Empty text="No announcements right now." />,
    events: () => d!.evs.length ? <ul className="grid gap-1">{d!.evs.map((e) => <li key={e.id}><Link to="/app/events" className="flex min-h-[44px] items-center justify-between gap-3 rounded-xl px-3 py-2 hover:bg-black/5"><span className="truncate text-sm font-medium">{e.title}</span><span className="shrink-0 text-xs text-[var(--muted)]">{fmtDateTime(e.starts_at)}</span></Link></li>)}</ul> : <Empty text="No upcoming events." />,
    learning: () => d!.learn.available === 0 ? <Empty text="No learning resources have been shared with you yet." /> : (<div><div className="flex items-baseline gap-2"><span className="font-display text-4xl text-forest">{d!.learn.completed}</span><span className="text-sm text-[var(--muted)]">of {d!.learn.available} completed</span></div><div className="mt-3 h-2 overflow-hidden rounded-full bg-sage" role="progressbar" aria-label="Learning progress" aria-valuenow={d!.learn.completed} aria-valuemin={0} aria-valuemax={d!.learn.available}><div className="h-full rounded-full bg-gold" style={{ width: `${(d!.learn.completed / d!.learn.available) * 100}%` }} /></div><Link to="/app/learning" className="mt-3 inline-block text-sm font-medium text-forest hover:underline">Open Learning Hub →</Link></div>),
    activityChart: () => <ActivityBars series={d!.series} />,
    participation: () => <ParticipationBars rows={d!.part} />,
    deadlineChart: () => <DeadlineBars items={d!.opps.filter((o) => o.deadline && o.deadline >= d!.today).slice(0, 5)} today={d!.today} />,
    activity: () => d!.acts.length ? <ul className="grid gap-2">{d!.acts.map((a) => <li key={a.id} className="flex justify-between text-sm"><span>{a.action.replace(/_/g, ' ')}</span><span className="text-xs text-[var(--muted)]">{fmtDate(a.created_at)}</span></li>)}</ul> : <Empty text="Your activity will show up here." />,
  };
  const icons: Record<W, ReactNode> = { completion: <Settings2 className="h-4 w-4" />, recommended: <Compass className="h-4 w-4" />, deadlines: <Calendar className="h-4 w-4" />, applications: <Bookmark className="h-4 w-4" />, saved: <Bookmark className="h-4 w-4" />, live: <Video className="h-4 w-4" />, programmes: <Users className="h-4 w-4" />, announcements: <Megaphone className="h-4 w-4" />, activity: <Calendar className="h-4 w-4" />, activityChart: <Calendar className="h-4 w-4" />, participation: <Users className="h-4 w-4" />, deadlineChart: <Calendar className="h-4 w-4" />, events: <Calendar className="h-4 w-4" />, learning: <Compass className="h-4 w-4" /> };

  // Charts appear only when there is real data behind them.
  const chartHasData = (w: W) => w === 'activityChart' ? !!d && d.series.some((x) => x.n > 0) : w === 'participation' ? !!d && d.part.length > 0 : w === 'deadlineChart' ? !!d && d.opps.some((o) => o.deadline && o.deadline >= d.today) : true;

  return (
    <div className="grid gap-6">
      <StudentWelcome />
      <div className="grid gap-5 lg:grid-cols-3">
        <div className="lg:col-span-2"><OpportunityDiscovery /></div>
        <div className="grid content-start gap-5"><ProfileCard /><MatcherPanel /></div>
      </div>
      <div className="grid gap-5 lg:grid-cols-2"><ScholarshipWidget /><UniversityWidget /></div>
      <MentorDiscovery />
      <div className="grid gap-5 lg:grid-cols-2"><MentorshipSpace /><FinancialPanel /></div>
      <LearningCentre />
      <div className="grid gap-5 lg:grid-cols-2"><NotificationPreview /><ActivityPanel /></div>
      <details className="gl group p-5">
        <summary className="flex min-h-[44px] cursor-pointer list-none items-center justify-between gap-2 font-semibold text-[var(--heading)]"><span>Membership and customisable widgets</span><span className="text-sm font-medium text-accent group-open:hidden">Show</span><span className="hidden text-sm font-medium text-accent group-open:inline">Hide</span></summary>
        <div className="mt-4 grid gap-6">
      {profile?.role === 'student' && <MyDaira profileComplete={completion.pct === 100} />}
      <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="t-card text-[var(--heading)]">More from your dashboard</h2><Button variant="ghost" onClick={() => setEditing((e) => !e)} aria-pressed={editing}><Settings2 className="h-4 w-4" />{editing ? 'Done' : 'Customise'}</Button></div>

      {data.error && <Banner kind="error">{data.error} <button className="font-semibold underline" onClick={data.reload}>Retry</button></Banner>}
      {saveErr && <Banner kind="error">{saveErr}</Banner>}

      <section className="grid gap-4 md:grid-cols-2">
        {order.filter((w) => !COVERED.includes(w) && (editing || !hidden.includes(w)) && chartHasData(w)).map((w) => (
          <GlassCard key={w} className={cx('p-5', hidden.includes(w) && 'opacity-50', (w === 'applications' || w === 'recommended') && 'md:col-span-1')}>
            <header className="mb-3 flex items-center justify-between gap-2">
              <h2 className="flex items-center gap-2 font-sans text-sm font-semibold uppercase tracking-wide text-[var(--muted)]">{icons[w]}{TITLES[w]}</h2>
              {editing && <div className="flex">
                <button className="rounded-lg p-2 hover:bg-black/5" onClick={() => move(w, -1)} aria-label={`Move ${TITLES[w]} up`}><ArrowUp className="h-4 w-4" /></button>
                <button className="rounded-lg p-2 hover:bg-black/5" onClick={() => move(w, 1)} aria-label={`Move ${TITLES[w]} down`}><ArrowDown className="h-4 w-4" /></button>
                <button className="rounded-lg p-2 hover:bg-black/5" onClick={() => toggleHide(w)} aria-label={hidden.includes(w) ? `Show ${TITLES[w]}` : `Hide ${TITLES[w]}`}>{hidden.includes(w) ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />}</button></div>}
            </header>
            {w === 'completion' || d ? render[w]() : <div className="grid gap-2"><Skeleton className="h-5" /><Skeleton className="h-5 w-2/3" /></div>}
          </GlassCard>))}
      </section>
        </div>
      </details>
      <MoreToExplore />
    </div>
  );
}

function Empty({ text }: { text: string }) { return <p className="text-sm text-[var(--muted)]">{text}</p>; }
function OppList({ items, showDeadline }: { items: Opp[]; showDeadline?: boolean }) {
  return (<ul className="grid gap-1">{items.map((o) => (
    <li key={o.id}><Link to="/app/opportunities" className="flex min-h-[44px] items-center justify-between gap-3 rounded-xl px-3 py-2 hover:bg-black/5">
      <span className="min-w-0"><span className="block truncate text-sm font-medium">{o.title}</span><span className="text-xs capitalize text-[var(--muted)]">{o.kind}</span></span>
      {(showDeadline || o.deadline) && o.deadline && <span className="shrink-0 text-xs font-medium text-forest">{fmtDate(o.deadline)}</span>}</Link></li>))}</ul>);
}
function ActivityBars({ series }: { series: { day: string; n: number }[] }) {
  const max = Math.max(...series.map((s) => s.n), 1);
  const total = series.reduce((a, s) => a + s.n, 0);
  return (
    <figure>
      <div className="flex h-24 items-end gap-1" role="img" aria-label={`${total} actions over the last ${series.length} days`}>
        {series.map((s) => <div key={s.day} title={`${fmtDate(s.day)}: ${s.n}`} className="flex-1 rounded-t bg-forest/80" style={{ height: `${Math.max((s.n / max) * 100, s.n ? 8 : 3)}%`, opacity: s.n ? 1 : 0.25 }} />)}
      </div>
      <figcaption className="mt-2 text-xs text-[var(--muted)]">{total} actions in {series.length} days</figcaption>
    </figure>
  );
}
function ParticipationBars({ rows }: { rows: { programme: string; registered: number; attended: number }[] }) {
  const max = Math.max(...rows.map((r) => r.registered), 1);
  return (
    <div className="grid gap-3">{rows.map((r) => (
      <div key={r.programme}><div className="mb-1 flex justify-between text-sm"><span className="truncate">{r.programme}</span><span className="tabular-nums text-[var(--muted)]">{r.attended} attended / {r.registered} registered</span></div>
        <div className="relative h-3 rounded-full bg-sage"><div className="absolute inset-y-0 left-0 rounded-full bg-gold" style={{ width: `${(r.registered / max) * 100}%` }} /><div className="absolute inset-y-0 left-0 rounded-full bg-forest" style={{ width: `${(r.attended / max) * 100}%` }} /></div></div>))}
      <p className="text-xs text-[var(--muted)]">Attendance counts only sessions a host or provider confirmed.</p></div>
  );
}
function DeadlineBars({ items, today }: { items: Opp[]; today: string }) {
  const days = (iso: string) => Math.max(0, Math.round((new Date(iso).getTime() - new Date(today).getTime()) / 86400000));
  const max = Math.max(...items.map((o) => days(o.deadline!)), 1);
  return (
    <ul className="grid gap-2.5">{items.map((o) => (
      <li key={o.id}><div className="mb-1 flex justify-between gap-3 text-sm"><span className="truncate">{o.title}</span><span className="shrink-0 tabular-nums text-[var(--muted)]">{days(o.deadline!)} days</span></div>
        <div className="h-2.5 rounded-full bg-sage"><div className={`h-2.5 rounded-full ${days(o.deadline!) <= 7 ? 'bg-[#B3303A]' : 'bg-forest'}`} style={{ width: `${Math.max((days(o.deadline!) / max) * 100, 4)}%` }} /></div></li>))}</ul>
  );
}
export { EmptyState };
