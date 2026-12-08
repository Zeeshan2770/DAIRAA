import { confirmDialog } from '@/ui/enterprise';
import { useState, type FormEvent } from 'react';
import { Target, Trash2 } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';
import { fmtDate, unwrap, useAsync } from '@/lib/hooks';
import { Banner, Button, EmptyState, GlassCard, SelectField, Skeleton, TextField } from '@/ui/primitives';

type Milestone = { title: string; done: boolean };
type Goal = { id: string; participant_id: string; title: string; description: string | null; target_date: string | null; status: string; milestones: Milestone[]; mentor_feedback: string | null };
const STATUS = [['not_started', 'Not started'], ['in_progress', 'In progress'], ['needs_attention', 'Needs attention'], ['completed', 'Completed']];

export default function Goals({ participants }: { participants: Record<string, string> }) {
  const { profile } = useAuth();
  const [f, setF] = useState({ title: '', description: '', target_date: '' });
  const [msg, setMsg] = useState<{ kind: 'error' | 'success'; text: string } | null>(null);
  const [fb, setFb] = useState<Record<string, string>>({});
  const [ms, setMs] = useState<Record<string, string>>({});
  const list = useAsync(async () => unwrap(await supabase.from('mentorship_goals').select('*').order('created_at', { ascending: false })) as unknown as Goal[], [profile?.id]);
  const mine = (list.data ?? []).filter((g) => g.participant_id === profile?.id);
  const others = (list.data ?? []).filter((g) => g.participant_id !== profile?.id);

  async function create(e: FormEvent) {
    e.preventDefault();
    const { error } = await supabase.from('mentorship_goals').insert({ participant_id: profile!.id, title: f.title.trim(), description: f.description.trim() || null, target_date: f.target_date || null });
    if (error) return setMsg({ kind: 'error', text: error.message });
    setF({ title: '', description: '', target_date: '' }); setMsg(null); await list.reload();
  }
  const patch = async (id: string, v: Record<string, unknown>) => { const { error } = await supabase.from('mentorship_goals').update(v).eq('id', id); if (error) setMsg({ kind: 'error', text: error.message }); await list.reload(); };

  return (
    <div className="grid gap-5 lg:grid-cols-[340px_1fr]">
      <GlassCard strong className="h-fit p-5"><form onSubmit={create} className="grid gap-3"><h2 className="font-sans text-sm font-semibold uppercase tracking-wide text-[var(--muted)]">New goal</h2>
        <TextField label="Goal" required minLength={3} maxLength={160} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} />
        <div><label htmlFor="gd" className="mb-1.5 block text-sm font-medium">Details (optional)</label><textarea id="gd" className="field min-h-[70px]" maxLength={1500} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></div>
        <TextField label="Target date (optional)" type="date" value={f.target_date} onChange={(e) => setF({ ...f, target_date: e.target.value })} />
        <Button>Add goal</Button></form></GlassCard>
      <div className="grid content-start gap-3">
        {msg && <Banner kind={msg.kind}>{msg.text}</Banner>}
        {list.error && <Banner kind="error">{list.error}</Banner>}
        {list.loading && !list.data ? <Skeleton className="h-32" /> : mine.length === 0 && others.length === 0 ? <EmptyState icon={<Target className="h-5 w-5" />} title="No goals yet" body="Write one goal you want to reach. Your mentors can read it and comment, and nobody else can." /> : null}
        {mine.map((g) => { const done = g.milestones.filter((m) => m.done).length; return (
          <GlassCard key={g.id} className="grid gap-2 p-5">
            <div className="flex items-start justify-between gap-2"><h2 className="font-sans text-lg font-semibold">{g.title}</h2><button aria-label={`Delete goal ${g.title}`} className="rounded-lg p-2 hover:bg-black/5" onClick={async () => { if (await confirmDialog('Delete this goal?')) void supabase.from('mentorship_goals').delete().eq('id', g.id).then(() => list.reload()); }}><Trash2 className="h-4 w-4" /></button></div>
            {g.description && <p className="text-sm text-[var(--muted)]">{g.description}</p>}
            <div className="flex flex-wrap items-end gap-3"><SelectField label="Status" className="w-44" value={g.status} onChange={(e) => patch(g.id, { status: e.target.value })} options={STATUS.map(([v, l]) => ({ value: v, label: l }))} />{g.target_date && <p className="pb-3 text-sm text-[var(--muted)]">Target {fmtDate(g.target_date)}</p>}</div>
            <div><p className="mb-1 text-xs font-semibold uppercase tracking-wide text-[var(--muted)]">Milestones {g.milestones.length > 0 && `(${done}/${g.milestones.length})`}</p>
              <ul className="grid gap-1">{g.milestones.map((m, i) => <li key={i}><label className="flex min-h-[36px] items-center gap-2 text-sm"><input type="checkbox" checked={m.done} onChange={() => patch(g.id, { milestones: g.milestones.map((x, j) => j === i ? { ...x, done: !x.done } : x) })} />{m.title}</label></li>)}</ul>
              <form className="mt-1 flex gap-2" onSubmit={(e) => { e.preventDefault(); const t = (ms[g.id] ?? '').trim(); if (t) { setMs({ ...ms, [g.id]: '' }); void patch(g.id, { milestones: [...g.milestones, { title: t, done: false }] }); } }}>
                <input aria-label="New milestone" className="field" placeholder="Add a milestone" maxLength={120} value={ms[g.id] ?? ''} onChange={(e) => setMs({ ...ms, [g.id]: e.target.value })} /><Button variant="ghost">Add</Button></form></div>
            {g.mentor_feedback && <p className="rounded-lg bg-gold/15 p-3 text-sm"><strong>Mentor feedback:</strong> {g.mentor_feedback}</p>}
          </GlassCard>); })}
        {others.length > 0 && <h2 className="mt-2 font-sans text-sm font-semibold uppercase tracking-wide text-[var(--muted)]">Goals of participants you mentor</h2>}
        {others.map((g) => (
          <GlassCard key={g.id} className="grid gap-2 p-5"><h3 className="font-sans text-lg font-semibold">{g.title} <span className="text-sm font-normal text-[var(--muted)]">· {participants[g.participant_id] ?? 'Participant'}</span></h3>
            {g.description && <p className="text-sm text-[var(--muted)]">{g.description}</p>}
            <p className="text-sm">Status: {STATUS.find(([v]) => v === g.status)?.[1]}{g.milestones.length > 0 && ` · ${g.milestones.filter((m) => m.done).length}/${g.milestones.length} milestones`}</p>
            <div><label htmlFor={`fb-${g.id}`} className="mb-1 block text-sm font-medium">Your feedback</label><textarea id={`fb-${g.id}`} className="field min-h-[70px]" maxLength={1500} defaultValue={g.mentor_feedback ?? ''} onChange={(e) => setFb({ ...fb, [g.id]: e.target.value })} /></div>
            <div><Button variant="ghost" disabled={!fb[g.id]?.trim()} onClick={async () => { const { error } = await supabase.rpc('give_goal_feedback', { g: g.id, feedback: fb[g.id] }); setMsg(error ? { kind: 'error', text: error.message } : { kind: 'success', text: 'Feedback sent.' }); await list.reload(); }}>Send feedback</Button></div>
          </GlassCard>))}
      </div>
    </div>
  );
}
