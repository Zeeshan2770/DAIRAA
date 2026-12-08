import { Link } from 'react-router-dom';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';
import { unwrap, useAsync } from '@/lib/hooks';
import { Banner, Skeleton } from '@/ui/primitives';
import { Empty, Grid, Header, Panel, Tile, count, fmt } from '../kit';

type Log = { id: number; action: string; created_at: string };
const DAYS = 14;

export default function AdminDashboard() {
  const { profile } = useAuth();
  const d = useAsync(async () => {
    const since = new Date(Date.now() - DAYS * 864e5).toISOString();
    const [total, students, mentors, volunteers, staff, suspended, mentorApps, volApps, dfap, donations, contacts, reports, uniReports, joined, logs] = await Promise.all([
      count('profiles'), count('profiles', (q) => q.eq('role', 'student')), count('profiles', (q) => q.eq('role', 'mentor')), count('profiles', (q) => q.eq('role', 'volunteer')),
      count('profiles', (q) => q.in('role', ['coordinator', 'admin'])), count('profiles', (q) => q.eq('status', 'suspended')),
      count('mentor_applications', (q) => q.in('status', ['submitted', 'under_review'])), count('volunteer_applications', (q) => q.in('status', ['submitted', 'under_review'])),
      count('dfap_applications', (q) => q.in('status', ['submitted', 'initial_review', 'financial_assessment', 'awaiting_approval'])),
      count('donations', (q) => q.eq('status', 'awaiting_verification')), count('contact_requests', (q) => q.eq('status', 'new')),
      count('message_reports', (q) => q.eq('status', 'open')), count('university_reports', (q) => q.eq('status', 'open')),
      supabase.from('profiles').select('created_at').gte('created_at', since).limit(2000),
      supabase.from('admin_audit').select('id,action,at').order('at', { ascending: false }).limit(8),
    ]);
    const perDay = new Map<string, number>();
    for (let i = DAYS - 1; i >= 0; i--) perDay.set(new Date(Date.now() - i * 864e5).toISOString().slice(0, 10), 0);
    for (const r of (joined.data ?? []) as { created_at: string }[]) { const k = r.created_at?.slice(0, 10); if (k && perDay.has(k)) perDay.set(k, (perDay.get(k) ?? 0) + 1); }
    return { total, students, mentors, volunteers, staff, suspended, mentorApps, volApps, dfap, donations, contacts, reports, uniReports, series: [...perDay], logs: ((unwrap(logs) as { id: number; action: string; at: string }[]) ?? []).map((l) => ({ id: l.id, action: l.action, created_at: l.at })) as Log[] };
  }, []);
  const x = d.data; const max = Math.max(1, ...(x?.series.map(([, n]) => n) ?? [1]));
  const waiting = x ? [x.mentorApps, x.volApps, x.dfap, x.donations, x.contacts, x.reports, x.uniReports].reduce<number>((a, b) => a + (b ?? 0), 0) : 0;
  if (!x) return <div className="mx-auto max-w-5xl p-4 sm:p-6">{d.error ? <Banner kind="error">{d.error}</Banner> : <Skeleton className="h-64" />}</div>;
  return (
    <div className="mx-auto grid max-w-6xl gap-5 p-4 sm:p-6">
      <Header title={`Administration${profile?.full_name ? `, ${profile.full_name.split(' ')[0]}` : ''}`} lead="Who is on the platform, what is waiting for a decision, and recent activity. Figures are live counts, not estimates." actions={<><Link to="/app/admin/control" className="btn-primary">Control centre</Link><Link to="/app/manage" className="btn-ghost">Manage</Link><Link to="/app/accounts" className="btn-ghost">Account creator</Link><Link to="/app/admin/audit" className="btn-ghost">Audit log</Link><Link to="/app/vault" className="btn-ghost">Vault</Link></>} />
      {d.error && <Banner kind="error">{d.error}</Banner>}
      {x && waiting > 0 && <Banner kind="info">{waiting} item{waiting === 1 ? '' : 's'} waiting for a decision (below).</Banner>}
      <section aria-labelledby="ppl"><h2 id="ppl" className="mb-2 font-display text-lg font-semibold">People</h2>
        {d.loading ? <Skeleton className="h-24" /> : <Grid><Tile label="All accounts" value={x!.total} to="/app/admin/users" /><Tile label="Students" value={x!.students} /><Tile label="Mentors" value={x!.mentors} /><Tile label="Volunteers" value={x!.volunteers} /><Tile label="Staff" value={x!.staff} /><Tile label="Suspended" value={x!.suspended} /></Grid>}
      </section>
      <section aria-labelledby="wait"><h2 id="wait" className="mb-2 font-display text-lg font-semibold">Waiting for a decision</h2>
        {d.loading ? <Skeleton className="h-24" /> : <Grid><Tile label="Mentor applications" value={x!.mentorApps} to="/app/manage?tab=mentorship" tone="attention" /><Tile label="Volunteer applications" value={x!.volApps} to="/app/manage?tab=volunteers" tone="attention" /><Tile label="Assistance applications" value={x!.dfap} to="/app/assistance/review" tone="attention" /><Tile label="Donations to verify" value={x!.donations} to="/app/manage?tab=donations" tone="attention" /><Tile label="Messages to the team" value={x!.contacts} to="/app/manage?tab=inbox" tone="attention" /><Tile label="Chat reports" value={x!.reports} to="/app/moderation" tone="attention" /><Tile label="University data reports" value={x!.uniReports} to="/app/manage?tab=universities" tone="attention" /></Grid>}
      </section>
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title={`New accounts, last ${DAYS} days`}>
          {d.loading ? <Skeleton className="h-28" /> : <>
            <div className="flex h-28 items-end gap-1" role="img" aria-label={`New accounts per day for ${DAYS} days: ${x!.series.map(([, n]) => n).join(', ')}`}>{x!.series.map(([k, n]) => <div key={k} title={`${k}: ${n}`} className="flex-1 rounded-t bg-[#649BE8]" style={{ height: `${Math.max(4, (n / max) * 100)}%` }} />)}</div>
            <p className="mt-2 text-xs text-[var(--muted)]">{x!.series.reduce((a, [, n]) => a + n, 0)} new in total.</p></>}
        </Panel>
        <Panel title="Recent administrator activity" to="/app/admin/audit" linkLabel="Open audit log">
          {d.loading ? <Skeleton className="h-28" /> : !x!.logs.length ? <Empty text="No administrator actions recorded yet." /> : <ul className="grid gap-1.5 text-sm">{x!.logs.map((l) => <li key={l.id} className="flex justify-between gap-3"><span>{l.action.replace(/_/g, ' ')}</span><span className="text-[var(--muted)]">{fmt(l.created_at)}</span></li>)}</ul>}
        </Panel>
      </div>
    </div>
  );
}
