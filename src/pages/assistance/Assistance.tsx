import { confirmDialog } from '@/ui/enterprise';
import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, FileUp, HandHeart, Plus, ShieldCheck, Trash2 } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';
import { fmtDate, unwrap, useAsync } from '@/lib/hooks';
import { Banner, Button, GlassCard, SelectField, Skeleton, TextField, cx } from '@/ui/primitives';

type Msg = { kind: 'error' | 'success'; text: string } | null;
type App = {
  id: string; reference: string; kind: string; status: string; step: number; submitted_at: string | null; info_request: string | null; plan: string; duration: string;
  decision: string | null; approved_percent: number | null; student_contribution: number | null; student_message: string | null; decided_at: string | null; stage: number;
  membership_active: boolean; grant: { percent: number; status: string; valid_until: string } | null; membership_expires: string | null;
  appeal_open: boolean; can_appeal: boolean; renewal_eligible: boolean;
};
type Row = { id: string; data: Record<string, Record<string, unknown>>; status: string; plan_id: string; duration_id: string };
type Doc = { id: string; kind: string; file_name: string; status: string; reviewer_note: string | null };
type Hist = { id: number; event: string; note: string | null; created_at: string };
type Opt = { duration_id: string; plan_id: string; label: string };

const STATUS: Record<string, string> = {
  draft: 'Draft', submitted: 'Submitted', initial_review: 'Initial review', info_required: 'More information needed', financial_assessment: 'Financial assessment', awaiting_approval: 'Awaiting decision',
  approved: 'Approved', partially_approved: 'Partly approved', rejected: 'Not approved', withdrawn: 'Withdrawn', expired: 'Expired' };
const STAGES = ['Draft', 'Submitted', 'Review', 'Assessment', 'Decision', 'Outcome'];
const EVENT: Record<string, string> = { created: 'Application started', submitted: 'You submitted your application', status: 'Status updated', assigned: 'Assigned to a reviewer', info_requested: 'We asked for more information', info_provided: 'You provided the information', decision: 'A decision was made', withdrawn: 'You withdrew the application', appeal_filed: 'You filed an appeal', reassessment_filed: 'You asked for a reassessment', appeal_upheld: 'Appeal upheld', appeal_partly_upheld: 'Appeal partly upheld', appeal_dismissed: 'Appeal reviewed', expired: 'Application expired' };
const STEPS = ['About you', 'Household', 'Income', 'Expenses', 'Education costs', 'Assets', 'Circumstances', 'Other assistance', 'Documents', 'Declaration'];
const FLAGS = ['Loss of income or job in the last year', 'Serious illness or disability in the household', 'Single-parent or orphaned household', 'Recent displacement or disaster', 'Responsibility for a sibling’s education', 'Other (explain below)'];
const DOCS = [['income_proof', 'Proof of income'], ['salary_slip', 'Salary slip'], ['pension', 'Pension record'], ['utility_bill', 'Utility bill'], ['fee_challan', 'Fee challan'], ['enrolment_proof', 'Enrolment proof'], ['land_record', 'Land record'], ['self_declaration', 'Self-declaration letter'], ['other', 'Other']];

const num = (v: unknown) => (v === '' || v == null ? '' : String(v));
const toNum = (v: unknown) => { const n = Number(v); return Number.isFinite(n) && n >= 0 ? n : 0; };

export default function Assistance() {
  const { profile } = useAuth();
  const [msg, setMsg] = useState<Msg>(null); const [busy, setBusy] = useState(false); const [open, setOpen] = useState<string | null>(null);
  const [opt, setOpt] = useState('');
  const d = useAsync(async () => {
    const [a, o, s, st] = await Promise.all([
      supabase.rpc('my_dfap'), supabase.rpc('dfap_open'),
      supabase.from('plan_durations').select('id,plan_id,label,plans!inner(name,is_free,is_active)').eq('is_enabled', true),
      supabase.from('dfap_staff').select('staff_role').eq('user_id', profile!.id)]);
    const opts = (unwrap(s) as unknown as { id: string; plan_id: string; label: string; plans: { name: string; is_free: boolean; is_active: boolean } }[]).filter((x) => !x.plans.is_free && x.plans.is_active).map((x) => ({ duration_id: x.id, plan_id: x.plan_id, label: `${x.plans.name} — ${x.label}` }));
    return { apps: unwrap(a) as unknown as App[], isOpen: unwrap(o) as unknown as boolean, opts, staff: (unwrap(st) as unknown[]).length > 0 || profile?.role === 'admin' };
  }, [profile?.id]);

  async function start(kind = 'new', parent: string | null = null) {
    const o = d.data?.opts.find((x) => x.duration_id === opt) ?? d.data?.opts[0];
    if (!o) return setMsg({ kind: 'error', text: 'Choose the membership you are applying for.' });
    setBusy(true); setMsg(null);
    const { data, error } = await supabase.rpc('start_dfap_application', { p_plan: o.plan_id, p_duration: o.duration_id, p_kind: kind, p_parent: parent });
    setBusy(false);
    if (error) return setMsg({ kind: 'error', text: error.message });
    await d.reload(); setOpen(data as string);
  }

  if (d.loading && !d.data) return <Skeleton className="h-60" />;
  const data = d.data; const apps = data?.apps ?? [];
  const current = apps.find((a) => open ? a.id === open : ['draft', 'info_required'].includes(a.status));
  const active = apps.find((a) => ['submitted', 'initial_review', 'info_required', 'financial_assessment', 'awaiting_approval', 'draft'].includes(a.status));

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div><h1 className="text-3xl">Financial assistance</h1><p className="text-sm text-[var(--muted)]">Help with the cost of a DAIRA membership, based on need. Your free features never depend on this.</p></div>
        {data?.staff && <Link to="/app/assistance/review" className="btn-ghost"><ShieldCheck className="h-4 w-4" aria-hidden />Review desk</Link>}
      </div>
      {d.error && <Banner kind="error">{d.error}</Banner>}
      {msg && <Banner kind={msg.kind}>{msg.text}</Banner>}

      <GlassCard className="p-5">
        <h2 className="text-xl">How it works</h2>
        <ul className="mt-2 grid gap-1 text-sm text-[var(--muted)]">
          <li>Assistance covers 25%, 50%, 75% or the full price of a DAIRA membership. It is not tuition funding.</li>
          <li>A person on the DAIRA team reviews every application. A score helps them, but nothing is approved or refused automatically.</li>
          <li>Your answers and documents are visible only to you and the staff assigned to your application. Missing documents are never held against you; you can send a self-declaration instead.</li>
          <li>If you disagree with a decision you can appeal, and a different person decides.</li>
        </ul>
      </GlassCard>

      {current && (current.status === 'draft' || current.status === 'info_required') ? (
        <Wizard app={current} onDone={async (m) => { setMsg(m); setOpen(null); await d.reload(); }} onChange={() => d.reload()} />
      ) : (
        <>
          {!active && (
            data?.isOpen ? (
              <GlassCard className="grid gap-3 p-5">
                <h2 className="text-xl">Start an application</h2>
                {data.opts.length === 0 ? <p className="text-sm text-[var(--muted)]">No paid membership is available to apply for right now.</p> : (
                  <>
                    <SelectField label="Membership you are applying for" value={opt || data.opts[0].duration_id} onChange={(e) => setOpt(e.target.value)} options={data.opts.map((o) => ({ value: o.duration_id, label: o.label }))} />
                    <div><Button onClick={() => start()} loading={busy}><HandHeart className="h-4 w-4" aria-hidden />Start application</Button></div>
                  </>
                )}
              </GlassCard>
            ) : <Banner kind="info">The financial assistance program is not accepting applications right now. Please check back later.</Banner>
          )}
          {apps.map((a) => <Tracker key={a.id} a={a} onResume={() => setOpen(a.id)} onChanged={d.reload} setMsg={setMsg} onRenew={() => start('renewal', a.id)} />)}
        </>
      )}
    </div>
  );
}

function Tracker({ a, onResume, onChanged, setMsg, onRenew }: { a: App; onResume: () => void; onChanged: () => Promise<void>; setMsg: (m: Msg) => void; onRenew: () => void }) {
  const [reason, setReason] = useState(''); const [kind, setKind] = useState('appeal'); const [showAppeal, setShowAppeal] = useState(false); const [busy, setBusy] = useState(false);
  const hist = useAsync(async () => unwrap(await supabase.from('dfap_history').select('id,event,note,created_at').eq('application_id', a.id).order('created_at', { ascending: false })) as unknown as Hist[], [a.id, a.status]);
  async function act(p: PromiseLike<{ error: { message: string } | null }>, ok: string) {
    setBusy(true); const { error } = await p; setBusy(false);
    setMsg(error ? { kind: 'error', text: error.message } : { kind: 'success', text: ok }); if (!error) { setShowAppeal(false); setReason(''); await onChanged(); }
  }
  const inProgress = ['submitted', 'initial_review', 'info_required', 'financial_assessment', 'awaiting_approval'].includes(a.status);
  return (
    <GlassCard strong className="grid gap-4 p-5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div><h2 className="text-xl">{a.reference}</h2><p className="text-sm text-[var(--muted)]">{a.plan} — {a.duration}{a.kind !== 'new' ? ` · ${a.kind.replace('_', ' ')}` : ''}</p></div>
        <span className="rounded-full bg-[var(--card)] px-3 py-1 text-sm font-medium">{STATUS[a.status]}</span>
      </div>
      {a.status !== 'withdrawn' && a.status !== 'expired' && (
        <ol className="grid grid-cols-3 gap-1 text-xs sm:grid-cols-6" aria-label="Progress">
          {STAGES.map((s, i) => <li key={s} aria-current={i === a.stage ? 'step' : undefined} className={cx('rounded-lg px-2 py-1.5 text-center', i < a.stage ? 'bg-[var(--card)] text-[var(--muted)]' : i === a.stage ? 'bg-[var(--accent,#2f6f5e)] text-white' : 'border border-[var(--line,#ddd)] text-[var(--muted)]')}>{s}</li>)}
        </ol>
      )}
      {a.status === 'info_required' && <Banner kind="info">{a.info_request} <button className="underline" onClick={onResume}>Provide it now</button></Banner>}
      {a.decision && (
        <div className="rounded-xl border border-[var(--line,#ddd)] p-4">
          <p className="font-medium">{a.decision === 'rejected' ? 'Your application was not approved this time.' : a.decision === 'approved' ? `Approved: ${a.approved_percent}% assistance.` : `Partly approved: ${a.approved_percent}% assistance.`}</p>
          {a.student_message && <p className="mt-1 text-sm">{a.student_message}</p>}
          {a.decision !== 'rejected' && a.student_contribution != null && a.approved_percent !== 100 && <p className="mt-1 text-sm text-[var(--muted)]">You pay the remaining share when you check out.</p>}
          {a.decision !== 'rejected' && a.approved_percent === 100 && a.membership_active && <p className="mt-1 flex items-center gap-1.5 text-sm"><CheckCircle2 className="h-4 w-4" aria-hidden />Your sponsored membership is active{a.membership_expires ? ` until ${fmtDate(a.membership_expires)}` : ''}.</p>}
          {a.grant?.status === 'active' && <p className="mt-2 text-sm">Your discount is ready. <Link to="/app/membership" className="underline">Go to Membership</Link> to use it before {fmtDate(a.grant.valid_until)}.</p>}
          {a.grant?.status === 'redeemed' && <p className="mt-1 text-sm text-[var(--muted)]">Your discount has been used.</p>}
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        {a.status === 'draft' && <Button onClick={onResume}>Continue application</Button>}
        {inProgress && a.status !== 'info_required' && <Button variant="ghost" loading={busy} onClick={async () => { if (await confirmDialog('Withdraw this application?')) void act(supabase.rpc('withdraw_dfap_application', { a: a.id }), 'Application withdrawn.'); }}>Withdraw</Button>}
        {a.can_appeal && <Button variant="ghost" onClick={() => setShowAppeal(!showAppeal)}>Appeal or ask for a reassessment</Button>}
        {a.renewal_eligible && <Button variant="gold" onClick={onRenew}>Apply to renew</Button>}
      </div>
      {a.appeal_open && <Banner kind="info">Your appeal is open. Someone other than the original decision-maker will review it.</Banner>}
      {showAppeal && (
        <form className="grid gap-3" onSubmit={(e) => { e.preventDefault(); void act(supabase.rpc('file_dfap_appeal', { a: a.id, p_kind: kind, p_reason: reason }), 'Your request has been filed.'); }}>
          <SelectField label="What would you like?" value={kind} onChange={(e) => setKind(e.target.value)} options={[{ value: 'appeal', label: 'Appeal the decision' }, { value: 'reassessment', label: 'Reassess because my situation changed' }]} />
          <div><label htmlFor={`r-${a.id}`} className="mb-1.5 block text-sm font-medium">Tell us why (at least 20 characters)</label><textarea id={`r-${a.id}`} className="field min-h-24" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={3000} /></div>
          <div><Button type="submit" loading={busy}>Send</Button></div>
        </form>
      )}
      <div>
        <h3 className="mb-1 text-sm font-semibold uppercase tracking-wide text-[var(--muted)]">History</h3>
        <ul className="grid gap-1 text-sm">{(hist.data ?? []).map((h) => <li key={h.id} className="flex justify-between gap-3"><span>{EVENT[h.event] ?? h.event}</span><span className="shrink-0 text-[var(--muted)]">{fmtDate(h.created_at)}</span></li>)}</ul>
      </div>
    </GlassCard>
  );
}

function Wizard({ app, onDone }: { app: App; onDone: (m: Msg) => Promise<void>; onChange?: () => Promise<void> }) {
  const { profile } = useAuth();
  const [step, setStep] = useState(Math.min(app.step, 10)); const [msg, setMsg] = useState<Msg>(null); const [busy, setBusy] = useState(false);
  const row = useAsync(async () => unwrap(await supabase.from('dfap_applications').select('id,data,status,plan_id,duration_id').eq('id', app.id).single()) as unknown as Row, [app.id]);
  const docs = useAsync(async () => unwrap(await supabase.from('dfap_documents').select('id,kind,file_name,status,reviewer_note').eq('application_id', app.id).order('created_at')) as unknown as Doc[], [app.id]);
  const [form, setForm] = useState<Record<string, Record<string, unknown>>>({});
  const [loaded, setLoaded] = useState(false);
  const [dockind, setDockind] = useState('income_proof');
  const file = useRef<HTMLInputElement>(null);
  const settings = useAsync(async () => unwrap(await supabase.from('dfap_settings').select('declaration_text,privacy_text').single()) as unknown as { declaration_text: string; privacy_text: string }, []);
  if (row.data && !loaded) { setForm(row.data.data ?? {}); setLoaded(true); }
  if (!row.data) return <Skeleton className="h-60" />;
  const sec = ['student', 'household', 'income', 'expenses', 'education', 'assets', 'circumstances', 'existing_aid', 'documents', 'declaration'][step - 1];
  const f = form[sec] ?? {};
  const set = (k: string, v: unknown) => setForm({ ...form, [sec]: { ...f, [k]: v } });
  const list = (k: string) => (Array.isArray(f[k]) ? (f[k] as Record<string, unknown>[]) : []);
  const setList = (k: string, v: Record<string, unknown>[]) => set(k, v);

  function cleaned(): Record<string, unknown> {
    const c: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(f)) {
      if (Array.isArray(v)) c[k] = v.map((r) => Object.fromEntries(Object.entries(r).map(([a, b]) => [a, ['monthly', 'amount'].includes(a) ? toNum(b) : b])));
      else if (typeof v === 'string' && v !== '' && !isNaN(Number(v)) && NUMERIC.has(`${sec}.${k}`)) c[k] = toNum(v);
      else if (v !== '' && v != null) c[k] = v;
    }
    return c;
  }
  async function save(next: number) {
    if (sec === 'documents') { setStep(next); return true; }
    setBusy(true); setMsg(null);
    const { error } = await supabase.rpc('save_dfap_section', { a: app.id, section: sec, content: cleaned(), p_step: next });
    setBusy(false);
    if (error) { setMsg({ kind: 'error', text: error.message }); return false; }
    setStep(next); return true;
  }
  async function upload(file0: File) {
    if (file0.size > 5 * 1024 * 1024) return setMsg({ kind: 'error', text: 'Files can be up to 5 MB (PDF, PNG, JPG or WEBP).' });
    setBusy(true); setMsg(null);
    const path = `${profile!.id}/${app.id}/${crypto.randomUUID()}-${file0.name.replace(/[^A-Za-z0-9._-]/g, '_')}`;
    const up = await supabase.storage.from('dfap-documents').upload(path, file0, { contentType: file0.type });
    if (up.error) { setBusy(false); return setMsg({ kind: 'error', text: up.error.message }); }
    const { error } = await supabase.rpc('add_dfap_document', { a: app.id, p_kind: dockind, p_path: path, p_name: file0.name, p_size: file0.size });
    setBusy(false); if (error) setMsg({ kind: 'error', text: error.message }); else { setMsg({ kind: 'success', text: 'File added.' }); await docs.reload(); }
    if (file.current) file.current.value = '';
  }
  async function submit() {
    if (!(await save(10))) return;
    setBusy(true);
    const { error } = await supabase.rpc(app.status === 'info_required' ? 'resubmit_dfap' : 'submit_dfap_application', { a: app.id });
    setBusy(false);
    if (error) return setMsg({ kind: 'error', text: error.message });
    await onDone({ kind: 'success', text: app.status === 'info_required' ? 'Thank you. Your reviewer has been told.' : 'Application submitted. You can follow it here.' });
  }

  const T = (k: string, label: string, p: { hint?: string; type?: string } = {}) => <TextField key={k} label={label} hint={p.hint} type={p.type ?? 'text'} inputMode={p.type === 'number' ? 'numeric' : undefined} min={p.type === 'number' ? 0 : undefined} value={num(f[k])} onChange={(e) => set(k, e.target.value)} />;
  const TA = (k: string, label: string) => <div key={k}><label htmlFor={`ta-${k}`} className="mb-1.5 block text-sm font-medium">{label}</label><textarea id={`ta-${k}`} className="field min-h-20" maxLength={2000} value={num(f[k])} onChange={(e) => set(k, e.target.value)} /></div>;

  return (
    <GlassCard strong className="grid gap-4 p-5">
      <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-xl">{app.reference} — step {step} of 10: {STEPS[step - 1]}</h2><p className="text-xs text-[var(--muted)]">Your progress is saved each time you press Next.</p></div>
      <div className="h-1.5 overflow-hidden rounded-full bg-[var(--card)]" role="progressbar" aria-valuemin={1} aria-valuemax={10} aria-valuenow={step} aria-label="Application progress"><div className="h-full bg-[var(--accent,#2f6f5e)]" style={{ width: `${step * 10}%` }} /></div>
      {app.status === 'info_required' && <Banner kind="info">{app.info_request}</Banner>}
      {msg && <Banner kind={msg.kind}>{msg.text}</Banner>}

      {step === 1 && <div className="grid gap-3 sm:grid-cols-2">{T('education_level', 'Education level')}{T('institution', 'School, college or university')}{T('country', 'Country')}{T('guardian_phone', 'Parent or guardian contact (optional)')}</div>}
      {step === 2 && <div className="grid gap-3 sm:grid-cols-2">{T('size', 'People in your household', { type: 'number' })}{T('earners', 'People earning an income', { type: 'number' })}{T('dependents', 'People who depend on that income', { type: 'number' })}{T('students', 'Household members in education', { type: 'number' })}</div>}
      {step === 3 && (
        <div className="grid gap-3">
          <p className="text-sm text-[var(--muted)]">List each source of household income, in your local currency per month. If there is no income, leave the list empty and continue; that is a valid answer.</p>
          {list('sources').map((r, i) => (
            <div key={i} className="grid items-end gap-2 sm:grid-cols-[1fr_1fr_1fr_auto]">
              <TextField label="Source (e.g. salary, farming)" value={String(r.type ?? '')} onChange={(e) => setList('sources', list('sources').map((x, j) => j === i ? { ...x, type: e.target.value } : x))} />
              <TextField label="Per month" type="number" inputMode="numeric" min={0} value={num(r.monthly)} onChange={(e) => setList('sources', list('sources').map((x, j) => j === i ? { ...x, monthly: e.target.value } : x))} />
              <SelectField label="How steady" value={String(r.stability ?? 'stable')} onChange={(e) => setList('sources', list('sources').map((x, j) => j === i ? { ...x, stability: e.target.value } : x))} options={[{ value: 'stable', label: 'Steady' }, { value: 'variable', label: 'Varies' }, { value: 'seasonal', label: 'Seasonal' }, { value: 'irregular', label: 'Irregular' }]} />
              <Button variant="ghost" aria-label="Remove this source" onClick={() => setList('sources', list('sources').filter((_, j) => j !== i))}><Trash2 className="h-4 w-4" aria-hidden /></Button>
            </div>))}
          <div><Button variant="ghost" onClick={() => setList('sources', [...list('sources'), { type: '', monthly: '', stability: 'stable' }])}><Plus className="h-4 w-4" aria-hidden />Add income source</Button></div>
        </div>)}
      {step === 4 && <div className="grid gap-3 sm:grid-cols-2">{[['food', 'Food'], ['electricity', 'Electricity'], ['gas', 'Gas'], ['water', 'Water'], ['rent', 'Rent or housing'], ['transport', 'Transport'], ['healthcare', 'Healthcare'], ['education', 'Education (everyone in the household)'], ['debt', 'Loan or debt repayments'], ['other', 'Other essentials']].map(([k, l]) => T(k, `${l} per month`, { type: 'number' }))}</div>}
      {step === 5 && <div className="grid gap-3 sm:grid-cols-2">{[['own', 'Your own fees per month'], ['sibling', 'Siblings’ education per month'], ['tuition', 'Tuition or coaching per month'], ['exam', 'Exam fees per month'], ['transport', 'Travel to study per month'], ['books', 'Books and materials per month'], ['concessions', 'Fee concessions you already receive per month']].map(([k, l]) => T(k, l, { type: 'number' }))}</div>}
      {step === 6 && <div className="grid gap-3"><p className="text-sm text-[var(--muted)]">Tell us about land, property or savings. These are shown to the reviewer for context. They are never counted as cash, because owning something is not the same as having money.</p>{TA('summary', 'Describe any land, property, vehicles or savings (optional)')}</div>}
      {step === 7 && (
        <div className="grid gap-3">
          <fieldset className="grid gap-2"><legend className="mb-1 text-sm font-medium">Does any of this apply?</legend>
            {FLAGS.map((x) => { const on = Array.isArray(f.flags) && (f.flags as string[]).includes(x); return <label key={x} className="flex items-center gap-2 text-sm"><input type="checkbox" checked={on} onChange={() => set('flags', on ? (f.flags as string[]).filter((y) => y !== x) : [...(Array.isArray(f.flags) ? f.flags as string[] : []), x])} />{x}</label>; })}
          </fieldset>
          {TA('explanation', 'Explain in your own words (optional)')}
        </div>)}
      {step === 8 && (
        <div className="grid gap-3">
          <p className="text-sm text-[var(--muted)]">Any scholarship, stipend or other help you receive for education, per month.</p>
          {list('items').map((r, i) => (
            <div key={i} className="grid items-end gap-2 sm:grid-cols-[1fr_1fr_auto]">
              <TextField label="From whom or what" value={String(r.type ?? '')} onChange={(e) => setList('items', list('items').map((x, j) => j === i ? { ...x, type: e.target.value } : x))} />
              <TextField label="Per month" type="number" inputMode="numeric" min={0} value={num(r.monthly)} onChange={(e) => setList('items', list('items').map((x, j) => j === i ? { ...x, monthly: e.target.value } : x))} />
              <Button variant="ghost" aria-label="Remove this item" onClick={() => setList('items', list('items').filter((_, j) => j !== i))}><Trash2 className="h-4 w-4" aria-hidden /></Button>
            </div>))}
          <div><Button variant="ghost" onClick={() => setList('items', [...list('items'), { type: '', monthly: '' }])}><Plus className="h-4 w-4" aria-hidden />Add</Button></div>
        </div>)}
      {step === 9 && (
        <div className="grid gap-3">
          <p className="text-sm text-[var(--muted)]">Documents are optional but help. They are stored privately and only you and your reviewer can open them. If you cannot get a document (many households have informal income), upload a signed self-declaration letter or just continue. PDF, PNG, JPG or WEBP up to 5 MB.</p>
          <div className="grid items-end gap-2 sm:grid-cols-[1fr_auto]">
            <SelectField label="Type of document" value={dockind} onChange={(e) => setDockind(e.target.value)} options={DOCS.map(([v, l]) => ({ value: v, label: l }))} />
            <div><input ref={file} id="dfap-file" className="sr-only" type="file" accept="application/pdf,image/png,image/jpeg,image/webp" onChange={(e) => e.target.files?.[0] && void upload(e.target.files[0])} /><label htmlFor="dfap-file" className="btn-ghost cursor-pointer"><FileUp className="h-4 w-4" aria-hidden />Choose file</label></div>
          </div>
          <ul className="grid gap-1 text-sm">{(docs.data ?? []).map((x) => <li key={x.id} className="flex items-center justify-between gap-2"><span className="break-words">{x.file_name} <span className="text-[var(--muted)]">· {DOCS.find((d) => d[0] === x.kind)?.[1]} · {x.status === 'unclear' ? 'needs a clearer copy' : x.status}</span>{x.reviewer_note ? ` — ${x.reviewer_note}` : ''}</span>{x.status !== 'verified' && <Button variant="ghost" aria-label={`Remove ${x.file_name}`} onClick={async () => { const { error } = await supabase.rpc('remove_dfap_document', { doc: x.id }); if (error) setMsg({ kind: 'error', text: error.message }); await docs.reload(); }}><Trash2 className="h-4 w-4" aria-hidden /></Button>}</li>)}</ul>
        </div>)}
      {step === 10 && (
        <div className="grid gap-3">
          <p className="rounded-xl border border-[var(--line,#ddd)] p-3 text-sm">{settings.data?.declaration_text}</p>
          <p className="text-sm text-[var(--muted)]">{settings.data?.privacy_text}</p>
          <label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1" checked={f.accuracy === true} onChange={(e) => set('accuracy', e.target.checked)} />I confirm the information I gave is true and complete.</label>
          <label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1" checked={f.privacy === true} onChange={(e) => set('privacy', e.target.checked)} />I have read how my information is used.</label>
          {T('full_name', 'Type your full name to sign')}
          {profile?.is_minor && T('guardian_name', 'Parent or guardian full name (required under 18)')}
        </div>)}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <Button variant="ghost" disabled={step === 1 || busy} onClick={() => step > 1 && void save(step - 1)}>Back</Button>
        <div className="flex gap-2">
          {step < 10 ? <Button loading={busy} onClick={() => void save(step + 1)}>Next</Button> : <Button variant="gold" loading={busy} onClick={() => void submit()}>{app.status === 'info_required' ? 'Send to reviewer' : 'Submit application'}</Button>}
        </div>
      </div>
    </GlassCard>
  );
}

const NUMERIC = new Set(['household.size', 'household.earners', 'household.dependents', 'household.students', ...['food', 'electricity', 'gas', 'water', 'rent', 'transport', 'healthcare', 'education', 'debt', 'other'].map((k) => `expenses.${k}`), ...['own', 'sibling', 'tuition', 'exam', 'transport', 'books', 'concessions'].map((k) => `education.${k}`)]);
