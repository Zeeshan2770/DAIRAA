import { Link } from 'react-router-dom';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';
import { unwrap, useAsync } from '@/lib/hooks';
import { Banner, Skeleton } from '@/ui/primitives';
import { Empty, Grid, Header, Panel, Tile, count, day } from '../kit';

type Task = { id: string; title: string; due_date: string | null; status: string };
type Role = { id: string; title: string };

export default function VolunteerDashboard() {
  const { profile } = useAuth(); const id = profile!.id;
  const d = useAsync(async () => {
    const [t, c, roles, app, open] = await Promise.all([
      supabase.from('volunteer_tasks').select('id,title,due_date,status').eq('assignee_id', id).neq('status', 'done').order('due_date', { nullsFirst: false }).limit(8),
      supabase.from('volunteer_contributions').select('hours,confirmed_at').eq('user_id', id),
      supabase.from('volunteer_roles').select('id,title').eq('is_open', true).order('title').limit(5),
      supabase.from('volunteer_applications').select('status').eq('user_id', id).order('created_at', { ascending: false }).limit(1),
      count('volunteer_tasks', (q) => q.eq('assignee_id', id).eq('status', 'done')),
    ]);
    const rows = (c.data ?? []) as { hours: number; confirmed_at: string | null }[];
    const sum = (r: typeof rows) => Math.round(r.reduce((a, b) => a + Number(b.hours), 0) * 10) / 10;
    return { tasks: unwrap(t) as Task[], confirmed: sum(rows.filter((r) => r.confirmed_at)), waiting: sum(rows.filter((r) => !r.confirmed_at)), roles: unwrap(roles) as Role[], app: (app.data?.[0]?.status as string | undefined) ?? null, done: open };
  }, [id]);
  const x = d.data; const today = new Date().toISOString().slice(0, 10);
  if (!x) return <div className="mx-auto max-w-5xl p-4 sm:p-6">{d.error ? <Banner kind="error">{d.error}</Banner> : <Skeleton className="h-64" />}</div>;
  return (
    <div className="mx-auto grid max-w-5xl gap-5 p-4 sm:p-6">
      <Header title={`Hello, ${profile?.full_name?.split(' ')[0] || 'volunteer'}`} lead="Your tasks, your hours, and where help is needed." actions={<Link to="/app/volunteering" className="btn-primary">Open volunteering</Link>} />
      {d.error && <Banner kind="error">{d.error}</Banner>}
      {x?.app && <Banner kind="info">Your latest volunteer application: <strong>{x.app.replace('_', ' ')}</strong>.</Banner>}
      {d.loading ? <Skeleton className="h-24" /> : <Grid cols={3}>
        <Tile label="Open tasks" value={x!.tasks.length} to="/app/volunteering" tone="attention" />
        <Tile label="Confirmed hours" value={x!.confirmed} hint={x!.waiting ? `${x!.waiting} h waiting for confirmation` : undefined} />
        <Tile label="Tasks completed" value={x!.done} />
      </Grid>}
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Your tasks" to="/app/volunteering">
          {d.loading ? <Skeleton className="h-20" /> : !x!.tasks.length ? <Empty text="Nothing assigned right now." /> : <ul className="grid gap-2">{x!.tasks.map((t) => <li key={t.id} className="flex items-start justify-between gap-3 text-sm"><span>{t.title}<br /><span className="text-xs text-[var(--muted)]">{t.status.replace('_', ' ')}</span></span>{t.due_date && <span className={t.due_date < today ? 'text-[#B3303A]' : 'text-[var(--muted)]'}>{t.due_date < today ? 'Overdue ' : 'Due '}{day(t.due_date)}</span>}</li>)}</ul>}
        </Panel>
        <Panel title="Where help is needed" to="/app/volunteering" linkLabel="See roles">
          {d.loading ? <Skeleton className="h-20" /> : !x!.roles.length ? <Empty text="No open roles at the moment." /> : <ul className="grid gap-2 text-sm">{x!.roles.map((r) => <li key={r.id}>{r.title}</li>)}</ul>}
        </Panel>
      </div>
    </div>
  );
}
