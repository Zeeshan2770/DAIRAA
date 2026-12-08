import { useState } from 'react';
import { Layers } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';
import { fmtDate, unwrap, useAsync } from '@/lib/hooks';
import { Banner, Button, EmptyState, GlassCard, Skeleton } from '@/ui/primitives';

type Prog = { id: string; name: string; description: string | null; category: string | null; objectives: string | null; eligibility: string | null; application_deadline: string | null; starts_on: string | null; ends_on: string | null; max_participants: number | null; is_open_for_applications: boolean };
type Appn = { id: string; programme_id: string; status: string; decision_note: string | null; created_at: string };

export default function Programmes() {
  const { profile } = useAuth();
  const [msg, setMsg] = useState<{ kind: 'error' | 'success'; text: string } | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const d = useAsync(async () => {
    const [p, a, m] = await Promise.all([
      supabase.from('programmes').select('id,name,description,category,objectives,eligibility,application_deadline,starts_on,ends_on,max_participants,is_open_for_applications').eq('is_active', true).order('name'),
      supabase.from('programme_applications').select('id,programme_id,status,decision_note,created_at').eq('user_id', profile!.id),
      supabase.from('programme_members').select('programme_id').eq('user_id', profile!.id)]);
    return { progs: unwrap(p) as unknown as Prog[], apps: unwrap(a) as unknown as Appn[], member: new Set((unwrap(m) as { programme_id: string }[]).map((x) => x.programme_id)) };
  }, [profile?.id]);

  async function run(id: string, p: PromiseLike<{ error: { message: string } | null }>, ok: string) {
    setBusy(id); const { error } = await p; setBusy(null);
    setMsg(error ? { kind: 'error', text: error.message } : { kind: 'success', text: ok }); if (!error) { setOpen(null); setText(''); } await d.reload();
  }
  const mine = (d.data?.progs ?? []).filter((p) => d.data!.member.has(p.id));
  const discover = (d.data?.progs ?? []).filter((p) => !d.data!.member.has(p.id) && p.is_open_for_applications);

  return (
    <div className="grid gap-5">
      <div><h1 className="text-3xl">Programmes</h1><p className="text-sm text-[var(--muted)]">Structured DAIRA programmes you belong to, and those open for applications.</p></div>
      {msg && <Banner kind={msg.kind}>{msg.text}</Banner>}
      {d.error && <Banner kind="error">{d.error}</Banner>}
      {d.loading && !d.data ? <Skeleton className="h-40" /> : <>
        {mine.length > 0 && <section aria-labelledby="mp"><h2 id="mp" className="mb-2 font-sans text-sm font-semibold uppercase tracking-wide text-[var(--muted)]">Your programmes</h2>
          <div className="grid gap-3 md:grid-cols-2">{mine.map((p) => <GlassCard key={p.id} className="p-5"><h3 className="font-sans text-lg font-semibold">{p.name}</h3>{p.description && <p className="mt-1 text-sm text-[var(--muted)]">{p.description}</p>}<p className="mt-2 text-xs font-semibold text-forest">You are a member</p></GlassCard>)}</div></section>}
        <section aria-labelledby="op"><h2 id="op" className="mb-2 font-sans text-sm font-semibold uppercase tracking-wide text-[var(--muted)]">Open for applications</h2>
          {discover.length === 0 ? <EmptyState icon={<Layers className="h-5 w-5" />} title="No programmes are open right now" body="When DAIRA opens applications for a programme, it will appear here." />
            : <div className="grid gap-3 md:grid-cols-2">{discover.map((p) => {
              const a = d.data!.apps.find((x) => x.programme_id === p.id);
              const closed = p.application_deadline && new Date(p.application_deadline) < new Date();
              const canApply = !closed && (!a || a.status === 'withdrawn' || a.status === 'rejected');
              return (
                <GlassCard key={p.id} className="grid content-start gap-2 p-5">
                  <h3 className="font-sans text-lg font-semibold">{p.name}</h3>
                  {p.category && <p className="text-xs font-semibold uppercase tracking-wide text-forest">{p.category}</p>}
                  {p.description && <p className="text-sm text-[var(--muted)]">{p.description}</p>}
                  {p.objectives && <p className="text-sm"><strong>Objectives:</strong> {p.objectives}</p>}
                  {p.eligibility && <p className="text-sm"><strong>Who can apply:</strong> {p.eligibility}</p>}
                  <p className="text-xs text-[var(--muted)]">{[p.application_deadline && `Apply by ${fmtDate(p.application_deadline)}`, p.starts_on && `Starts ${fmtDate(p.starts_on)}`, p.ends_on && `Ends ${fmtDate(p.ends_on)}`, p.max_participants && `${p.max_participants} places`].filter(Boolean).join(' · ')}</p>
                  {a && <p className="rounded-lg bg-gold/15 p-3 text-sm">Your application: <strong>{a.status}</strong>{a.decision_note && <> — {a.decision_note}</>}</p>}
                  {a && (a.status === 'submitted' || a.status === 'under_review' || a.status === 'waitlisted') && <div><Button variant="ghost" loading={busy === p.id} onClick={() => run(p.id, supabase.rpc('withdraw_programme_application', { app: a.id }), 'Application withdrawn.')}>Withdraw</Button></div>}
                  {closed && !a && <p className="text-sm font-medium">The deadline has passed.</p>}
                  {canApply && (open === p.id ? <div className="grid gap-2"><label htmlFor={`m-${p.id}`} className="text-sm font-medium">Why do you want to join? (at least 20 characters)</label><textarea id={`m-${p.id}`} className="field min-h-[90px]" maxLength={2000} value={text} onChange={(e) => setText(e.target.value)} />
                    <div className="flex gap-2"><Button variant="gold" loading={busy === p.id} disabled={text.trim().length < 20} onClick={() => run(p.id, supabase.rpc('apply_to_programme', { p: p.id, p_motivation: text.trim() }), 'Application sent.')}>Send application</Button><Button variant="ghost" onClick={() => setOpen(null)}>Cancel</Button></div></div>
                    : <div><Button variant="gold" onClick={() => { setOpen(p.id); setText(''); }}>Apply</Button></div>)}
                </GlassCard>); })}</div>}</section></>}
    </div>);
}
