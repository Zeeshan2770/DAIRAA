import { confirmDialog } from '@/ui/enterprise';
import { useState, type FormEvent } from 'react';
import { HeartHandshake } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';
import { fmtDate, unwrap, useAsync } from '@/lib/hooks';
import { Banner, Button, EmptyState, GlassCard, SelectField, Skeleton, TextField } from '@/ui/primitives';

type Role = { id: string; title: string; description: string | null; skills: string[] };
type App = { id: string; role_id: string | null; status: string; decision_note: string | null; created_at: string };
type Task = { id: string; title: string; description: string | null; due_date: string | null; status: string };
type Contrib = { id: string; hours: number; note: string | null; confirmed_at: string | null; created_at: string };
type Msg = { kind: 'error' | 'success'; text: string } | null;

export default function Volunteering() {
  const { profile } = useAuth();
  const [msg, setMsg] = useState<Msg>(null);
  const [f, setF] = useState({ role: '', motivation: '', skills: '', availability: '' });
  const [h, setH] = useState({ task: '', hours: '1', note: '' });
  const d = useAsync(async () => {
    const [r, a, t, c] = await Promise.all([
      supabase.from('volunteer_roles').select('id,title,description,skills').eq('is_open', true).order('title'),
      supabase.from('volunteer_applications').select('id,role_id,status,decision_note,created_at').eq('user_id', profile!.id).order('created_at', { ascending: false }).limit(1),
      supabase.from('volunteer_tasks').select('id,title,description,due_date,status').eq('assignee_id', profile!.id).order('created_at', { ascending: false }),
      supabase.from('volunteer_contributions').select('id,hours,note,confirmed_at,created_at').eq('user_id', profile!.id).order('created_at', { ascending: false })]);
    return { roles: unwrap(r) as unknown as Role[], app: (unwrap(a) as unknown as App[])[0] ?? null, tasks: unwrap(t) as unknown as Task[], contribs: unwrap(c) as unknown as Contrib[] };
  }, [profile?.id]);

  const run = async (p: PromiseLike<{ error: { message: string } | null }>, ok: string) => { const { error } = await p; setMsg(error ? { kind: 'error', text: error.message } : { kind: 'success', text: ok }); await d.reload(); return !error; };
  const app = d.data?.app;
  const approved = app?.status === 'accepted';
  const openApp = app && ['submitted', 'under_review', 'accepted', 'waitlisted'].includes(app.status);
  const confirmed = (d.data?.contribs ?? []).filter((c) => c.confirmed_at).reduce((n, c) => n + Number(c.hours), 0);

  async function apply(e: FormEvent) {
    e.preventDefault();
    if (await run(supabase.rpc('apply_volunteer', { p_role: f.role || null, p_motivation: f.motivation.trim(), p_skills: f.skills.split(',').map((s) => s.trim()).filter(Boolean), p_availability: f.availability.trim() || null }), 'Application sent. A coordinator will review it.')) setF({ role: '', motivation: '', skills: '', availability: '' });
  }
  return (
    <div className="grid gap-5">
      <div><h1 className="text-3xl">Volunteering</h1><p className="max-w-xl text-sm text-[var(--muted)]">Give your time and skills to DAIRA. Hours are recorded by you and confirmed by a coordinator.</p></div>
      {msg && <Banner kind={msg.kind}>{msg.text}</Banner>}
      {d.error && <Banner kind="error">{d.error}</Banner>}
      {d.loading && !d.data ? <Skeleton className="h-48" /> : <>
        {app && <Banner kind={app.status === 'rejected' ? 'error' : 'info'}>Your volunteer application is <strong>{app.status.replace('_', ' ')}</strong>{app.decision_note && <> — {app.decision_note}</>}.</Banner>}
        {app && ['submitted', 'under_review', 'accepted'].includes(app.status) && <div><Button variant="ghost" onClick={async () => { if (await confirmDialog('Withdraw your volunteer application?')) void run(supabase.rpc('withdraw_volunteer_application'), 'Application withdrawn.'); }}>Withdraw application</Button></div>}
        {!openApp && <GlassCard strong className="p-6"><form onSubmit={apply} className="grid gap-4 md:grid-cols-2">
          <h2 className="font-sans text-lg font-semibold md:col-span-2">Apply to volunteer</h2>
          <SelectField label="Role you are interested in" className="md:col-span-2" value={f.role} onChange={(e) => setF({ ...f, role: e.target.value })} placeholder="Any role" options={(d.data?.roles ?? []).map((r) => ({ value: r.id, label: r.title }))} />
          <div className="md:col-span-2"><label htmlFor="vm" className="mb-1.5 block text-sm font-medium">Why do you want to volunteer? (at least 20 characters)</label><textarea id="vm" required minLength={20} maxLength={2000} className="field min-h-[100px]" value={f.motivation} onChange={(e) => setF({ ...f, motivation: e.target.value })} /></div>
          <TextField label="Skills (comma separated)" value={f.skills} onChange={(e) => setF({ ...f, skills: e.target.value })} /><TextField label="Availability" value={f.availability} onChange={(e) => setF({ ...f, availability: e.target.value })} placeholder="e.g. weekends, 3 hours a week" />
          <div className="md:col-span-2"><Button variant="gold">Send application</Button></div></form></GlassCard>}
        {(d.data?.roles.length ?? 0) > 0 && !openApp && <section><h2 className="mb-2 font-sans text-sm font-semibold uppercase tracking-wide text-[var(--muted)]">Open roles</h2><div className="grid gap-3 md:grid-cols-2">{d.data!.roles.map((r) => <GlassCard key={r.id} className="p-4"><h3 className="font-sans text-base font-semibold">{r.title}</h3>{r.description && <p className="text-sm text-[var(--muted)]">{r.description}</p>}{r.skills.length > 0 && <p className="mt-1 text-xs">Skills: {r.skills.join(', ')}</p>}</GlassCard>)}</div></section>}

        {approved && <>
          <section><h2 className="mb-2 font-sans text-sm font-semibold uppercase tracking-wide text-[var(--muted)]">Your tasks</h2>
            {d.data!.tasks.length === 0 ? <EmptyState icon={<HeartHandshake className="h-5 w-5" />} title="No tasks assigned yet" body="A coordinator will assign tasks to you." />
              : <div className="grid gap-2">{d.data!.tasks.map((t) => <GlassCard key={t.id} className="flex flex-wrap items-center justify-between gap-3 p-4"><div><p className="font-medium">{t.title}</p><p className="text-xs text-[var(--muted)]">{t.description}{t.due_date && ` · due ${fmtDate(t.due_date)}`}</p></div>
                <SelectField label="Status" className="w-40" value={t.status} onChange={(e) => run(supabase.rpc('update_my_task', { t: t.id, new_status: e.target.value }), 'Task updated.')} options={[{ value: 'todo', label: 'To do' }, { value: 'in_progress', label: 'In progress' }, { value: 'done', label: 'Done' }]} /></GlassCard>)}</div>}</section>
          <section className="grid gap-4 lg:grid-cols-[340px_1fr]"><GlassCard strong className="h-fit p-5"><form className="grid gap-3" onSubmit={async (e) => { e.preventDefault(); if (await run(supabase.rpc('log_contribution', { t: h.task || null, p_hours: Number(h.hours), p_note: h.note || null }), 'Hours logged. A coordinator will confirm them.')) setH({ task: '', hours: '1', note: '' }); }}>
            <h2 className="font-sans text-sm font-semibold uppercase tracking-wide text-[var(--muted)]">Log hours</h2>
            <SelectField label="Task (optional)" value={h.task} onChange={(e) => setH({ ...h, task: e.target.value })} placeholder="General" options={d.data!.tasks.map((t) => ({ value: t.id, label: t.title }))} />
            <TextField label="Hours" type="number" min={0.25} max={24} step={0.25} value={h.hours} onChange={(e) => setH({ ...h, hours: e.target.value })} /><TextField label="What did you do?" value={h.note} onChange={(e) => setH({ ...h, note: e.target.value })} /><Button>Log hours</Button></form></GlassCard>
            <div><p className="mb-2 text-sm"><strong>{confirmed}</strong> confirmed hours</p><div className="grid gap-2">{d.data!.contribs.map((c) => <div key={c.id} className="glass-solid flex justify-between rounded-xl px-4 py-3 text-sm"><span>{c.hours} h{c.note ? ` · ${c.note}` : ''}</span><span className={c.confirmed_at ? 'font-medium text-forest' : 'text-[var(--muted)]'}>{c.confirmed_at ? 'Confirmed' : 'Waiting for confirmation'}</span></div>)}</div></div></section></>}
      </>}
    </div>);
}
