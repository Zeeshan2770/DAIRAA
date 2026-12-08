import { confirmDialog } from '@/ui/enterprise';
import { useState } from 'react';
import { Check, Crown, Minus, Printer } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';
import { fmtDate, unwrap, useAsync } from '@/lib/hooks';
import { describeFeature, type FeatureState } from '@/lib/entitlements';
import { Banner, Button, GlassCard, Skeleton, TextField, cx } from '@/ui/primitives';
import ReceiptUpload from '@/ui/ReceiptUpload';

type Msg = { kind: 'error' | 'success'; text: string } | null;
type Mem = { free: boolean; id?: string; plan_name: string; plan_code: string; rank: number; duration_label?: string; source?: string; expires_at?: string | null; cancel_requested_at?: string | null; queued_until?: string | null; queued_plan?: string };
type Opt = { plan_id: string; plan_code: string; plan_name: string; tagline: string | null; rank: number; duration_id: string; duration_label: string; currency: string; subtotal: number; tax: number; total: number; list_price: number; promo: boolean; promo_label: string | null; renewal: boolean; renewal_allowed: boolean; blocked_reason: string | null; assist_pct: number };
type Ent = { key: string; name: string; description: string | null; kind: string; state: FeatureState };
type Pay = { id: string; reference: string; status: string; total: number; currency: string; provider: string; provider_ref: string | null; failure_reason: string | null; created_at: string; receipt_no: string | null; intent: { plan?: { name: string }; duration?: { label: string } } };
type Receipt = Record<string, string | number | null>;
type Prov = { code: string; name: string; instructions: string };
type Matrix = { plans: { id: string; name: string; rank: number }[]; features: { id: string; key: string; name: string; kind: string }[]; ents: { plan_id: string; feature_id: string; enabled: boolean; limit_value: number | null; fair_use_cap: number | null; period: string | null }[] };

const money = (n: number, c: string) => `${c} ${Number(n).toLocaleString(undefined, { maximumFractionDigits: 2 })}`;
const STATUS: Record<string, string> = { awaiting_payment: 'Waiting for your payment', awaiting_verification: 'Payment submitted, being checked', verified: 'Paid', failed: 'Not confirmed', cancelled: 'Cancelled', refunded: 'Refunded' };

export default function Membership() {
  const { profile } = useAuth();
  const [msg, setMsg] = useState<Msg>(null); const [busy, setBusy] = useState<string | null>(null);
  const [orderId, setOrderId] = useState<string | null>(null); const [txn, setTxn] = useState(''); const [note, setNote] = useState(''); const [proof, setProof] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<Receipt | null>(null);

  const d = useAsync(async () => {
    const [m, o, e, p, pv, pl, ft, en] = await Promise.all([
      supabase.rpc('my_membership'), supabase.rpc('purchase_options'), supabase.rpc('my_entitlements'),
      supabase.from('payments').select('id,reference,status,total,currency,provider,provider_ref,failure_reason,created_at,receipt_no,intent').eq('user_id', profile!.id).order('created_at', { ascending: false }),
      supabase.from('payment_providers').select('code,name,instructions').eq('is_enabled', true).order('sort_order'),
      supabase.from('plans').select('id,name,rank').order('rank'), supabase.from('features').select('id,key,name,kind').eq('is_active', true).order('sort_order'),
      supabase.from('plan_entitlements').select('plan_id,feature_id,enabled,limit_value,fair_use_cap,period')]);
    return {
      mem: unwrap(m) as unknown as Mem, opts: unwrap(o) as unknown as Opt[], ents: unwrap(e) as unknown as Ent[], pays: unwrap(p) as unknown as Pay[], provs: unwrap(pv) as unknown as Prov[],
      matrix: { plans: unwrap(pl), features: unwrap(ft), ents: unwrap(en) } as unknown as Matrix };
  }, [profile?.id]);

  async function run(key: string, p: PromiseLike<{ error: { message: string } | null }>, ok?: string) {
    setBusy(key); const { error } = await p; setBusy(null);
    setMsg(error ? { kind: 'error', text: error.message } : ok ? { kind: 'success', text: ok } : null); await d.reload(); return !error;
  }
  async function buy(o: Opt) {
    setBusy(o.duration_id); setMsg(null);
    const { data, error } = await supabase.rpc('start_purchase', { d: o.duration_id, prov: d.data?.provs[0]?.code ?? 'bank_transfer' });
    setBusy(null);
    if (error) setMsg({ kind: 'error', text: error.message }); else { setOrderId(data as string); setTxn(''); setNote(''); await d.reload(); }
  }
  async function showReceipt(id: string) {
    const { data, error } = await supabase.rpc('payment_receipt', { pay: id });
    if (error) setMsg({ kind: 'error', text: error.message }); else setReceipt(data as Receipt);
  }

  if (d.loading && !d.data) return <Skeleton className="h-60" />;
  const data = d.data;
  const mem = data?.mem;
  const open = data?.pays.find((p) => p.id === orderId) ?? null;
  const prov = data?.provs.find((x) => x.code === open?.provider) ?? data?.provs[0];
  const plans = [...new Map((data?.opts ?? []).map((o) => [o.plan_id, o])).values()];

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-5">
      <div><h1 className="text-3xl">Membership</h1><p className="text-sm text-[var(--muted)]">Your plan, what it includes, and how to change it. Nothing renews or charges automatically.</p></div>
      {d.error && <Banner kind="error">{d.error}</Banner>}
      {msg && <Banner kind={msg.kind}>{msg.text}</Banner>}

      {mem && <GlassCard strong className="grid gap-2 p-5">
        <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-forest"><Crown className="h-4 w-4" aria-hidden />Your plan</p>
        <h2 className="text-2xl">{mem.plan_name}</h2>
        <p className="text-sm text-[var(--muted)]">{mem.free ? 'Free, with no expiry.' : <>{mem.duration_label}{mem.source && mem.source !== 'purchase' ? ` · ${mem.source}` : ''} · {mem.expires_at ? `valid until ${fmtDate(mem.expires_at)}` : 'does not expire'}</>}</p>
        {mem.queued_until && <p className="rounded-lg bg-gold/15 p-3 text-sm">Your renewal is already paid{mem.queued_plan ? ` (${mem.queued_plan})` : ''}; it continues until {fmtDate(mem.queued_until)}.</p>}
        {mem.cancel_requested_at && <p className="text-sm">You asked to stop renewing. Your benefits continue until the end date and you will not get renewal reminders.</p>}
        {!mem.free && !mem.cancel_requested_at && mem.expires_at && <div><Button variant="ghost" loading={busy === 'cancel'} onClick={async () => (await confirmDialog('Stop renewal reminders? Your benefits continue until the end date.')) && run('cancel', supabase.rpc('cancel_membership', { m: mem.id }), 'Noted. You will not be reminded to renew.')}>Stop renewal reminders</Button></div>}
      </GlassCard>}

      {open && (open.status === 'awaiting_payment' || open.status === 'failed') && prov && (
        <GlassCard strong className="grid gap-3 p-5" role="region" aria-label="Complete your payment">
          <h2 className="text-xl">Complete your payment</h2>
          <p className="text-sm"><strong>{open.intent.plan?.name}</strong> · {open.intent.duration?.label} · <strong>{money(open.total, open.currency)}</strong></p>
          <p className="text-sm">Your order reference: <span className="font-mono font-semibold">{open.reference}</span></p>
          <div className="whitespace-pre-wrap rounded-lg bg-black/5 p-3 text-sm">{prov.instructions}</div>
          <p className="text-sm">Pay the exact amount, then enter the transaction number from your bank or wallet. Your membership starts only after DAIRA confirms the payment.</p>
          {open.failure_reason && <Banner kind="error">Last attempt not confirmed: {open.failure_reason}</Banner>}
          <form className="grid gap-2" onSubmit={(e) => { e.preventDefault(); void run('proof', supabase.rpc('submit_payment_proof', { pay: open.id, p_ref: txn, p_note: note || null, p_receipt: proof }), 'Thank you. We will check your payment and confirm soon.').then((ok) => { if (ok) { setOrderId(null); setProof(null); } }); }}>
            <TextField label="Transaction number" value={txn} onChange={(e) => setTxn(e.target.value)} maxLength={80} required />
            <TextField label="Note (optional)" value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} />
            <ReceiptUpload folder={profile!.id} value={proof} onChange={setProof} />
            <div className="flex gap-2"><Button type="submit" variant="gold" loading={busy === 'proof'} disabled={txn.trim().length < 4}>I have paid</Button><Button type="button" variant="ghost" onClick={() => setOrderId(null)}>Later</Button></div>
          </form>
        </GlassCard>)}

      <section aria-labelledby="pl"><h2 id="pl" className="mb-2 font-sans text-sm font-semibold uppercase tracking-wide text-[var(--muted)]">Plans</h2>
        {plans.length === 0 ? <GlassCard className="p-5 text-sm text-[var(--muted)]">No paid plans are open for purchase right now.</GlassCard>
          : <div className="grid gap-3 md:grid-cols-3">{plans.map((p) => (
            <GlassCard key={p.plan_id} className={cx('grid content-start gap-2 p-5', mem?.plan_code === p.plan_code && 'ring-2 ring-forest')}>
              <h3 className="font-sans text-lg font-semibold">{p.plan_name}</h3>{p.tagline && <p className="text-sm text-[var(--muted)]">{p.tagline}</p>}
              {data!.opts.filter((o) => o.plan_id === p.plan_id).map((o) => (
                <div key={o.duration_id} className="grid gap-1 rounded-lg bg-black/5 p-3">
                  <p className="text-sm font-medium">{o.duration_label}{(o.promo || o.assist_pct > 0) && o.promo_label ? ` · ${o.promo_label}` : ''}</p>
                  <p className="text-xl font-semibold">{money(o.total, o.currency)}{(o.promo || o.assist_pct > 0) && <span className="ml-2 text-sm font-normal text-[#516177] line-through">{money(o.list_price, o.currency)}</span>}</p>
                  {o.tax > 0 && <p className="text-xs text-[var(--muted)]">includes {money(o.tax, o.currency)} tax</p>}
                  {o.blocked_reason ? <p className="text-xs text-[var(--muted)]">{o.blocked_reason}</p>
                    : <Button variant={o.renewal ? 'ghost' : 'gold'} loading={busy === o.duration_id} onClick={() => buy(o)}>{o.renewal ? 'Renew' : mem && !mem.free ? 'Upgrade' : 'Choose'}</Button>}
                </div>))}
            </GlassCard>))}</div>}
      </section>

      <section aria-labelledby="inc"><h2 id="inc" className="mb-2 font-sans text-sm font-semibold uppercase tracking-wide text-[var(--muted)]">What your plan includes</h2>
        <GlassCard className="p-0"><ul className="divide-y divide-black/10">{(data?.ents ?? []).map((e) => (
          <li key={e.key} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm"><span>{e.name}</span>
            <span className={cx('font-medium', e.state.enabled ? 'text-forest' : 'text-[var(--muted)]')}>{describeFeature({ ...e.state, kind: e.state.kind ?? (e.kind as FeatureState['kind']) })}</span></li>))}</ul></GlassCard></section>

      <section aria-labelledby="cmp" className="min-w-0"><h2 id="cmp" className="mb-2 font-sans text-sm font-semibold uppercase tracking-wide text-[var(--muted)]">Compare plans</h2>
        <div className="glass-solid max-w-full overflow-x-auto rounded-xl" tabIndex={0} role="region" aria-label="Plan comparison table"><table className="w-full table-fixed text-xs sm:text-sm"><caption className="sr-only">Features by plan</caption>
          <thead><tr><th scope="col" className="p-2 sm:p-3 break-words text-left">Feature</th>{data!.matrix.plans.map((p) => <th scope="col" key={p.id} className="p-2 sm:p-3 break-words text-left">{p.name}</th>)}</tr></thead>
          <tbody>{data!.matrix.features.map((f) => <tr key={f.id} className="border-t border-black/10"><th scope="row" className="p-2 sm:p-3 break-words text-left font-normal">{f.name}</th>
            {data!.matrix.plans.map((p) => { const e = data!.matrix.ents.find((x) => x.plan_id === p.id && x.feature_id === f.id);
              const txt = !e || !e.enabled ? null : f.kind === 'boolean' ? 'yes' : e.limit_value == null ? (e.fair_use_cap ? 'Unlimited*' : 'Unlimited') : String(e.limit_value) + (e.period === 'month' ? ' / month' : e.period === 'membership_year' ? ' / year' : '');
              return <td key={p.id} className="p-2 sm:p-3 break-words">{txt === 'yes' ? <><Check className="h-4 w-4 text-forest" aria-hidden /><span className="sr-only">Included</span></> : txt ?? <><Minus className="h-4 w-4 text-[var(--muted)]" aria-hidden /><span className="sr-only">Not included</span></>}</td>; })}</tr>)}</tbody></table></div>
        <p className="mt-2 text-xs text-[var(--muted)]">* Unlimited plans are subject to fair use.</p></section>

      <section aria-labelledby="hist"><h2 id="hist" className="mb-2 font-sans text-sm font-semibold uppercase tracking-wide text-[var(--muted)]">Payment history</h2>
        {(data?.pays.length ?? 0) === 0 ? <p className="text-sm text-[var(--muted)]">No payments yet.</p>
          : <div className="grid gap-2">{data!.pays.map((p) => (
            <GlassCard key={p.id} className="flex flex-wrap items-center gap-3 p-3 text-sm"><div className="grow"><p className="font-medium">{p.intent.plan?.name} · {p.intent.duration?.label} · {money(p.total, p.currency)}</p>
              <p className="text-xs text-[var(--muted)]">{p.reference} · {fmtDate(p.created_at)} · {STATUS[p.status]}{p.failure_reason ? ` (${p.failure_reason})` : ''}</p></div>
              {(p.status === 'awaiting_payment' || p.status === 'failed') && <Button variant="ghost" onClick={() => setOrderId(p.id)}>Pay</Button>}
              {p.status === 'awaiting_payment' && <Button variant="ghost" onClick={() => run('c' + p.id, supabase.rpc('cancel_payment', { pay: p.id }), 'Order cancelled.')}>Cancel</Button>}
              {(p.status === 'verified' || p.status === 'refunded') && <Button variant="ghost" onClick={() => showReceipt(p.id)}>Receipt</Button>}</GlassCard>))}</div>}
      </section>

      {receipt && <GlassCard strong className="grid gap-1 p-5 print:shadow-none" role="region" aria-label="Receipt">
        <h2 className="text-xl">Receipt {receipt.receipt_no}</h2>
        <p className="text-sm">Received from {receipt.name}</p><p className="text-sm">{receipt.plan} · {receipt.duration}</p>
        <p className="text-sm">Order {receipt.reference} · transaction {receipt.provider_ref}</p>
        <p className="text-sm">Subtotal {money(Number(receipt.subtotal), String(receipt.currency))} · tax {money(Number(receipt.tax), String(receipt.currency))} · <strong>total {money(Number(receipt.total), String(receipt.currency))}</strong></p>
        {Number(receipt.refunded) > 0 && <p className="text-sm">Refunded {money(Number(receipt.refunded), String(receipt.currency))}</p>}
        <p className="text-xs text-[var(--muted)]">Confirmed {receipt.paid_on ? fmtDate(String(receipt.paid_on)) : ''}</p>
        <div className="flex gap-2 print:hidden"><Button variant="ghost" onClick={() => window.print()}><Printer className="h-4 w-4" aria-hidden />Print</Button><Button variant="ghost" onClick={() => setReceipt(null)}>Close</Button></div></GlassCard>}
    </div>
  );
}
