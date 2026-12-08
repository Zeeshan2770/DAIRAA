import { useState } from 'react';
import { Rich } from '@/ui/RichText';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';
import { fmtDate, unwrap, useAsync } from '@/lib/hooks';
import { Banner, Button, EmptyState, GlassCard, SelectField, Skeleton, TextField } from '@/ui/primitives';
import { Inbox } from 'lucide-react';

type Prog = { id: string; name: string; category: string | null; objectives: string | null; eligibility: string | null; application_deadline: string | null; starts_on: string | null; ends_on: string | null; max_participants: number | null; is_open_for_applications: boolean };
type Ap = { id: string; programme_id: string; user_id: string; motivation: string; status: string; created_at: string };

export default function ProgrammeApplicationsAdmin() {
  const { profile } = useAuth();
  const admin = profile?.role === 'admin';
  const [msg, setMsg] = useState<{ kind: 'error' | 'success'; text: string } | null>(null);
  const [sel, setSel] = useState('');
  const [ed, setEd] = useState<Partial<Prog>>({});
  const [note, setNote] = useState<Record<string, string>>({});
  const d = useAsync(async () => {
    const progs = unwrap(await supabase.from('programmes').select('id,name,category,objectives,eligibility,application_deadline,starts_on,ends_on,max_participants,is_open_for_applications').eq('is_active', true).order('name')) as unknown as Prog[];
    const apps = unwrap(await supabase.from('programme_applications').select('id,programme_id,user_id,motivation,status,created_at').order('created_at', { ascending: false }).limit(200)) as unknown as Ap[];
    const ids = [...new Set(apps.map((a) => a.user_id))];
    const names = ids.length ? unwrap(await supabase.from('profiles').select('id,full_name').in('id', ids)) as { id: string; full_name: string }[] : [];
    return { progs, apps, names: new Map(names.map((n) => [n.id, n.full_name])) };
  }, []);
  const run = async (p: PromiseLike<{ error: { message: string } | null }>, ok: string) => { const { error } = await p; setMsg(error ? { kind: 'error', text: error.message } : { kind: 'success', text: ok }); await d.reload(); return !error; };
  if (d.loading && !d.data) return <Skeleton className="h-40" />;
  const progs = d.data?.progs ?? [];
  const p = progs.find((x) => x.id === sel);
  const cur = { ...(p ?? {}), ...ed } as Prog;
  const apps = (d.data?.apps ?? []).filter((a) => !sel || a.programme_id === sel);
  const pname = (id: string) => progs.find((x) => x.id === id)?.name ?? 'Programme';
  const dec = (a: Ap, decision: string) => run(supabase.rpc('review_programme_application', { app: a.id, decision, note: note[a.id] || null }), `Application ${decision.replace('_', ' ')}.`);

  return (
    <div className="grid gap-4">
      {msg && <Banner kind={msg.kind}>{msg.text}</Banner>}{d.error && <Banner kind="error">{d.error}</Banner>}
      <SelectField label="Programme" className="max-w-sm" value={sel} onChange={(e) => { setSel(e.target.value); setEd({}); }} placeholder="All my programmes" options={progs.map((x) => ({ value: x.id, label: x.name }))} />
      {admin && p && <GlassCard strong className="p-5"><form className="grid gap-3 md:grid-cols-2" onSubmit={async (e) => { e.preventDefault(); if (await run(supabase.from('programmes').update({ category: cur.category || null, objectives: cur.objectives || null, eligibility: cur.eligibility || null, application_deadline: cur.application_deadline || null, starts_on: cur.starts_on || null, ends_on: cur.ends_on || null, max_participants: cur.max_participants || null, is_open_for_applications: cur.is_open_for_applications }).eq('id', p.id), 'Programme saved.')) setEd({}); }}>
        <h2 className="t-label text-[var(--muted)] md:col-span-2">Application settings: {p.name}</h2>
        <TextField label="Category" value={cur.category ?? ''} onChange={(e) => setEd({ ...ed, category: e.target.value })} /><TextField label="Maximum participants" type="number" min={1} value={cur.max_participants ?? ''} onChange={(e) => setEd({ ...ed, max_participants: e.target.value ? Number(e.target.value) : null })} />
        <TextField label="Objectives" className="md:col-span-2" value={cur.objectives ?? ''} onChange={(e) => setEd({ ...ed, objectives: e.target.value })} /><TextField label="Eligibility" className="md:col-span-2" value={cur.eligibility ?? ''} onChange={(e) => setEd({ ...ed, eligibility: e.target.value })} />
        <TextField label="Application deadline" type="datetime-local" value={cur.application_deadline ? cur.application_deadline.slice(0, 16) : ''} onChange={(e) => setEd({ ...ed, application_deadline: e.target.value ? new Date(e.target.value).toISOString() : null })} />
        <div className="grid grid-cols-2 gap-3"><TextField label="Starts" type="date" value={cur.starts_on ?? ''} onChange={(e) => setEd({ ...ed, starts_on: e.target.value || null })} /><TextField label="Ends" type="date" value={cur.ends_on ?? ''} onChange={(e) => setEd({ ...ed, ends_on: e.target.value || null })} /></div>
        <label className="flex items-center gap-2 text-sm md:col-span-2"><input type="checkbox" checked={cur.is_open_for_applications} onChange={(e) => setEd({ ...ed, is_open_for_applications: e.target.checked })} />Open for applications (visible to all signed-in users)</label>
        <div className="md:col-span-2"><Button>Save</Button></div></form></GlassCard>}
      <h2 className="t-label text-[var(--muted)] ">Applications</h2>
      {apps.length === 0 ? <EmptyState icon={<Inbox className="h-5 w-5" />} title="No applications" /> : apps.map((a) => (
        <GlassCard key={a.id} className="grid gap-2 p-5"><div className="flex flex-wrap justify-between gap-2"><div><h3 className="font-sans text-base font-semibold">{d.data!.names.get(a.user_id) ?? 'Applicant'}</h3><p className="text-xs text-[var(--muted)]">{pname(a.programme_id)} · {fmtDate(a.created_at)}</p></div><span className="rounded-full bg-gold/25 px-2.5 py-0.5 text-xs font-semibold">{a.status}</span></div>
          <Rich text={a.motivation} className="text-sm" />
          {(a.status === 'submitted' || a.status === 'under_review' || a.status === 'waitlisted') && <><TextField label="Message to applicant (optional)" value={note[a.id] ?? ''} onChange={(e) => setNote({ ...note, [a.id]: e.target.value })} />
            <div className="flex flex-wrap gap-2"><Button onClick={() => dec(a, 'accepted')}>Accept</Button><Button variant="ghost" onClick={() => dec(a, 'waitlisted')}>Waitlist</Button><Button variant="ghost" onClick={() => dec(a, 'under_review')}>Under review</Button><Button variant="ghost" onClick={() => dec(a, 'rejected')}>Reject</Button></div></>}</GlassCard>))}
    </div>);
}
