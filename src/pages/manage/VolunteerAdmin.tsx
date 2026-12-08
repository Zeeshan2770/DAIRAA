import { useState } from 'react';
import { Rich } from '@/ui/RichText';
import { Inbox } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';
import { fmtDate, unwrap, useAsync } from '@/lib/hooks';
import { Banner, Button, EmptyState, GlassCard, SelectField, Skeleton, TextField } from '@/ui/primitives';

type VA = { id: string; user_id: string; role_id: string | null; motivation: string; skills: string[]; availability: string | null; status: string; created_at: string };
type VR = { id: string; title: string; is_open: boolean };
type VC = { id: string; user_id: string; hours: number; note: string | null; confirmed_at: string | null };

export default function VolunteerAdmin() {
  const { profile } = useAuth();
  const [msg, setMsg] = useState<{ kind: 'error' | 'success'; text: string } | null>(null);
  const [role, setRole] = useState({ title: '', description: '' });
  const [task, setTask] = useState({ assignee: '', title: '', due: '' });
  const [note, setNote] = useState<Record<string, string>>({});
  const d = useAsync(async () => {
    const [a, r, c] = await Promise.all([supabase.from('volunteer_applications').select('*').order('created_at', { ascending: false }).limit(100), supabase.from('volunteer_roles').select('id,title,is_open').order('title'), supabase.from('volunteer_contributions').select('id,user_id,hours,note,confirmed_at').order('created_at', { ascending: false }).limit(100)]);
    const apps = unwrap(a) as unknown as VA[]; const contribs = unwrap(c) as unknown as VC[];
    const ids = [...new Set([...apps.map((x) => x.user_id), ...contribs.map((x) => x.user_id)])];
    const ps = ids.length ? unwrap(await supabase.from('profiles').select('id,full_name').in('id', ids)) as { id: string; full_name: string }[] : [];
    return { apps, roles: unwrap(r) as unknown as VR[], contribs, names: new Map(ps.map((p) => [p.id, p.full_name])) };
  }, []);
  const run = async (p: PromiseLike<{ error: { message: string } | null }>, ok: string) => { const { error } = await p; setMsg(error ? { kind: 'error', text: error.message } : { kind: 'success', text: ok }); await d.reload(); return !error; };
  if (d.loading && !d.data) return <Skeleton className="h-40" />;
  const nm = (id: string) => d.data?.names.get(id) ?? 'Volunteer';
  const approved = (d.data?.apps ?? []).filter((a) => a.status === 'accepted');
  const pending = (d.data?.contribs ?? []).filter((c) => !c.confirmed_at);
  return (
    <div className="grid gap-5">
      {msg && <Banner kind={msg.kind}>{msg.text}</Banner>}{d.error && <Banner kind="error">{d.error}</Banner>}
      <div className="grid gap-4 lg:grid-cols-2">
        <GlassCard strong className="p-5"><form className="grid gap-3" onSubmit={async (e) => { e.preventDefault(); if (await run(supabase.from('volunteer_roles').insert({ title: role.title.trim(), description: role.description.trim() || null, created_by: profile!.id }), 'Role created.')) setRole({ title: '', description: '' }); }}>
          <h2 className="t-label text-[var(--muted)] ">New volunteer role</h2><TextField label="Title" required minLength={3} value={role.title} onChange={(e) => setRole({ ...role, title: e.target.value })} /><TextField label="Description" value={role.description} onChange={(e) => setRole({ ...role, description: e.target.value })} /><Button>Create role</Button>
          <ul className="grid gap-1 text-sm">{(d.data?.roles ?? []).map((r) => <li key={r.id} className="flex items-center justify-between rounded-lg bg-black/[.03] px-3 py-2"><span>{r.title}{!r.is_open && ' (closed)'}</span><Button type="button" variant="ghost" onClick={() => run(supabase.from('volunteer_roles').update({ is_open: !r.is_open }).eq('id', r.id), 'Role updated.')}>{r.is_open ? 'Close' : 'Open'}</Button></li>)}</ul></form></GlassCard>
        <GlassCard strong className="p-5"><form className="grid gap-3" onSubmit={async (e) => { e.preventDefault(); if (await run(supabase.from('volunteer_tasks').insert({ assignee_id: task.assignee, title: task.title.trim(), due_date: task.due || null, created_by: profile!.id }), 'Task assigned.')) setTask({ assignee: '', title: '', due: '' }); }}>
          <h2 className="t-label text-[var(--muted)] ">Assign a task</h2>
          <SelectField label="Approved volunteer" required value={task.assignee} onChange={(e) => setTask({ ...task, assignee: e.target.value })} placeholder="Choose" options={approved.map((a) => ({ value: a.user_id, label: nm(a.user_id) }))} />
          <TextField label="Task" required minLength={3} value={task.title} onChange={(e) => setTask({ ...task, title: e.target.value })} /><TextField label="Due date (optional)" type="date" value={task.due} onChange={(e) => setTask({ ...task, due: e.target.value })} /><Button disabled={approved.length === 0}>Assign</Button>
          {approved.length === 0 && <p className="text-xs text-[var(--muted)]">Accept a volunteer application first.</p>}</form></GlassCard>
      </div>
      <section><h3 className="mb-2 font-sans text-sm font-semibold uppercase tracking-wide text-[var(--muted)]">Applications</h3>
        {(d.data?.apps ?? []).length === 0 ? <EmptyState icon={<Inbox className="h-5 w-5" />} title="No volunteer applications" /> : <div className="grid gap-3">{d.data!.apps.map((a) => (
          <GlassCard key={a.id} className="grid gap-2 p-5"><div className="flex flex-wrap justify-between gap-2"><div><h3 className="font-sans text-base font-semibold">{nm(a.user_id)}</h3><p className="text-xs text-[var(--muted)]">{fmtDate(a.created_at)}{a.availability ? ` · ${a.availability}` : ''}{a.skills.length ? ` · ${a.skills.join(', ')}` : ''}</p></div><span className="rounded-full bg-gold/25 px-2.5 py-0.5 text-xs font-semibold">{a.status.replace('_', ' ')}</span></div>
            <Rich text={a.motivation} className="text-sm" />
            {(a.status === 'submitted' || a.status === 'under_review' || a.status === 'waitlisted') && <><TextField label="Message to applicant (optional)" value={note[a.id] ?? ''} onChange={(e) => setNote({ ...note, [a.id]: e.target.value })} />
              <div className="flex flex-wrap gap-2"><Button onClick={() => run(supabase.rpc('review_volunteer_application', { app: a.id, decision: 'accepted', note: note[a.id] || null }), 'Volunteer accepted.')}>Accept</Button><Button variant="ghost" onClick={() => run(supabase.rpc('review_volunteer_application', { app: a.id, decision: 'waitlisted', note: note[a.id] || null }), 'Waitlisted.')}>Waitlist</Button><Button variant="ghost" onClick={() => run(supabase.rpc('review_volunteer_application', { app: a.id, decision: 'rejected', note: note[a.id] || null }), 'Rejected.')}>Reject</Button></div></>}</GlassCard>))}</div>}</section>
      <section><h3 className="mb-2 font-sans text-sm font-semibold uppercase tracking-wide text-[var(--muted)]">Hours waiting for confirmation</h3>
        {pending.length === 0 ? <p className="text-sm text-[var(--muted)]">Nothing to confirm.</p> : <div className="grid gap-2">{pending.map((c) => <div key={c.id} className="glass-solid flex flex-wrap items-center justify-between gap-2 rounded-xl px-4 py-3 text-sm"><span>{nm(c.user_id)} · {c.hours} h{c.note ? ` · ${c.note}` : ''}</span><Button variant="ghost" onClick={() => run(supabase.rpc('confirm_contribution', { c: c.id }), 'Hours confirmed.')}>Confirm</Button></div>)}</div>}</section>
    </div>);
}
