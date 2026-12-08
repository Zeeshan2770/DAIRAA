import { confirmDialog } from '@/ui/enterprise';
import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { Download } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';
import { fmtDate, unwrap, useAsync } from '@/lib/hooks';
import { Banner, Button, EmptyState, GlassCard, SelectField, Skeleton, TextField, cx } from '@/ui/primitives';

type Msg = { kind: 'error' | 'success'; text: string } | null;
type A = { id: string; reference: string; applicant_id: string; status: string; kind: string; reviewer_id: string | null; submitted_at: string | null; plan_id: string; duration_id: string; data: Record<string, Record<string, unknown>>; decision: string | null; info_request: string | null; profiles: { full_name: string } | null };
type Crit = { key: string; name: string; weight: number; fraction: number | null; points: number; basis: string; computed: boolean };
type Asm = { total: number; band: string | null; score: { criteria: Crit[]; monthly_income: number; per_person_income: number; note: string; missing_sections: string[] }; override_score: number | null; override_note: string | null; recommended_level_id: string | null; recommended_by: string | null; recommendation_note: string | null };
type Level = { id: string; code: string; name: string; percent: number; max_months: number; is_enabled: boolean; description: string | null; eligibility_note: string | null };
type Pool = { id: string; name: string; source_kind: string; source_name: string | null; currency: string; total: number; remaining: number; spent: number; memberships: number; limit: number | null; is_active: boolean };
type Doc = { id: string; kind: string; file_name: string; file_path: string; status: string; reviewer_note: string | null };
type Appeal = { id: string; application_id: string; kind: string; reason: string; status: string; created_at: string };
type Staff = { user_id: string; staff_role: string };

const ST: Record<string, string> = { submitted: 'Submitted', initial_review: 'Initial review', info_required: 'Waiting for applicant', financial_assessment: 'Financial assessment', awaiting_approval: 'Awaiting decision', approved: 'Approved', partially_approved: 'Partly approved', rejected: 'Not approved', withdrawn: 'Withdrawn', expired: 'Expired', draft: 'Draft' };
const money = (n: number | string, c = 'PKR') => `${c} ${Number(n).toLocaleString(undefined, { maximumFractionDigits: 2 })}`;

export default function Review() {
  const { profile } = useAuth();
  const gate = useAsync(async () => {
    const [o, s] = await Promise.all([supabase.rpc('dfap_overview'), supabase.from('dfap_staff').select('staff_role').eq('user_id', profile!.id)]);
    if (o.error) return { ok: false as const };
    const role = (s.data as { staff_role: string }[] | null)?.[0]?.staff_role;
    return { ok: true as const, ov: o.data as unknown as { open: boolean; by_status: Record<string, number>; by_band: Record<string, number>; avg_days_to_decision: number | null; approval_rate_pct: number | null }, admin: profile?.role === 'admin' || role === 'administrator', superAdmin: profile?.role === 'admin' };
  }, [profile?.id]);
  const [tab, setTab] = useState('queue');
  if (gate.loading && !gate.data) return <Skeleton className="h-60" />;
  if (!gate.data?.ok) return <div className="grid gap-4"><h1 className="t-admin-title text-[var(--heading)]">Assistance review desk</h1><EmptyState icon={null} title="This area is for assistance reviewers." body="If you should have access, ask a DAIRA administrator to add you." action={<Link to="/app/assistance" className="btn-ghost">Back to my application</Link>} /></div>;
  const { ov, admin, superAdmin } = gate.data;
  const tabs = [['queue', 'Applications'], ...(admin ? [['appeals', 'Appeals'], ['funding', 'Funding']] : []), ...(superAdmin ? [['config', 'Configuration'], ['staff', 'Staff'], ['audit', 'Audit log']] : [])];
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div><h1 className="t-admin-title text-[var(--heading)]">Assistance review desk</h1><p className="text-sm text-[var(--muted)]">Applications are confidential. Scores are an aid to your judgment, not a decision.</p></div>
        <div className="glass-solid flex max-w-full overflow-x-auto rounded-xl p-1" role="tablist">{tabs.map(([k, l]) => <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className={cx('shrink-0 rounded-lg px-3 py-1.5 text-sm', tab === k ? 'bg-[var(--card)] font-semibold' : 'text-[var(--muted)]')}>{l}</button>)}</div>
      </div>
      {!ov.open && <Banner kind="info">No application period is open, so new applications are closed. {superAdmin ? 'Open one under Configuration.' : ''}</Banner>}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[['In review', (ov.by_status.submitted ?? 0) + (ov.by_status.initial_review ?? 0) + (ov.by_status.financial_assessment ?? 0)], ['Awaiting decision', ov.by_status.awaiting_approval ?? 0], ['Average days to decide', ov.avg_days_to_decision ?? '—'], ['Approval rate', ov.approval_rate_pct == null ? '—' : `${ov.approval_rate_pct}%`]].map(([l, v]) => <GlassCard key={String(l)} className="p-4"><p className="text-xs text-[var(--muted)]">{l}</p><p className="text-2xl font-semibold">{v}</p></GlassCard>)}
      </div>
      {tab === 'queue' && <Queue admin={admin} />}
      {tab === 'appeals' && admin && <Appeals />}
      {tab === 'funding' && admin && <Funding />}
      {tab === 'config' && superAdmin && <Config />}
      {tab === 'staff' && superAdmin && <StaffAdmin />}
      {tab === 'audit' && superAdmin && <Audit />}
    </div>
  );
}

function Queue({ admin }: { admin: boolean }) {
  const [filter, setFilter] = useState('open'); const [sel, setSel] = useState<string | null>(null);
  const q = useAsync(async () => unwrap(await supabase.from('dfap_applications').select('id,reference,applicant_id,status,kind,reviewer_id,submitted_at,plan_id,duration_id,data,decision,info_request,profiles!dfap_applications_applicant_id_fkey(full_name)').neq('status', 'draft').order('submitted_at', { ascending: true, nullsFirst: false })) as unknown as A[], []);
  const rows = (q.data ?? []).filter((a) => filter === 'all' ? true : filter === 'open' ? !['approved', 'partially_approved', 'rejected', 'withdrawn', 'expired'].includes(a.status) : ['approved', 'partially_approved', 'rejected'].includes(a.status));
  return (
    <div className="grid gap-4 lg:grid-cols-[360px_minmax(0,1fr)]">
      <GlassCard className="grid content-start gap-2 p-3">
        <SelectField label="Show" value={filter} onChange={(e) => setFilter(e.target.value)} options={[{ value: 'open', label: 'Open' }, { value: 'decided', label: 'Decided' }, { value: 'all', label: 'All' }]} />
        {q.error && <Banner kind="error">{q.error}</Banner>}
        {q.loading && !q.data ? <Skeleton className="h-16" /> : rows.length === 0 ? <p className="p-2 text-sm text-[var(--muted)]">Nothing here.</p> : rows.map((a) => (
          <button key={a.id} onClick={() => setSel(a.id)} className={cx('rounded-xl p-3 text-left text-sm', sel === a.id ? 'bg-[var(--card)]' : 'hover:bg-[var(--card)]')}>
            <span className="block font-medium">{a.reference}</span><span className="block text-[var(--muted)]">{a.profiles?.full_name ?? 'Applicant'} · {ST[a.status]}{a.reviewer_id ? '' : ' · unassigned'}</span>
          </button>))}
      </GlassCard>
      {sel ? <Detail key={sel} app={rows.find((r) => r.id === sel) ?? (q.data ?? []).find((r) => r.id === sel)!} admin={admin} onChanged={q.reload} /> : <GlassCard className="p-6 text-sm text-[var(--muted)]">Choose an application.</GlassCard>}
    </div>
  );
}

function Detail({ app, admin, onChanged }: { app: A; admin: boolean; onChanged: () => Promise<void> }) {
  const { profile } = useAuth();
  const [msg, setMsg] = useState<Msg>(null); const [busy, setBusy] = useState(false);
  const [note, setNote] = useState(''); const [info, setInfo] = useState(''); const [ovS, setOvS] = useState(''); const [ovN, setOvN] = useState('');
  const [lvl, setLvl] = useState(''); const [rn, setRn] = useState(''); const [outcome, setOutcome] = useState('approved'); const [pct, setPct] = useState(''); const [pool, setPool] = useState(''); const [sm, setSm] = useState(''); const [im, setIm] = useState(''); const [rv, setRv] = useState('');
  const asm = useAsync(async () => (unwrap(await supabase.from('dfap_assessments').select('total,band,score,override_score,override_note,recommended_level_id,recommended_by,recommendation_note').eq('application_id', app.id).maybeSingle()) as unknown as Asm | null), [app.id, app.status]);
  const docs = useAsync(async () => unwrap(await supabase.from('dfap_documents').select('id,kind,file_name,file_path,status,reviewer_note').eq('application_id', app.id)) as unknown as Doc[], [app.id]);
  const notes = useAsync(async () => unwrap(await supabase.from('dfap_notes').select('id,body,created_at').eq('application_id', app.id).order('created_at', { ascending: false })) as unknown as { id: string; body: string; created_at: string }[], [app.id]);
  const levels = useAsync(async () => unwrap(await supabase.from('dfap_levels').select('id,code,name,percent,max_months,is_enabled,description,eligibility_note').eq('is_enabled', true).order('sort_order')) as unknown as Level[], []);
  const pools = useAsync(async () => admin ? (unwrap(await supabase.rpc('dfap_funding_report')) as unknown as { pools: Pool[] }).pools.filter((p) => p.is_active) : [], [admin]);
  const staff = useAsync(async () => admin ? (unwrap(await supabase.from('dfap_staff').select('user_id,staff_role,profiles(full_name)')) as unknown as (Staff & { profiles: { full_name: string } | null })[]) : [], [admin]);

  const own = app.applicant_id === profile?.id;
  async function run(p: PromiseLike<{ error: { message: string } | null }>, ok: string) {
    setBusy(true); setMsg(null); const { error } = await p; setBusy(false);
    setMsg(error ? { kind: 'error', text: error.message } : { kind: 'success', text: ok }); await Promise.all([onChanged(), asm.reload(), docs.reload(), notes.reload()]);
  }
  async function open(path: string) {
    const { data, error } = await supabase.storage.from('dfap-documents').createSignedUrl(path, 120);
    if (error || !data) return setMsg({ kind: 'error', text: error?.message ?? 'Could not open the file.' });
    window.open(data.signedUrl, '_blank', 'noopener,noreferrer');
  }
  const a = asm.data; const d = app.data;
  return (
    <GlassCard strong className="grid content-start gap-4 p-5">
      <div className="flex flex-wrap items-start justify-between gap-2"><div><h2 className="t-card">{app.reference}</h2><p className="text-sm text-[var(--muted)]">{app.profiles?.full_name ?? 'Applicant'} · {ST[app.status]} · {app.kind.replace('_', ' ')}{app.submitted_at ? ` · submitted ${fmtDate(app.submitted_at)}` : ''}</p></div></div>
      {msg && <Banner kind={msg.kind}>{msg.text}</Banner>}
      {own && <Banner kind="info">This is your own application. You can follow it from My application, not manage it here.</Banner>}

      {a && (
        <section aria-label="Score">
          <h3 className="mb-1 text-sm font-semibold uppercase tracking-wide text-[var(--muted)]">Assessment aid</h3>
          <p className="text-2xl font-semibold">{a.total} / 100 <span className="text-base font-normal text-[var(--muted)]">{a.band}</span></p>
          {a.override_score != null && <p className="text-sm">Reviewer override: {a.override_score} — {a.override_note}</p>}
          <div className="mt-2 overflow-x-auto"><table className="t-table w-full text-left"><thead><tr className="text-[var(--muted)]"><th className="p-1.5">Criterion</th><th className="p-1.5">Weight</th><th className="p-1.5">Points</th><th className="p-1.5">Basis</th></tr></thead>
            <tbody>{a.score.criteria.map((c) => <tr key={c.key} className="border-t border-[var(--line,#ddd)]"><td className="p-1.5">{c.name}</td><td className="p-1.5">{c.weight}</td><td className="p-1.5">{c.computed ? c.points : 'n/a'}</td><td className="p-1.5 text-[var(--muted)]">{c.basis}</td></tr>)}</tbody></table></div>
          <p className="mt-1 text-xs text-[var(--muted)]">{a.score.note} Reference values are placeholders until the team reviews them under Configuration. Missing data scores as “n/a” and is never treated as a reason to refuse.</p>
        </section>)}

      <section aria-label="Application answers">
        <h3 className="mb-1 text-sm font-semibold uppercase tracking-wide text-[var(--muted)]">Answers</h3>
        <dl className="grid gap-x-4 gap-y-1 text-sm sm:grid-cols-2">
          {(['household', 'income', 'expenses', 'education', 'assets', 'circumstances', 'existing_aid'] as const).map((k) => d[k] ? <div key={k} className="sm:col-span-2"><dt className="font-medium capitalize">{k.replace('_', ' ')}</dt><dd className="break-words text-[var(--muted)]">{summarize(d[k])}</dd></div> : null)}
        </dl>
      </section>

      <section aria-label="Documents">
        <h3 className="mb-1 text-sm font-semibold uppercase tracking-wide text-[var(--muted)]">Documents</h3>
        {(docs.data ?? []).length === 0 ? <p className="text-sm text-[var(--muted)]">None attached. That does not count against the applicant.</p> : (
          <ul className="grid gap-2 text-sm">{docs.data!.map((x) => (
            <li key={x.id} className="flex flex-wrap items-center gap-2"><span className="break-words">{x.file_name} · {x.kind.replace('_', ' ')} · <b>{x.status}</b></span>
              <Button variant="ghost" onClick={() => open(x.file_path)} aria-label={`Open ${x.file_name}`}><Download className="h-4 w-4" aria-hidden /></Button>
              {!own && ['verified', 'unclear', 'rejected'].map((s) => <Button key={s} variant="ghost" disabled={busy || x.status === s} onClick={() => run(supabase.rpc('verify_dfap_document', { doc: x.id, p_status: s, p_note: null }), `Marked ${s}.`)}>{s}</Button>)}</li>))}</ul>)}
      </section>

      {!own && !['approved', 'partially_approved', 'rejected', 'withdrawn', 'expired'].includes(app.status) && (
        <section className="grid gap-3" aria-label="Workflow">
          <h3 className="text-sm font-semibold uppercase tracking-wide text-[var(--muted)]">Workflow</h3>
          {admin && <div className="grid items-end gap-2 sm:grid-cols-[1fr_auto]"><SelectField label="Assign to reviewer" value={rv} onChange={(e) => setRv(e.target.value)} placeholder="Choose…" options={(staff.data ?? []).filter((s) => s.user_id !== app.applicant_id).map((s) => ({ value: s.user_id, label: `${s.profiles?.full_name ?? s.user_id.slice(0, 8)} (${s.staff_role})` }))} /><Button disabled={!rv} loading={busy} onClick={() => run(supabase.rpc('assign_dfap_application', { a: app.id, rv }), 'Assigned.')}>Assign</Button></div>}
          <div className="flex flex-wrap gap-2">
            {app.status === 'submitted' && <Button variant="ghost" onClick={() => run(supabase.rpc('advance_dfap', { a: app.id, p_to: 'initial_review' }), 'Moved to initial review.')}>Start initial review</Button>}
            {app.status === 'initial_review' && <Button variant="ghost" onClick={() => run(supabase.rpc('advance_dfap', { a: app.id, p_to: 'financial_assessment' }), 'Moved to financial assessment.')}>Move to financial assessment</Button>}
          </div>
          <form className="grid gap-2" onSubmit={(e: FormEvent) => { e.preventDefault(); void run(supabase.rpc('request_dfap_info', { a: app.id, p_message: info }), 'Request sent to the applicant.').then(() => setInfo('')); }}>
            <label htmlFor="info" className="text-sm font-medium">Ask the applicant for something (they see this)</label><textarea id="info" className="field min-h-16" value={info} onChange={(e) => setInfo(e.target.value)} /><div><Button type="submit" variant="ghost" loading={busy}>Request information</Button></div>
          </form>
          <form className="grid gap-2" onSubmit={(e: FormEvent) => { e.preventDefault(); void run(supabase.rpc('add_dfap_note', { a: app.id, p_body: note }), 'Note saved.').then(() => setNote('')); }}>
            <label htmlFor="note" className="text-sm font-medium">Private note (staff only)</label><textarea id="note" className="field min-h-16" value={note} onChange={(e) => setNote(e.target.value)} /><div><Button type="submit" variant="ghost" loading={busy}>Save note</Button></div>
          </form>
          {app.status === 'financial_assessment' && (
            <div className="grid gap-3 rounded-xl border border-[var(--line,#ddd)] p-3">
              <p className="text-sm font-medium">Override the score (optional, logged)</p>
              <div className="grid gap-2 sm:grid-cols-[120px_1fr_auto] sm:items-end"><TextField label="Score" type="number" min={0} max={100} value={ovS} onChange={(e) => setOvS(e.target.value)} /><TextField label="Reason" value={ovN} onChange={(e) => setOvN(e.target.value)} /><Button variant="ghost" loading={busy} onClick={() => run(supabase.rpc('override_dfap_score', { a: app.id, p_score: Number(ovS), p_note: ovN }), 'Override recorded.')}>Record</Button></div>
              <p className="text-sm font-medium">Recommendation</p>
              <SelectField label="Level" value={lvl} onChange={(e) => setLvl(e.target.value)} placeholder="No assistance" options={(levels.data ?? []).map((l) => ({ value: l.id, label: l.name }))} />
              <TextField label="Reasons (internal)" value={rn} onChange={(e) => setRn(e.target.value)} />
              <div><Button loading={busy} onClick={() => run(supabase.rpc('recommend_dfap', { a: app.id, p_level: lvl || null, p_note: rn }), 'Recommendation sent for approval.')}>Send for approval</Button></div>
            </div>)}
        </section>)}

      {!own && admin && app.status === 'awaiting_approval' && (
        <section className="grid gap-3 rounded-xl border border-[var(--line,#ddd)] p-3" aria-label="Decision">
          <h3 className="text-sm font-semibold uppercase tracking-wide text-[var(--muted)]">Decision</h3>
          <p className="text-sm">Recommendation: {a?.recommended_level_id ? levels.data?.find((l) => l.id === a.recommended_level_id)?.name ?? 'selected level' : 'no assistance'} — {a?.recommendation_note}</p>
          {a?.recommended_by === profile?.id && <Banner kind="info">You made the recommendation, so another administrator must approve it.</Banner>}
          <SelectField label="Outcome" value={outcome} onChange={(e) => setOutcome(e.target.value)} options={[{ value: 'approved', label: 'Approve' }, { value: 'partially_approved', label: 'Approve a smaller amount' }, { value: 'rejected', label: 'Decline' }]} />
          {outcome !== 'rejected' && <>
            <SelectField label="Level" value={lvl} onChange={(e) => setLvl(e.target.value)} placeholder="Choose…" options={(levels.data ?? []).map((l) => ({ value: l.id, label: `${l.name} (up to ${l.max_months} months)` }))} />
            {outcome === 'partially_approved' && <TextField label="Percent to give" type="number" min={1} max={99} value={pct} onChange={(e) => setPct(e.target.value)} />}
            <SelectField label="Funding pool (required for 100%)" value={pool} onChange={(e) => setPool(e.target.value)} placeholder="None" options={(pools.data ?? []).map((p) => ({ value: p.id, label: `${p.name} — ${money(p.remaining, p.currency)} left` }))} />
          </>}
          <div><label htmlFor="sm" className="mb-1.5 block text-sm font-medium">Message to the applicant (plain, kind, specific)</label><textarea id="sm" className="field min-h-16" value={sm} onChange={(e) => setSm(e.target.value)} /></div>
          <TextField label="Internal reasons (staff only, required)" value={im} onChange={(e) => setIm(e.target.value)} />
          <div><Button variant="gold" loading={busy} onClick={async () => { if (await confirmDialog('Record this decision? It cannot be edited afterwards (only appealed).')) void run(supabase.rpc('decide_dfap', { a: app.id, outcome, p_level: lvl || null, p_pct: pct ? Number(pct) : null, p_pool: pool || null, p_student: sm || null, p_internal: im }), 'Decision recorded.'); }}>Record decision</Button></div>
        </section>)}

      <section aria-label="Notes"><h3 className="mb-1 text-sm font-semibold uppercase tracking-wide text-[var(--muted)]">Notes</h3>
        <ul className="grid gap-1 text-sm">{(notes.data ?? []).map((n) => <li key={n.id}><span className="text-[var(--muted)]">{fmtDate(n.created_at)}</span> — {n.body}</li>)}</ul></section>
    </GlassCard>
  );
}

function summarize(v: unknown): string {
  if (v == null) return '';
  if (Array.isArray(v)) return v.map(summarize).join('; ');
  if (typeof v === 'object') return Object.entries(v as Record<string, unknown>).filter(([, x]) => x !== '' && x != null).map(([k, x]) => `${k.replace('_', ' ')}: ${summarize(x)}`).join(', ');
  return String(v);
}

function Appeals() {
  const [msg, setMsg] = useState<Msg>(null);
  const [form, setForm] = useState<Record<string, { outcome: string; internal: string; student: string; level: string; pct: string; pool: string }>>({});
  const ap = useAsync(async () => unwrap(await supabase.from('dfap_appeals').select('id,application_id,kind,reason,status,created_at,dfap_applications(reference)').order('created_at', { ascending: false })) as unknown as (Appeal & { dfap_applications: { reference: string } | null })[], []);
  const levels = useAsync(async () => unwrap(await supabase.from('dfap_levels').select('id,name,percent').eq('is_enabled', true).order('sort_order')) as unknown as { id: string; name: string; percent: number }[], []);
  const pools = useAsync(async () => (unwrap(await supabase.rpc('dfap_funding_report')) as unknown as { pools: Pool[] }).pools.filter((p) => p.is_active), []);
  const g = (id: string) => form[id] ?? { outcome: 'dismissed', internal: '', student: '', level: '', pct: '', pool: '' };
  const s = (id: string, k: string, v: string) => setForm({ ...form, [id]: { ...g(id), [k]: v } });
  async function resolve(id: string) {
    const f = g(id);
    const { error } = await supabase.rpc('resolve_dfap_appeal', { ap: id, outcome: f.outcome, p_level: f.level || null, p_pct: f.pct ? Number(f.pct) : null, p_pool: f.pool || null, p_student: f.student || null, p_internal: f.internal });
    setMsg(error ? { kind: 'error', text: error.message } : { kind: 'success', text: 'Appeal decided.' }); await ap.reload();
  }
  return (
    <div className="grid gap-3">
      {msg && <Banner kind={msg.kind}>{msg.text}</Banner>}
      <p className="text-sm text-[var(--muted)]">An appeal must be decided by someone other than the original decision-maker; the system enforces this.</p>
      {(ap.data ?? []).length === 0 ? <GlassCard className="p-5 text-sm text-[var(--muted)]">No appeals.</GlassCard> : ap.data!.map((a) => (
        <GlassCard key={a.id} className="grid gap-2 p-4">
          <p className="font-medium">{a.dfap_applications?.reference} · {a.kind} · {a.status.replace('_', ' ')}</p><p className="text-sm">{a.reason}</p>
          {a.status === 'open' && (
            <div className="grid gap-2">
              <SelectField label="Outcome" value={g(a.id).outcome} onChange={(e) => s(a.id, 'outcome', e.target.value)} options={[{ value: 'dismissed', label: 'Dismiss (decision stands)' }, { value: 'upheld', label: 'Uphold (approve at the level)' }, { value: 'partly_upheld', label: 'Partly uphold (smaller amount)' }]} />
              {g(a.id).outcome !== 'dismissed' && <>
                <SelectField label="Level" value={g(a.id).level} onChange={(e) => s(a.id, 'level', e.target.value)} placeholder="Choose…" options={(levels.data ?? []).map((l) => ({ value: l.id, label: l.name }))} />
                {g(a.id).outcome === 'partly_upheld' && <TextField label="Percent to give" type="number" value={g(a.id).pct} onChange={(e) => s(a.id, 'pct', e.target.value)} />}
                <SelectField label="Funding pool (required for 100%)" value={g(a.id).pool} onChange={(e) => s(a.id, 'pool', e.target.value)} placeholder="None" options={(pools.data ?? []).map((p) => ({ value: p.id, label: p.name }))} /></>}
              <TextField label="Message to the applicant" value={g(a.id).student} onChange={(e) => s(a.id, 'student', e.target.value)} />
              <TextField label="Internal reasons (required)" value={g(a.id).internal} onChange={(e) => s(a.id, 'internal', e.target.value)} />
              <div><Button onClick={() => resolve(a.id)}>Record outcome</Button></div>
            </div>)}
        </GlassCard>))}
    </div>
  );
}

function Funding() {
  const [msg, setMsg] = useState<Msg>(null); const [n, setN] = useState({ name: '', kind: 'internal', source: '', total: '', max: '' });
  const r = useAsync(async () => unwrap(await supabase.rpc('dfap_funding_report')) as unknown as { pools: Pool[]; total_expenditure: number; nominal_discount_value: number; unfunded_discount_value: number }, []);
  async function add(e: FormEvent) {
    e.preventDefault();
    const { error } = await supabase.from('dfap_pools').insert({ name: n.name, source_kind: n.kind, source_name: n.source || null, total_amount: Number(n.total), max_memberships: n.max ? Number(n.max) : null });
    setMsg(error ? { kind: 'error', text: error.message } : { kind: 'success', text: 'Pool added.' }); if (!error) { setN({ name: '', kind: 'internal', source: '', total: '', max: '' }); await r.reload(); }
  }
  return (
    <div className="grid gap-4">
      {msg && <Banner kind={msg.kind}>{msg.text}</Banner>}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {[['Charged to pools', r.data?.total_expenditure], ['Nominal value of all discounts', r.data?.nominal_discount_value], ['Discounts not charged to a pool', r.data?.unfunded_discount_value]].map(([l, v]) => <GlassCard key={String(l)} className="p-4"><p className="text-xs text-[var(--muted)]">{l}</p><p className="text-xl font-semibold">{money(Number(v ?? 0))}</p></GlassCard>)}
      </div>
      <p className="text-xs text-[var(--muted)]">Only the amount charged to a pool is real expenditure. The nominal value is what the discounts are worth at list price.</p>
      <GlassCard className="overflow-x-auto p-3"><table className="t-table w-full text-left"><thead><tr className="text-[var(--muted)]"><th className="p-2">Pool</th><th className="p-2">Source</th><th className="p-2">Total</th><th className="p-2">Spent</th><th className="p-2">Remaining</th><th className="p-2">Memberships</th></tr></thead>
        <tbody>{(r.data?.pools ?? []).map((p) => <tr key={p.id} className="border-t border-[var(--line,#ddd)]"><td className="p-2">{p.name}{p.is_active ? '' : ' (inactive)'}</td><td className="p-2">{p.source_kind}{p.source_name ? ` · ${p.source_name}` : ''}</td><td className="p-2">{money(p.total, p.currency)}</td><td className="p-2">{money(p.spent, p.currency)}</td><td className="p-2">{money(p.remaining, p.currency)}</td><td className="p-2">{p.memberships}{p.limit ? ` / ${p.limit}` : ''}</td></tr>)}</tbody></table>
        {(r.data?.pools ?? []).length === 0 && <p className="p-3 text-sm text-[var(--muted)]">No funding pools yet. Add one to be able to approve sponsored (100%) memberships.</p>}</GlassCard>
      <GlassCard className="p-4"><form onSubmit={add} className="grid gap-3 sm:grid-cols-2"><h2 className="font-sans text-sm font-semibold uppercase tracking-wide text-[var(--muted)] sm:col-span-2">Add a funding pool</h2>
        <TextField label="Name" value={n.name} onChange={(e) => setN({ ...n, name: e.target.value })} />
        <SelectField label="Source" value={n.kind} onChange={(e) => setN({ ...n, kind: e.target.value })} options={['internal', 'donor', 'alumni', 'organisation'].map((x) => ({ value: x, label: x }))} />
        <TextField label="Donor or organisation name (optional)" value={n.source} onChange={(e) => setN({ ...n, source: e.target.value })} />
        <TextField label="Total amount (PKR)" type="number" min={0} value={n.total} onChange={(e) => setN({ ...n, total: e.target.value })} />
        <TextField label="Membership limit (optional)" type="number" min={1} value={n.max} onChange={(e) => setN({ ...n, max: e.target.value })} />
        <div className="sm:col-span-2"><Button type="submit">Add pool</Button></div></form></GlassCard>
    </div>
  );
}

function Config() {
  const [msg, setMsg] = useState<Msg>(null);
  const lv = useAsync(async () => unwrap(await supabase.from('dfap_levels').select('*').order('sort_order')) as unknown as Level[], []);
  const pe = useAsync(async () => unwrap(await supabase.from('dfap_periods').select('*').order('opens_on', { ascending: false })) as unknown as { id: string; name: string; opens_on: string; closes_on: string | null; is_enabled: boolean }[], []);
  const cr = useAsync(async () => unwrap(await supabase.from('dfap_criteria').select('*').order('sort_order')) as unknown as { id: string; key: string; name: string; weight: number; is_enabled: boolean; params: Record<string, unknown> }[], []);
  const bd = useAsync(async () => unwrap(await supabase.from('dfap_bands').select('*').order('min_score', { ascending: false })) as unknown as { id: string; min_score: number; label: string }[], []);
  const st = useAsync(async () => unwrap(await supabase.from('dfap_settings').select('*').single()) as unknown as { declaration_text: string; privacy_text: string; appeal_window_days: number; info_request_days: number; draft_expiry_days: number; renewal_window_days: number }, []);
  const [np, setNp] = useState({ name: '', opens: '', closes: '' });
  async function upd(table: string, id: string, patch: Record<string, unknown>, after: () => Promise<void>) {
    const { error } = await supabase.from(table).update(patch).eq('id', id); setMsg(error ? { kind: 'error', text: error.message } : { kind: 'success', text: 'Saved.' }); await after();
  }
  const total = (cr.data ?? []).filter((c) => c.is_enabled).reduce((a, c) => a + c.weight, 0);
  return (
    <div className="grid gap-5">
      {msg && <Banner kind={msg.kind}>{msg.text}</Banner>}
      <GlassCard className="grid gap-3 p-5"><h2 className="t-card">Application periods</h2><p className="text-sm text-[var(--muted)]">The program stays closed until a period is open. Nothing is open by default.</p>
        {(pe.data ?? []).map((p) => <div key={p.id} className="flex flex-wrap items-center justify-between gap-2 text-sm"><span>{p.name} · {p.opens_on} → {p.closes_on ?? 'no end date'}</span><Button variant="ghost" onClick={() => upd('dfap_periods', p.id, { is_enabled: !p.is_enabled }, pe.reload)}>{p.is_enabled ? 'Disable' : 'Enable'}</Button></div>)}
        <form className="grid gap-2 sm:grid-cols-4 sm:items-end" onSubmit={async (e) => { e.preventDefault(); const { error } = await supabase.from('dfap_periods').insert({ name: np.name, opens_on: np.opens, closes_on: np.closes || null }); setMsg(error ? { kind: 'error', text: error.message } : { kind: 'success', text: 'Period added.' }); await pe.reload(); }}>
          <TextField label="Name" value={np.name} onChange={(e) => setNp({ ...np, name: e.target.value })} /><TextField label="Opens" type="date" value={np.opens} onChange={(e) => setNp({ ...np, opens: e.target.value })} /><TextField label="Closes (optional)" type="date" value={np.closes} onChange={(e) => setNp({ ...np, closes: e.target.value })} /><Button type="submit">Add period</Button></form></GlassCard>
      <GlassCard className="grid gap-3 p-5"><h2 className="t-card">Assistance levels</h2>
        {(lv.data ?? []).map((l) => <div key={l.id} className="grid items-end gap-2 sm:grid-cols-[1fr_110px_150px_auto]"><span className="text-sm font-medium">{l.name} ({l.percent}%)</span>
          <TextField label="Max months" type="number" min={1} defaultValue={l.max_months} onBlur={(e) => Number(e.target.value) !== l.max_months && upd('dfap_levels', l.id, { max_months: Number(e.target.value) }, lv.reload)} />
          <span className="text-sm text-[var(--muted)]">{l.is_enabled ? 'Enabled' : 'Disabled'}</span><Button variant="ghost" onClick={() => upd('dfap_levels', l.id, { is_enabled: !l.is_enabled }, lv.reload)}>{l.is_enabled ? 'Disable' : 'Enable'}</Button></div>)}</GlassCard>
      <GlassCard className="grid gap-3 p-5"><h2 className="t-card">Scoring criteria</h2>
        <Banner kind={total === 100 ? 'success' : 'info'}>Enabled weights total {total}. {total === 100 ? '' : 'The score is normalised to 100 either way. '}Reference amounts below are launch placeholders. Review them with your team before opening applications.</Banner>
        {(cr.data ?? []).map((c) => <div key={c.id} className="grid items-end gap-2 sm:grid-cols-[1fr_100px_auto]"><div><p className="text-sm font-medium">{c.name}</p><p className="text-xs text-[var(--muted)]">{Object.entries(c.params).map(([k, v]) => `${k}: ${v}`).join(' · ') || 'no reference value'}</p></div>
          <TextField label="Weight" type="number" min={0} max={100} defaultValue={c.weight} onBlur={(e) => Number(e.target.value) !== c.weight && upd('dfap_criteria', c.id, { weight: Number(e.target.value) }, cr.reload)} />
          <Button variant="ghost" onClick={() => upd('dfap_criteria', c.id, { is_enabled: !c.is_enabled }, cr.reload)}>{c.is_enabled ? 'Disable' : 'Enable'}</Button></div>)}
        <h3 className="mt-2 text-sm font-semibold uppercase tracking-wide text-[var(--muted)]">Score bands</h3>
        {(bd.data ?? []).map((b) => <p key={b.id} className="text-sm">From {b.min_score}: {b.label}</p>)}</GlassCard>
      {st.data && <GlassCard className="grid gap-3 p-5"><h2 className="t-card">Settings and wording</h2>
        <div className="grid gap-2 sm:grid-cols-4">{(['appeal_window_days', 'info_request_days', 'draft_expiry_days', 'renewal_window_days'] as const).map((k) => <TextField key={k} label={k.replace(/_/g, ' ')} type="number" defaultValue={st.data![k]} onBlur={async (e) => { if (Number(e.target.value) === st.data![k]) return; const { error } = await supabase.from('dfap_settings').update({ [k]: Number(e.target.value) }).eq('id', true); setMsg(error ? { kind: 'error', text: error.message } : { kind: 'success', text: 'Saved.' }); await st.reload(); }} />)}</div>
        {(['declaration_text', 'privacy_text'] as const).map((k) => <div key={k}><label htmlFor={k} className="mb-1.5 block text-sm font-medium">{k === 'declaration_text' ? 'Declaration shown to applicants' : 'Privacy notice shown to applicants'}</label><textarea id={k} className="field min-h-24" defaultValue={st.data![k]} onBlur={async (e) => { if (e.target.value === st.data![k]) return; const { error } = await supabase.from('dfap_settings').update({ [k]: e.target.value }).eq('id', true); setMsg(error ? { kind: 'error', text: error.message } : { kind: 'success', text: 'Saved.' }); await st.reload(); }} /></div>)}</GlassCard>}
    </div>
  );
}

function StaffAdmin() {
  const [msg, setMsg] = useState<Msg>(null); const [email, setEmail] = useState(''); const [role, setRole] = useState('reviewer');
  const s = useAsync(async () => unwrap(await supabase.from('dfap_staff').select('user_id,staff_role,profiles(full_name)')) as unknown as (Staff & { profiles: { full_name: string } | null })[], []);
  async function add(e: FormEvent) {
    e.preventDefault();
    const found = unwrap(await supabase.rpc('find_user_by_email', { e: email })) as { id: string }[];
    if (!found.length) return setMsg({ kind: 'error', text: 'No account with that exact email address.' });
    const { error } = await supabase.rpc('set_dfap_staff', { u: found[0].id, r: role });
    setMsg(error ? { kind: 'error', text: error.message } : { kind: 'success', text: 'Saved.' }); if (!error) { setEmail(''); await s.reload(); }
  }
  async function remove(u: string) { const { error } = await supabase.rpc('set_dfap_staff', { u, r: null }); setMsg(error ? { kind: 'error', text: error.message } : { kind: 'success', text: 'Removed.' }); await s.reload(); }
  return (
    <div className="grid gap-4">
      {msg && <Banner kind={msg.kind}>{msg.text}</Banner>}
      <GlassCard className="grid gap-2 p-4"><p className="text-sm text-[var(--muted)]">Reviewers see only applications assigned to them. Administrators see all, assign, approve and manage funding. DAIRA super administrators have every right. Nobody can review or approve their own application.</p>
        {(s.data ?? []).map((x) => <div key={x.user_id} className="flex flex-wrap items-center justify-between gap-2 text-sm"><span>{x.profiles?.full_name ?? x.user_id.slice(0, 8)} · {x.staff_role}</span><Button variant="ghost" onClick={() => remove(x.user_id)}>Remove</Button></div>)}
        {(s.data ?? []).length === 0 && <p className="text-sm">No staff yet.</p>}</GlassCard>
      <GlassCard className="p-4"><form onSubmit={add} className="grid gap-3 sm:grid-cols-[1fr_180px_auto] sm:items-end"><TextField label="Account email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} /><SelectField label="Role" value={role} onChange={(e) => setRole(e.target.value)} options={[{ value: 'reviewer', label: 'Reviewer' }, { value: 'administrator', label: 'Administrator' }]} /><Button type="submit">Add</Button></form></GlassCard>
    </div>
  );
}

function Audit() {
  const a = useAsync(async () => unwrap(await supabase.from('dfap_audit').select('id,action,entity,entity_id,created_at').order('created_at', { ascending: false }).limit(100)) as unknown as { id: number; action: string; entity: string; entity_id: string | null; created_at: string }[], []);
  return <GlassCard className="overflow-x-auto p-3"><table className="t-table w-full text-left"><thead><tr className="text-[var(--muted)]"><th className="p-2">When</th><th className="p-2">Action</th><th className="p-2">What</th></tr></thead><tbody>{(a.data ?? []).map((r) => <tr key={r.id} className="border-t border-[var(--line,#ddd)]"><td className="p-2">{fmtDate(r.created_at)}</td><td className="p-2">{r.action}</td><td className="p-2 break-all">{r.entity} {r.entity_id?.slice(0, 8)}</td></tr>)}</tbody></table></GlassCard>;
}
