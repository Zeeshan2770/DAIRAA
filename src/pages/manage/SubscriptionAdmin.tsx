import DataTable, { type Col } from '@/ui/DataTable';
import { ReceiptLink } from '@/ui/ReceiptUpload';
import { Drawer, StatusBadge } from '@/ui/enterprise';
import { confirmDialog } from '@/ui/enterprise';
import { useState } from 'react';
import { Download } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { fmtDate, unwrap, useAsync } from '@/lib/hooks';
import { Banner, Button, GlassCard, SelectField, Skeleton, TextField, cx } from '@/ui/primitives';

type Msg = { kind: 'error' | 'success'; text: string } | null;
type Sub = 'overview' | 'plans' | 'features' | 'payments' | 'members' | 'settings';
const SUBS: [Sub, string][] = [['overview', 'Overview'], ['plans', 'Plans & pricing'], ['features', 'Features & limits'], ['payments', 'Payments'], ['members', 'Members'], ['settings', 'Settings']];
const num = (v: string) => (v.trim() === '' ? null : Number(v));
const money = (n: number | string, c = 'PKR') => `${c} ${Number(n).toLocaleString(undefined, { maximumFractionDigits: 2 })}`;
const isoLocal = (s: string | null) => (s ? new Date(s).toISOString().slice(0, 16) : '');

function csv(name: string, rows: Record<string, string | number | null>[]) {
  if (!rows.length) return;
  const cols = Object.keys(rows[0]);
  const esc = (v: unknown) => { let s = String(v ?? ''); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const body = [cols.join(','), ...rows.map((r) => cols.map((c) => esc(r[c])).join(','))].join('\n');
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([body], { type: 'text/csv' })); a.download = name; a.click(); URL.revokeObjectURL(a.href);
}

export default function SubscriptionAdmin() {
  const [sub, setSub] = useState<Sub>('overview');
  return (
    <div className="grid gap-4">
      <div className="glass-solid flex max-w-full overflow-x-auto rounded-xl p-1" role="tablist" aria-label="Membership sections">
        {SUBS.map(([k, l]) => <button key={k} role="tab" aria-selected={sub === k} onClick={() => setSub(k)} className={cx('min-h-[40px] shrink-0 whitespace-nowrap rounded-lg px-4 text-sm font-medium', sub === k && 'bg-forest text-ivory')}>{l}</button>)}
      </div>
      {sub === 'overview' && <Overview />}{sub === 'plans' && <Plans />}{sub === 'features' && <Features />}{sub === 'payments' && <Payments />}{sub === 'members' && <Members />}{sub === 'settings' && <Settings />}
    </div>
  );
}

/* ------------------------------ Overview ------------------------------ */
type Ov = { students: number; active: number; free: number; by_plan: Record<string, number>; expired: number; pending_payments: number; unpaid_orders: number; successful: number; failed: number; revenue: number; refunded: number; revenue_by_plan: Record<string, number>; conversion_pct: number | null; bought_again_pct: number | null };
function Overview() {
  const d = useAsync(async () => unwrap(await supabase.rpc('subscription_overview')) as unknown as Ov, []);
  if (d.loading && !d.data) return <Skeleton className="h-32" />;
  if (d.error) return <Banner kind="error">{d.error}</Banner>;
  const o = d.data!;
  const T = (l: string, v: string | number) => <GlassCard key={l} className="p-4"><p className="text-xs uppercase tracking-wide text-[var(--muted)]">{l}</p><p className="text-2xl font-semibold">{v}</p></GlassCard>;
  return (
    <div className="grid gap-4">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {T('Registered students', o.students)}{T('Active paid or granted memberships', o.active)}{T('On the free plan', o.free)}{T('Expired memberships', o.expired)}
        {Object.entries(o.by_plan).map(([k, v]) => T(`Active ${k}`, v))}
        {T('Payments waiting to be checked', o.pending_payments)}{T('Unpaid orders', o.unpaid_orders)}{T('Successful payments', o.successful)}{T('Failed payments', o.failed)}
        {T('Revenue (after refunds)', money(o.revenue))}{T('Refunded', money(o.refunded))}
        {T('Students who bought a plan', o.conversion_pct == null ? '—' : `${o.conversion_pct}%`)}{T('Buyers who bought again', o.bought_again_pct == null ? '—' : `${o.bought_again_pct}%`)}
      </div>
      <GlassCard className="p-4"><h2 className="mb-2 font-sans text-sm font-semibold">Revenue by plan</h2><ul className="grid gap-1 text-sm">{Object.entries(o.revenue_by_plan).map(([k, v]) => <li key={k} className="flex justify-between"><span className="capitalize">{k}</span><span>{money(v)}</span></li>)}</ul>
        <p className="mt-2 text-xs text-[var(--muted)]">Figures come from payments you have verified. “Bought again” counts buyers with two or more purchases, not a time-based renewal rate.</p></GlassCard>
    </div>
  );
}

/* --------------------------- Plans, durations, prices --------------------------- */
type Plan = { id: string; code: string; name: string; tagline: string | null; rank: number; is_free: boolean; is_active: boolean; sort_order: number };
type Dur = { id: string; plan_id: string; label: string; kind: string; quantity: number | null; is_enabled: boolean; renewal_allowed: boolean; is_introductory: boolean; sort_order: number; plan_prices: Price | Price[] | null };
type Price = { amount: number; currency: string; renewal_amount: number | null; one_time_fee: number; tax_rate: number; promo_amount: number | null; promo_label: string | null; promo_starts_at: string | null; promo_ends_at: string | null; purchasable: boolean };

function Plans() {
  const [msg, setMsg] = useState<Msg>(null); const [np, setNp] = useState({ code: '', name: '', rank: '1' });
  const d = useAsync(async () => {
    const [p, du] = await Promise.all([supabase.from('plans').select('*').order('rank'), supabase.from('plan_durations').select('*,plan_prices(*)').order('sort_order')]);
    return { plans: unwrap(p) as unknown as Plan[], durs: unwrap(du) as unknown as Dur[] };
  }, []);
  async function run(p: PromiseLike<{ error: { message: string } | null }>, ok = 'Saved. Existing memberships are not changed.') { const { error } = await p; setMsg(error ? { kind: 'error', text: error.message } : { kind: 'success', text: ok }); await d.reload(); }
  return (
    <div className="grid gap-4">
      <Banner kind="info">Changes apply to future purchases only. Existing memberships keep the price, duration and benefits they were bought with.</Banner>
      {msg && <Banner kind={msg.kind}>{msg.text}</Banner>}
      {d.loading && !d.data ? <Skeleton className="h-32" /> : d.data!.plans.map((p) => (
        <GlassCard key={p.id} className="grid gap-3 p-4">
          <PlanForm plan={p} onSave={(v) => run(supabase.from('plans').update(v).eq('id', p.id))} />
          {d.data!.durs.filter((x) => x.plan_id === p.id).map((du) => <DurationForm key={du.id} d={du} free={p.is_free} onSave={(a, b) => run((async () => {
            const r1 = await supabase.from('plan_durations').update(a).eq('id', du.id); if (r1.error || !b) return r1;
            return supabase.from('plan_prices').upsert({ duration_id: du.id, ...b });
          })())} />)}
          {!p.is_free && <AddDuration planId={p.id} onDone={(m) => { setMsg(m); void d.reload(); }} />}
        </GlassCard>))}
      <GlassCard className="p-4"><form className="flex flex-wrap items-end gap-3" onSubmit={(e) => { e.preventDefault(); void run(supabase.from('plans').insert({ code: np.code.trim(), name: np.name.trim(), rank: Number(np.rank) }), 'Plan created. Add a duration and price so it can be bought.').then(() => setNp({ code: '', name: '', rank: '1' })); }}>
        <TextField label="New plan code (a-z, 0-9, _)" value={np.code} onChange={(e) => setNp({ ...np, code: e.target.value })} className="w-56" /><TextField label="Name" value={np.name} onChange={(e) => setNp({ ...np, name: e.target.value })} className="w-56" />
        <TextField label="Tier rank" type="number" min={0} value={np.rank} onChange={(e) => setNp({ ...np, rank: e.target.value })} className="w-28" hint="Higher = better" /><Button type="submit" variant="ghost" disabled={!np.code.trim() || !np.name.trim()}>Add plan</Button></form></GlassCard>
    </div>
  );
}
function PlanForm({ plan, onSave }: { plan: Plan; onSave: (v: Partial<Plan>) => void }) {
  const [f, setF] = useState(plan);
  return <div className="flex flex-wrap items-end gap-3"><TextField label="Plan name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} className="w-56" /><TextField label="Tagline" value={f.tagline ?? ''} onChange={(e) => setF({ ...f, tagline: e.target.value })} className="min-w-[220px] flex-1" />
    <TextField label="Rank" type="number" min={0} value={f.rank} onChange={(e) => setF({ ...f, rank: Number(e.target.value) })} className="w-24" />
    <label className="flex min-h-[44px] items-center gap-2 text-sm"><input type="checkbox" checked={f.is_active} onChange={(e) => setF({ ...f, is_active: e.target.checked })} />Active</label>
    <Button variant="ghost" onClick={() => onSave({ name: f.name, tagline: f.tagline, rank: f.rank, is_active: f.is_active })}>Save {plan.code}</Button></div>;
}
function DurationForm({ d, free, onSave }: { d: Dur; free: boolean; onSave: (dur: Partial<Dur>, price: Partial<Price> | null) => void }) {
  const p0 = Array.isArray(d.plan_prices) ? d.plan_prices[0] : d.plan_prices;
  const [f, setF] = useState({ label: d.label, is_enabled: d.is_enabled, renewal_allowed: d.renewal_allowed, is_introductory: d.is_introductory });
  const [p, setP] = useState({ amount: String(p0?.amount ?? ''), currency: p0?.currency ?? 'PKR', renewal: String(p0?.renewal_amount ?? ''), fee: String(p0?.one_time_fee ?? 0), tax: String(p0?.tax_rate ?? 0), promo: String(p0?.promo_amount ?? ''), plabel: p0?.promo_label ?? '', ps: isoLocal(p0?.promo_starts_at ?? null), pe: isoLocal(p0?.promo_ends_at ?? null), purchasable: p0?.purchasable ?? true });
  return (
    <fieldset className="grid gap-3 rounded-lg border border-black/10 p-3"><legend className="px-1 text-sm font-semibold">{d.kind === 'permanent' ? 'Permanent' : `${d.quantity} ${d.kind}`} — {d.label}</legend>
      <div className="flex flex-wrap items-end gap-3"><TextField label="Label shown to members" value={f.label} onChange={(e) => setF({ ...f, label: e.target.value })} className="w-48" />
        <label className="flex min-h-[44px] items-center gap-2 text-sm"><input type="checkbox" checked={f.is_enabled} onChange={(e) => setF({ ...f, is_enabled: e.target.checked })} />Shown to members</label>
        {!free && <><label className="flex min-h-[44px] items-center gap-2 text-sm"><input type="checkbox" checked={f.renewal_allowed} onChange={(e) => setF({ ...f, renewal_allowed: e.target.checked })} />Renewable</label>
          <label className="flex min-h-[44px] items-center gap-2 text-sm"><input type="checkbox" checked={f.is_introductory} onChange={(e) => setF({ ...f, is_introductory: e.target.checked })} />Introductory</label>
          <label className="flex min-h-[44px] items-center gap-2 text-sm"><input type="checkbox" checked={p.purchasable} onChange={(e) => setP({ ...p, purchasable: e.target.checked })} />Open for purchase</label></>}</div>
      {!free && <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-4">
        <TextField label="Price" type="number" min={0} step="0.01" value={p.amount} onChange={(e) => setP({ ...p, amount: e.target.value })} /><TextField label="Currency" value={p.currency} maxLength={3} onChange={(e) => setP({ ...p, currency: e.target.value.toUpperCase() })} />
        <TextField label="Renewal price" type="number" min={0} step="0.01" value={p.renewal} onChange={(e) => setP({ ...p, renewal: e.target.value })} hint="Blank = same as price" /><TextField label="One-time fee" type="number" min={0} step="0.01" value={p.fee} onChange={(e) => setP({ ...p, fee: e.target.value })} />
        <TextField label="Tax %" type="number" min={0} max={100} step="0.01" value={p.tax} onChange={(e) => setP({ ...p, tax: e.target.value })} /><TextField label="Promotional price" type="number" min={0} step="0.01" value={p.promo} onChange={(e) => setP({ ...p, promo: e.target.value })} />
        <TextField label="Promotion label" value={p.plabel} onChange={(e) => setP({ ...p, plabel: e.target.value })} /><div />
        <TextField label="Promotion starts" type="datetime-local" value={p.ps} onChange={(e) => setP({ ...p, ps: e.target.value })} /><TextField label="Promotion ends" type="datetime-local" value={p.pe} onChange={(e) => setP({ ...p, pe: e.target.value })} /></div>}
      <div><Button variant="gold" onClick={() => onSave(f, free ? null : { amount: Number(p.amount || 0), currency: p.currency, renewal_amount: num(p.renewal), one_time_fee: Number(p.fee || 0), tax_rate: Number(p.tax || 0), promo_amount: num(p.promo), promo_label: p.plabel || null, promo_starts_at: p.ps ? new Date(p.ps).toISOString() : null, promo_ends_at: p.pe ? new Date(p.pe).toISOString() : null, purchasable: p.purchasable })}>Save this option</Button></div>
    </fieldset>
  );
}
function AddDuration({ planId, onDone }: { planId: string; onDone: (m: Msg) => void }) {
  const [f, setF] = useState({ label: '', kind: 'months', qty: '12', amount: '' });
  async function add() {
    const r = await supabase.from('plan_durations').insert({ plan_id: planId, label: f.label.trim(), kind: f.kind, quantity: f.kind === 'permanent' ? null : Number(f.qty), is_enabled: false }).select('id').single();
    if (r.error) { onDone({ kind: 'error', text: r.error.message }); return; }
    const pr = await supabase.from('plan_prices').insert({ duration_id: (r.data as { id: string }).id, amount: Number(f.amount || 0) });
    onDone(pr.error ? { kind: 'error', text: pr.error.message } : { kind: 'success', text: 'Option added but hidden. Tick “Shown to members” and save when you are ready to sell it.' }); setF({ label: '', kind: 'months', qty: '12', amount: '' });
  }
  return <form className="flex flex-wrap items-end gap-3 border-t border-black/10 pt-3" onSubmit={(e) => { e.preventDefault(); void add(); }}>
    <TextField label="New duration label" value={f.label} onChange={(e) => setF({ ...f, label: e.target.value })} className="w-48" />
    <SelectField label="Unit" value={f.kind} options={['days', 'months', 'years', 'permanent'].map((v) => ({ value: v, label: v }))} onChange={(e) => setF({ ...f, kind: e.target.value })} />
    {f.kind !== 'permanent' && <TextField label="How many" type="number" min={1} value={f.qty} onChange={(e) => setF({ ...f, qty: e.target.value })} className="w-24" />}
    <TextField label="Price" type="number" min={0} step="0.01" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} className="w-28" /><Button type="submit" variant="ghost" disabled={!f.label.trim()}>Add duration</Button></form>;
}

/* ------------------------------ Features & limits ------------------------------ */
type Feat = { id: string; key: string; name: string; kind: string; unit: string | null; is_active: boolean; sort_order: number };
type Ent = { plan_id: string; feature_id: string; enabled: boolean; limit_value: number | null; period: string | null; fair_use_cap: number | null };
function Features() {
  const [msg, setMsg] = useState<Msg>(null); const [nf, setNf] = useState({ key: '', name: '', kind: 'boolean' });
  const d = useAsync(async () => {
    const [p, f, e] = await Promise.all([supabase.from('plans').select('id,name,rank').order('rank'), supabase.from('features').select('*').order('sort_order'), supabase.from('plan_entitlements').select('*')]);
    return { plans: unwrap(p) as unknown as Plan[], feats: unwrap(f) as unknown as Feat[], ents: unwrap(e) as unknown as Ent[] };
  }, []);
  async function run(p: PromiseLike<{ error: { message: string } | null }>, ok = 'Saved. Existing memberships are not changed.') { const { error } = await p; setMsg(error ? { kind: 'error', text: error.message } : { kind: 'success', text: ok }); await d.reload(); }
  if (d.loading && !d.data) return <Skeleton className="h-32" />;
  return (
    <div className="grid gap-4">
      <Banner kind="info">Limits are enforced on the server. Blank limit = unlimited (the fair-use cap then applies if set). Features here are checked by name, so a new feature takes effect once the page that uses it asks for it.</Banner>
      {msg && <Banner kind={msg.kind}>{msg.text}</Banner>}
      {d.data!.feats.map((f) => (
        <GlassCard key={f.id} className="grid gap-2 p-4"><div className="flex flex-wrap items-center justify-between gap-2"><h2 className="font-sans font-semibold">{f.name} <span className="text-xs font-normal text-[var(--muted)]">{f.key} · {f.kind}</span></h2>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.is_active} onChange={(e) => run(supabase.from('features').update({ is_active: e.target.checked }).eq('id', f.id))} />Active</label></div>
          <div className="grid gap-2">{d.data!.plans.map((p) => <EntRow key={p.id + (d.data!.ents.find((x) => x.plan_id === p.id && x.feature_id === f.id) ? 'y' : 'n')} plan={p} feat={f} ent={d.data!.ents.find((x) => x.plan_id === p.id && x.feature_id === f.id)} onSave={(v) => run(supabase.from('plan_entitlements').upsert({ plan_id: p.id, feature_id: f.id, ...v }))} />)}</div></GlassCard>))}
      <GlassCard className="p-4"><form className="flex flex-wrap items-end gap-3" onSubmit={(e) => { e.preventDefault(); void run(supabase.from('features').insert({ key: nf.key.trim(), name: nf.name.trim(), kind: nf.kind, sort_order: 100 }), 'Feature created. Set which plans include it above.').then(() => setNf({ key: '', name: '', kind: 'boolean' })); }}>
        <TextField label="New feature key" value={nf.key} onChange={(e) => setNf({ ...nf, key: e.target.value })} className="w-56" hint="a-z, 0-9, underscore" /><TextField label="Name" value={nf.name} onChange={(e) => setNf({ ...nf, name: e.target.value })} className="w-56" />
        <SelectField label="Kind" value={nf.kind} options={[{ value: 'boolean', label: 'On / off' }, { value: 'usage', label: 'Counted use' }, { value: 'capacity', label: 'Maximum count' }]} onChange={(e) => setNf({ ...nf, kind: e.target.value })} /><Button type="submit" variant="ghost" disabled={!nf.key.trim() || !nf.name.trim()}>Add feature</Button></form></GlassCard>
    </div>
  );
}
function EntRow({ plan, feat, ent, onSave }: { plan: Plan; feat: Feat; ent?: Ent; onSave: (v: Partial<Ent>) => void }) {
  const [f, setF] = useState({ enabled: ent?.enabled ?? false, limit: ent?.limit_value == null ? '' : String(ent.limit_value), period: ent?.period ?? '', cap: ent?.fair_use_cap == null ? '' : String(ent.fair_use_cap) });
  const lim = feat.kind !== 'boolean';
  return <div className="flex flex-wrap items-end gap-3 rounded-lg bg-black/5 p-2"><label className="flex min-h-[44px] w-40 items-center gap-2 text-sm font-medium"><input type="checkbox" checked={f.enabled} onChange={(e) => setF({ ...f, enabled: e.target.checked })} />{plan.name}</label>
    {lim && <><TextField label="Limit" type="number" min={0} value={f.limit} onChange={(e) => setF({ ...f, limit: e.target.value })} className="w-24" hint="Blank = unlimited" />
      {feat.kind === 'usage' && <SelectField label="Per" value={f.period} options={[{ value: 'month', label: 'month' }, { value: 'membership_year', label: 'membership year' }, { value: 'membership', label: 'membership' }, { value: 'lifetime', label: 'lifetime' }]} placeholder="Choose" onChange={(e) => setF({ ...f, period: e.target.value })} />}
      {feat.kind === 'usage' && <TextField label="Fair-use cap" type="number" min={1} value={f.cap} onChange={(e) => setF({ ...f, cap: e.target.value })} className="w-28" hint="If unlimited" />}</>}
    <Button variant="ghost" onClick={() => onSave({ enabled: f.enabled, limit_value: lim ? num(f.limit) : null, period: feat.kind === 'usage' ? (f.period || 'month') : null, fair_use_cap: feat.kind === 'usage' ? num(f.cap) : null })}>Save</Button></div>;
}

/* ------------------------------ Payments ------------------------------ */
type Pay = { receipt_path: string | null; id: string; reference: string; status: string; total: number; currency: string; provider: string; provider_ref: string | null; payer_note: string | null; failure_reason: string | null; created_at: string; verified_at: string | null; receipt_no: string | null; received_amount: number | null; intent: { plan?: { name: string; code: string }; duration?: { label: string } }; profiles: { full_name: string } | null };
function Payments() {
  const [status, setStatus] = useState(''); const [open, setOpen] = useState<string | null>(null); const [msg, setMsg] = useState<Msg>(null); const [act, setAct] = useState<{ id: string; mode: 'verify' | 'reject' | 'refund'; v: string; r: string } | null>(null);
  const d = useAsync(async () => unwrap(await supabase.from('payments').select('id,reference,status,total,currency,provider,provider_ref,receipt_path,payer_note,failure_reason,created_at,verified_at,receipt_no,received_amount,intent,profiles!payments_user_id_fkey(full_name)').order('created_at', { ascending: false }).limit(500)) as unknown as Pay[], []);
  const rows = (d.data ?? []).filter((p) => !status || p.status === status);
  async function go(p: Pay) {
    if (!act) return;
    const call = act.mode === 'verify' ? supabase.rpc('verify_payment', { pay: p.id, approve: true, received: Number(act.v) })
      : act.mode === 'reject' ? supabase.rpc('verify_payment', { pay: p.id, approve: false, reason: act.r })
      : supabase.rpc('refund_payment', { pay: p.id, amount: Number(act.v), reason: act.r });
    const { error } = await call; setMsg(error ? { kind: 'error', text: error.message } : { kind: 'success', text: act.mode === 'verify' ? 'Verified. The membership is now active.' : act.mode === 'reject' ? 'Rejected. The member was told why.' : 'Refund recorded. Return the money to the member yourself; DAIRA does not move money.' }); if (!error) { setAct(null); setOpen(null); } await d.reload();
  }
  const cur = (d.data ?? []).find((x) => x.id === open) ?? null;
  const cols: Col<Pay>[] = [
    { key: 'member', label: 'Member', value: (p) => p.profiles?.full_name ?? 'Member' },
    { key: 'plan', label: 'Plan', value: (p) => `${p.intent.plan?.name ?? ''} ${p.intent.duration?.label ?? ''}`.trim() },
    { key: 'total', label: 'Amount', value: (p) => p.total, render: (p) => money(p.total, p.currency) },
    { key: 'status', label: 'Status', value: (p) => p.status, render: (p) => <StatusBadge status={p.status} /> },
    { key: 'reference', label: 'Reference' },
    { key: 'provider_ref', label: 'Transaction', value: (p) => p.provider_ref ?? '', hideByDefault: true },
    { key: 'created_at', label: 'Date', value: (p) => p.created_at, render: (p) => fmtDate(p.created_at) },
    { key: 'act', label: 'Details', render: (p) => <Button variant="ghost" onClick={() => { setAct(null); setOpen(p.id); }}>{p.status === 'awaiting_verification' ? 'Review' : 'Open'}<span className="sr-only"> payment {p.reference}</span></Button> },
  ];
  return (
    <div className="grid gap-3">
      {msg && <Banner kind={msg.kind}>{msg.text}</Banner>}
      <div className="flex flex-wrap items-end gap-3"><SelectField label="Status" value={status} placeholder="All" options={['awaiting_payment', 'awaiting_verification', 'verified', 'failed', 'cancelled', 'refunded'].map((v) => ({ value: v, label: v.replace('_', ' ') }))} onChange={(e) => setStatus(e.target.value)} />
        <Button variant="ghost" onClick={() => csv('payments.csv', rows.map((p) => ({ reference: p.reference, member: p.profiles?.full_name ?? '', plan: p.intent.plan?.name ?? '', duration: p.intent.duration?.label ?? '', status: p.status, total: p.total, received: p.received_amount, currency: p.currency, method: p.provider, transaction: p.provider_ref, created: p.created_at, confirmed: p.verified_at, receipt: p.receipt_no })))}><Download className="h-4 w-4" aria-hidden />Export CSV</Button></div>
      {d.error && <Banner kind="error">{d.error}</Banner>}
      {d.loading && !d.data ? <Skeleton className="h-24" /> : <DataTable rows={rows} cols={cols} rowId={(p) => p.id} label="payments" />}
      <Drawer open={!!cur} onClose={() => { setOpen(null); setAct(null); }} title={cur ? `Payment ${cur.reference}` : 'Payment'}>
        {cur && <div className="grid gap-3 text-sm">
          <p className="font-medium">{cur.profiles?.full_name ?? 'Member'} · {cur.intent.plan?.name} · {cur.intent.duration?.label} · {money(cur.total, cur.currency)}</p>
          <p><StatusBadge status={cur.status} /></p>
          <ul className="grid gap-1 text-[var(--heading)]"><li>Created {fmtDate(cur.created_at)} via {cur.provider}</li>{cur.provider_ref && <li>Transaction number {cur.provider_ref}</li>}{cur.receipt_path ? <li><ReceiptLink path={cur.receipt_path} label="View the member’s receipt" /></li> : cur.status === 'awaiting_verification' && <li className="text-[var(--muted)]">No receipt was attached.</li>}{cur.receipt_no && <li>Receipt {cur.receipt_no}</li>}{cur.payer_note && <li>Member note: “{cur.payer_note}”</li>}{cur.failure_reason && <li>Rejected: {cur.failure_reason}</li>}{cur.received_amount != null && <li>Received {money(cur.received_amount, cur.currency)}</li>}</ul>
          {act?.id === cur.id ? <div className="grid gap-2">
            {act.mode !== 'reject' && <TextField label={act.mode === 'verify' ? 'Amount received' : 'Refund amount'} type="number" min={0} step="0.01" value={act.v} onChange={(e) => setAct({ ...act, v: e.target.value })} />}
            {act.mode !== 'verify' && <TextField label="Reason" value={act.r} onChange={(e) => setAct({ ...act, r: e.target.value })} />}
            <div className="flex gap-2"><Button variant="gold" onClick={() => go(cur)}>Confirm</Button><Button variant="ghost" onClick={() => setAct(null)}>Back</Button></div></div>
            : <div className="flex flex-wrap gap-2">
              {cur.status === 'awaiting_verification' && <><Button variant="gold" onClick={() => setAct({ id: cur.id, mode: 'verify', v: String(cur.total), r: '' })}>Verify</Button><Button variant="ghost" onClick={() => setAct({ id: cur.id, mode: 'reject', v: '', r: '' })}>Reject</Button></>}
              {cur.status === 'verified' && <Button variant="ghost" onClick={() => setAct({ id: cur.id, mode: 'refund', v: String(cur.received_amount ?? ''), r: '' })}>Record refund</Button>}
              {cur.status !== 'awaiting_verification' && cur.status !== 'verified' && <p className="text-[var(--muted)]">No actions available for this status.</p>}</div>}
        </div>}
      </Drawer>
    </div>
  );
}

/* ------------------------------ Members ------------------------------ */
type Mem = { id: string; status: string; source: string; starts_at: string; expires_at: string | null; cancel_requested_at: string | null; note: string | null; snapshot: { plan?: { name: string; code: string }; duration?: { label: string } }; plan_id: string; profiles: { full_name: string } | null };
function Members() {
  const [plan, setPlan] = useState(''); const [status, setStatus] = useState('active'); const [before, setBefore] = useState(''); const [msg, setMsg] = useState<Msg>(null);
  const [ext, setExt] = useState<{ id: string; days: string } | null>(null); const [g, setG] = useState({ q: '', uid: '', name: '', plan: '', dur: '', src: 'complimentary', note: '' });
  const d = useAsync(async () => {
    const [m, p, du] = await Promise.all([supabase.from('memberships').select('id,status,source,starts_at,expires_at,cancel_requested_at,note,snapshot,plan_id,profiles!memberships_user_id_fkey(full_name)').order('created_at', { ascending: false }).limit(500), supabase.from('plans').select('id,name,is_free').order('rank'), supabase.from('plan_durations').select('id,plan_id,label')]);
    return { mems: unwrap(m) as unknown as Mem[], plans: (unwrap(p) as unknown as Plan[]).filter((x) => !x.is_free), durs: unwrap(du) as unknown as Dur[] };
  }, []);
  const people = useAsync(async () => g.q.trim().length < 2 ? [] : unwrap(await supabase.from('profiles').select('id,full_name').ilike('full_name', `%${g.q.trim().replace(/[%,()]/g, ' ')}%`).limit(6)) as { id: string; full_name: string }[], [g.q]);
  async function run(p: PromiseLike<{ error: { message: string } | null }>, ok: string) { const { error } = await p; setMsg(error ? { kind: 'error', text: error.message } : { kind: 'success', text: ok }); await d.reload(); return !error; }
  const rows = (d.data?.mems ?? []).filter((m) => (!plan || m.plan_id === plan) && (!status || m.status === status) && (!before || (m.expires_at != null && m.expires_at.slice(0, 10) <= before)));
  return (
    <div className="grid gap-3">
      {msg && <Banner kind={msg.kind}>{msg.text}</Banner>}
      <GlassCard className="grid gap-2 p-4"><h2 className="font-sans text-sm font-semibold">Grant a complimentary or sponsored membership</h2>
        <div className="flex flex-wrap items-end gap-3"><TextField label="Find member by name" value={g.q} onChange={(e) => setG({ ...g, q: e.target.value, uid: '', name: '' })} className="w-56" />
          <SelectField label="Plan" value={g.plan} placeholder="Choose" options={(d.data?.plans ?? []).map((p) => ({ value: p.id, label: p.name }))} onChange={(e) => setG({ ...g, plan: e.target.value, dur: '' })} />
          <SelectField label="Duration" value={g.dur} placeholder="Choose" options={(d.data?.durs ?? []).filter((x) => x.plan_id === g.plan).map((x) => ({ value: x.id, label: x.label }))} onChange={(e) => setG({ ...g, dur: e.target.value })} />
          <SelectField label="Type" value={g.src} options={[{ value: 'complimentary', label: 'Complimentary' }, { value: 'sponsored', label: 'Sponsored' }]} onChange={(e) => setG({ ...g, src: e.target.value })} />
          <TextField label="Reason (name the sponsor if sponsored)" value={g.note} onChange={(e) => setG({ ...g, note: e.target.value })} className="min-w-[220px] flex-1" /></div>
        {!g.uid && (people.data ?? []).length > 0 && <ul className="flex flex-wrap gap-2">{people.data!.map((u) => <li key={u.id}><button className="rounded-full border border-black/10 px-3 py-1.5 text-sm hover:border-gold" onClick={() => setG({ ...g, uid: u.id, name: u.full_name, q: u.full_name })}>{u.full_name}</button></li>)}</ul>}
        {g.uid && <p className="text-sm">Selected: <strong>{g.name}</strong></p>}
        <div><Button variant="gold" disabled={!g.uid || !g.plan || !g.dur || g.note.trim().length < 3} onClick={async () => { if (await run(supabase.rpc('grant_membership', { u: g.uid, p: g.plan, d: g.dur, src: g.src, p_note: g.note }), 'Membership granted. The member was notified.')) setG({ q: '', uid: '', name: '', plan: '', dur: '', src: 'complimentary', note: '' }); }}>Grant membership</Button></div></GlassCard>
      <div className="flex flex-wrap items-end gap-3"><SelectField label="Plan" value={plan} placeholder="All" options={(d.data?.plans ?? []).map((p) => ({ value: p.id, label: p.name }))} onChange={(e) => setPlan(e.target.value)} />
        <SelectField label="Status" value={status} placeholder="All" options={['active', 'expired', 'cancelled', 'refunded', 'superseded'].map((v) => ({ value: v, label: v }))} onChange={(e) => setStatus(e.target.value)} />
        <TextField label="Expires on or before" type="date" value={before} onChange={(e) => setBefore(e.target.value)} />
        <Button variant="ghost" onClick={() => csv('memberships.csv', rows.map((m) => ({ member: m.profiles?.full_name ?? '', plan: m.snapshot.plan?.name ?? '', duration: m.snapshot.duration?.label ?? '', status: m.status, source: m.source, starts: m.starts_at, expires: m.expires_at, note: m.note })))}><Download className="h-4 w-4" aria-hidden />Export CSV</Button></div>
      {d.error && <Banner kind="error">{d.error}</Banner>}
      {d.loading && !d.data ? <Skeleton className="h-24" /> : rows.length === 0 ? <p className="text-sm text-[var(--muted)]">No memberships match.</p> : rows.map((m) => (
        <GlassCard key={m.id} className="flex flex-wrap items-center gap-3 p-3 text-sm"><div className="grow"><p className="font-medium">{m.profiles?.full_name ?? 'Member'} — {m.snapshot.plan?.name} · {m.snapshot.duration?.label}</p>
          <p className="text-xs text-[var(--muted)]">{m.status} · {m.source} · {fmtDate(m.starts_at)} → {m.expires_at ? fmtDate(m.expires_at) : 'permanent'}{m.cancel_requested_at ? ' · renewal stopped' : ''}{m.note ? ` · ${m.note}` : ''}</p></div>
          {ext?.id === m.id ? <><TextField label="Add days" type="number" min={1} value={ext.days} onChange={(e) => setExt({ id: m.id, days: e.target.value })} className="w-28" /><Button variant="gold" onClick={async () => { if (await run(supabase.rpc('extend_membership', { m: m.id, days: Number(ext.days), p_note: 'Extended by administrator' }), 'Extended.')) setExt(null); }}>Extend</Button></>
            : <>{m.expires_at && (m.status === 'active' || m.status === 'expired') && <Button variant="ghost" onClick={() => setExt({ id: m.id, days: '30' })}>Extend</Button>}
              {m.status === 'active' && <Button variant="ghost" onClick={async () => (await confirmDialog('End this membership now?', { danger: true })) && run(supabase.rpc('end_membership', { m: m.id, p_note: 'Ended by administrator' }), 'Membership ended. Nothing the member saved was deleted.')}>End now</Button>}</>}</GlassCard>))}
    </div>
  );
}

/* ------------------------------ Settings ------------------------------ */
type Prov = { code: string; name: string; kind: string; is_implemented: boolean; is_enabled: boolean; instructions: string };
function Settings() {
  const [msg, setMsg] = useState<Msg>(null);
  const d = useAsync(async () => {
    const [p, s] = await Promise.all([supabase.from('payment_providers').select('*').order('sort_order'), supabase.from('subscription_settings').select('*').maybeSingle()]);
    return { provs: unwrap(p) as unknown as Prov[], set: unwrap(s) as unknown as { reminder_days: number[]; tax_label: string; fair_use_text: string } };
  }, []);
  const [days, setDays] = useState<string | null>(null); const [fair, setFair] = useState<string | null>(null);
  async function run(p: PromiseLike<{ error: { message: string } | null }>) { const { error } = await p; setMsg(error ? { kind: 'error', text: error.message } : { kind: 'success', text: 'Saved.' }); await d.reload(); }
  if (d.loading && !d.data) return <Skeleton className="h-24" />;
  return (
    <div className="grid gap-4">{msg && <Banner kind={msg.kind}>{msg.text}</Banner>}
      <GlassCard className="grid gap-2 p-4"><h2 className="font-sans text-sm font-semibold">Renewal reminders</h2>
        <TextField label="Days before expiry (comma separated; 0 = on expiry)" value={days ?? d.data!.set.reminder_days.join(', ')} onChange={(e) => setDays(e.target.value)} />
        <div><label htmlFor="fu" className="mb-1.5 block text-sm font-medium">Fair-use wording shown to members</label><textarea id="fu" className="field" value={fair ?? d.data!.set.fair_use_text} onChange={(e) => setFair(e.target.value)} /></div>
        <div><Button variant="gold" onClick={() => run(supabase.from('subscription_settings').update({ reminder_days: (days ?? d.data!.set.reminder_days.join(',')).split(',').map((x) => Number(x.trim())).filter((x) => Number.isInteger(x) && x >= 0), fair_use_text: fair ?? d.data!.set.fair_use_text }).eq('id', true))}>Save</Button></div></GlassCard>
      {d.data!.provs.map((p) => <ProviderForm key={p.code} p={p} onSave={(v) => run(supabase.from('payment_providers').update(v).eq('code', p.code))} />)}
      <Banner kind="info">JazzCash, Easypaisa and card payments are listed so they can be added later, but no gateway code exists yet, so they cannot be switched on. Gateway keys must live in server-side environment variables, never in this table.</Banner>
    </div>
  );
}
function ProviderForm({ p, onSave }: { p: Prov; onSave: (v: Partial<Prov>) => void }) {
  const [ins, setIns] = useState(p.instructions); const [en, setEn] = useState(p.is_enabled);
  return <GlassCard className="grid gap-2 p-4"><h2 className="font-sans text-sm font-semibold">{p.name} <span className="text-xs font-normal text-[var(--muted)]">{p.kind}{p.is_implemented ? '' : ' · not implemented'}</span></h2>
    <label className="flex min-h-[44px] items-center gap-2 text-sm"><input type="checkbox" checked={en} disabled={!p.is_implemented} onChange={(e) => setEn(e.target.checked)} />Available to members</label>
    {p.kind === 'manual' && <div><label htmlFor={`pi-${p.code}`} className="mb-1.5 block text-sm font-medium">How to pay (bank name, account title and number, IBAN, wallet number …)</label><textarea id={`pi-${p.code}`} className="field min-h-[110px]" maxLength={3000} value={ins} onChange={(e) => setIns(e.target.value)} /></div>}
    <div><Button variant="gold" disabled={!p.is_implemented} onClick={() => onSave({ is_enabled: en, instructions: ins })}>Save</Button></div></GlassCard>;
}
