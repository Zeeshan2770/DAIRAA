import { Link } from 'react-router-dom';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';
import { unwrap, useAsync } from '@/lib/hooks';
import { Banner, Skeleton } from '@/ui/primitives';
import { Empty, Grid, Header, Panel, Tile, count, fmt } from '../kit';

type Session = { id: string; title: string; scheduled_at: string; status: string; instructor_name: string | null };
type Programme = { id: string; name: string };

export default function CoordinatorDashboard() {
  const { profile } = useAuth();
  const d = useAsync(async () => {
    const [s, progs, reports, mentorApps, volApps, contacts, dfap] = await Promise.all([
      supabase.from('live_sessions').select('id,title,scheduled_at,status,instructor_name').in('status', ['scheduled', 'live']).gte('scheduled_at', new Date(Date.now() - 3 * 3600e3).toISOString()).order('scheduled_at').limit(6),
      supabase.from('programmes').select('id,name').order('name').limit(8),
      count('message_reports', (q) => q.eq('status', 'open')),
      count('mentor_applications', (q) => q.in('status', ['submitted', 'under_review'])),
      count('volunteer_applications', (q) => q.in('status', ['submitted', 'under_review'])),
      count('contact_requests', (q) => q.eq('status', 'new')),
      count('dfap_applications', (q) => q.in('status', ['submitted', 'initial_review', 'financial_assessment', 'awaiting_approval'])),
    ]);
    return { s: unwrap(s) as Session[], progs: unwrap(progs) as Programme[], reports, mentorApps, volApps, contacts, dfap };
  }, []);
  const x = d.data;
  if (!x) return <div className="mx-auto max-w-5xl p-4 sm:p-6">{d.error ? <Banner kind="error">{d.error}</Banner> : <Skeleton className="h-64" />}</div>;
  return (
    <div className="mx-auto grid max-w-6xl gap-5 p-4 sm:p-6">
      <Header title={`Coordinator desk${profile?.full_name ? `, ${profile.full_name.split(' ')[0]}` : ''}`} lead="What needs a decision today, and what is running this week." actions={<><Link to="/app/live/new" className="btn-primary">Schedule a session</Link><Link to="/app/team-profile" className="btn-ghost">My team profile</Link><Link to="/app/manage" className="btn-ghost">Manage</Link></>} />
      {d.error && <Banner kind="error">{d.error}</Banner>}
      {d.loading ? <Skeleton className="h-24" /> : <Grid>
        <Tile label="Reports to review" value={x!.reports} to="/app/moderation" tone="attention" />
        <Tile label="Mentor applications" value={x!.mentorApps} to="/app/manage" tone="attention" />
        <Tile label="Volunteer applications" value={x!.volApps} to="/app/manage" tone="attention" />
        <Tile label="New messages to the team" value={x!.contacts} to="/app/manage" tone="attention" />
        <Tile label="Assistance in review" value={x!.dfap} to="/app/assistance/review" tone="attention" />
      </Grid>}
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Sessions coming up" to="/app/live" linkLabel="All sessions">
          {d.loading ? <Skeleton className="h-20" /> : !x!.s.length ? <Empty text="No sessions scheduled." /> : <ul className="grid gap-2">{x!.s.map((s) => <li key={s.id}><Link to={`/app/live/${s.id}`} className="flex items-start justify-between gap-3 text-sm hover:underline"><span>{s.title}<br /><span className="text-xs text-[var(--muted)]">{s.instructor_name || 'No instructor set'}{s.status === 'live' ? ' · live now' : ''}</span></span><span className="text-[var(--muted)]">{fmt(s.scheduled_at)}</span></Link></li>)}</ul>}
        </Panel>
        <Panel title="Programmes" to="/app/programmes">
          {d.loading ? <Skeleton className="h-20" /> : !x!.progs.length ? <Empty text="No programmes yet." /> : <ul className="grid gap-1.5 text-sm">{x!.progs.map((p) => <li key={p.id}><Link to="/app/programmes" className="hover:underline">{p.name}</Link></li>)}</ul>}
        </Panel>
      </div>
    </div>
  );
}
