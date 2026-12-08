import { confirmDialog } from '@/ui/enterprise';
import { ReceiptLink } from '@/ui/ReceiptUpload';
import { Rich } from '@/ui/RichText';
import { useState } from 'react';
import { supabase } from '@/lib/supabase';
import { fmtDate, unwrap, useAsync } from '@/lib/hooks';
import { Banner, Button, EmptyState, GlassCard, Skeleton, TextField, cx } from '@/ui/primitives';
import { STATUS_LABEL, fmtLong, money, type BookingStatus } from '@/pages/mentors/common';
import { Inbox } from 'lucide-react';

type Msg = { kind: 'error' | 'success'; text: string } | null;
type Sub = 'applications' | 'payments' | 'reviews' | 'reports' | 'sponsorship' | 'settings';
const SUBS: [Sub, string][] = [['applications', 'Applications'], ['payments', 'Payments'], ['reviews', 'Reviews'], ['reports', 'Reports'], ['sponsorship', 'Sponsorship'], ['settings', 'Payment details']];

export default function MentorshipAdmin() {
  const [sub, setSub] = useState<Sub>('applications');
  const [msg, setMsg] = useState<Msg>(null);
  const run = async (p: PromiseLike<{ error: { message: string } | null }>, ok: string, after?: () => Promise<unknown>) => { const { error } = await p; setMsg(error ? { kind: 'error', text: error.message } : { kind: 'success', text: ok }); if (after) await after(); return !error; };
  return (
    <div className="grid gap-4">
      <div className="glass-solid flex w-fit max-w-full overflow-x-auto rounded-xl p-1" role="tablist" aria-label="Mentorship administration">{SUBS.map(([k, l]) => <button key={k} role="tab" aria-selected={sub === k} onClick={() => { setSub(k); setMsg(null); }} className={cx('min-h-[40px] shrink-0 whitespace-nowrap rounded-lg px-4 text-sm font-medium', sub === k && 'bg-forest text-ivory')}>{l}</button>)}</div>
      {msg && <Banner kind={msg.kind}>{msg.text}</Banner>}
      {sub === 'applications' && <Applications run={run} />}
      {sub === 'payments' && <Payments run={run} />}
      {sub === 'reviews' && <Reviews run={run} />}
      {sub === 'reports' && <Reports run={run} />}
      {sub === 'sponsorship' && <Sponsorship run={run} />}
      {sub === 'settings' && <Settings run={run} />}
    </div>);
}
type Run = (p: PromiseLike<{ error: { message: string } | null }>, ok: string, after?: () => Promise<unknown>) => Promise<boolean>;
const Empty = ({ t }: { t: string }) => <EmptyState icon={<Inbox className="h-5 w-5" />} title={t} />;

type App = { id: string; user_id: string; status: string; headline: string; bio: string; expertise: string[]; categories: string[]; languages: string[]; experience: string | null; credentials_text: string | null; submitted_at: string };
function Applications({ run }: { run: Run }) {
  const d = useAsync(async () => {
    const apps = unwrap(await supabase.from('mentor_applications').select('*').order('submitted_at', { ascending: false }).limit(100)) as unknown as App[];
    const ids = [...new Set(apps.map((a) => a.user_id))];
    const ps = ids.length ? unwrap(await supabase.from('profiles').select('id,full_name').in('id', ids)) as { id: string; full_name: string }[] : [];
    const cr = unwrap(await supabase.from('mentor_credentials').select('id,mentor_id,title,issuer,verified').eq('verified', false)) as { id: string; mentor_id: string; title: string; issuer: string | null }[];
    return { apps, names: new Map(ps.map((p) => [p.id, p.full_name])), cr };
  }, []);
  const [text, setText] = useState<Record<string, { msg: string; note: string }>>({});
  const t = (id: string) => text[id] ?? { msg: '', note: '' };
  const decide = (a: App, decision: string) => run(supabase.rpc('review_mentor_application', { app: a.id, decision, message: t(a.id).msg || null, internal_note: t(a.id).note || null }), `Application ${decision.replace('_', ' ')}.`, d.reload);
  if (d.loading && !d.data) return <Skeleton className="h-40" />;
  return (
    <div className="grid gap-3">
      {d.error && <Banner kind="error">{d.error}</Banner>}
      {(d.data?.apps ?? []).length === 0 ? <Empty t="No mentor applications" /> : d.data!.apps.map((a) => (
        <GlassCard key={a.id} className="grid gap-2 p-5">
          <div className="flex flex-wrap items-start justify-between gap-2"><div><h2 className="t-card">{d.data!.names.get(a.user_id) ?? 'Applicant'}</h2><p className="text-sm text-[var(--muted)]">{a.headline} · {fmtDate(a.submitted_at)}</p></div><span className="rounded-full bg-gold/25 px-2.5 py-0.5 text-xs font-semibold">{a.status.replace('_', ' ')}</span></div>
          <Rich text={a.bio} className="text-sm" />
          <p className="text-xs text-[var(--muted)]">{[a.categories.join(', '), a.languages.join(', '), a.expertise.join(', ')].filter(Boolean).join(' · ')}</p>
          {a.experience && <p className="text-sm"><strong>Experience:</strong> {a.experience}</p>}
          {a.credentials_text && <p className="text-sm"><strong>Claimed credentials:</strong> {a.credentials_text}</p>}
          <div className="grid gap-2 md:grid-cols-2"><TextField label="Message to applicant (required for “more information”)" value={t(a.id).msg} onChange={(e) => setText({ ...text, [a.id]: { ...t(a.id), msg: e.target.value } })} /><TextField label="Internal note (staff only)" value={t(a.id).note} onChange={(e) => setText({ ...text, [a.id]: { ...t(a.id), note: e.target.value } })} /></div>
          <div className="flex flex-wrap gap-2">{a.status !== 'approved' && <Button onClick={() => decide(a, 'approved')}>Approve</Button>}<Button variant="ghost" onClick={() => decide(a, 'under_review')}>Mark under review</Button><Button variant="ghost" onClick={() => decide(a, 'info_required')}>Ask for information</Button>
            <Button variant="ghost" onClick={() => decide(a, 'rejected')}>Reject</Button>{a.status === 'approved' && <Button variant="ghost" onClick={async () => { if (await confirmDialog('Suspend this mentor? Future bookings are cancelled.')) void decide(a, 'suspended'); }}>Suspend</Button>}</div>
        </GlassCard>))}
      {(d.data?.cr.length ?? 0) > 0 && <GlassCard className="grid gap-2 p-5"><h2 className="t-card">Credentials waiting for verification</h2>
        {d.data!.cr.map((c) => <div key={c.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-black/[.03] px-3 py-2 text-sm"><span>{c.title}{c.issuer ? `, ${c.issuer}` : ''} <span className="font-medium text-[var(--heading)]">· {d.data!.names.get(c.mentor_id) ?? 'Mentor'}</span></span>
          <Button variant="ghost" onClick={() => run(supabase.rpc('set_credential_verified', { cred: c.id, ok: true }), 'Credential verified. Only do this after checking evidence.', d.reload)}>Mark verified</Button></div>)}
        <p className="text-xs text-[var(--muted)]">Verify only after you have checked the evidence yourself.</p></GlassCard>}
    </div>);
}

type Bk = { id: string; service_title: string; mentor_name: string; participant_name: string; starts_at: string; status: BookingStatus; price_cents: number; currency: string; payment_reference: string | null; payment_receipt_path: string | null; refund_due: boolean };
function Payments({ run }: { run: Run }) {
  const d = useAsync(async () => unwrap(await supabase.from('mentorship_bookings').select('id,service_title,mentor_name,participant_name,starts_at,status,price_cents,currency,payment_reference,payment_receipt_path,refund_due').or('status.eq.payment_verification,refund_due.eq.true,status.eq.awaiting_payment').order('starts_at')) as unknown as Bk[], []);
  const [note, setNote] = useState<Record<string, string>>({});
  if (d.loading && !d.data) return <Skeleton className="h-40" />;
  return <div className="grid gap-3">{d.error && <Banner kind="error">{d.error}</Banner>}
    <Banner kind="info">DAIRA does not process payments. Check the transaction reference against your bank or wallet statement before verifying.</Banner>
    {(d.data ?? []).length === 0 ? <Empty t="Nothing waiting on payments" /> : d.data!.map((b) => (
      <GlassCard key={b.id} className="grid gap-2 p-5"><div className="flex flex-wrap justify-between gap-2"><div><h2 className="t-card">{b.service_title}</h2><p className="text-sm text-[var(--muted)]">{b.participant_name} → {b.mentor_name} · {fmtLong(b.starts_at)}</p></div><p className="font-semibold">{money(b.price_cents, b.currency)}</p></div>
        <p className="text-sm">{STATUS_LABEL[b.status]}{b.payment_reference && <> · reference <strong>{b.payment_reference}</strong></>}{b.refund_due && ' · refund due'}</p>
        {b.payment_receipt_path && <div><ReceiptLink path={b.payment_receipt_path} label="View the participant’s receipt" /></div>}
        {b.status === 'payment_verification' && <div className="flex flex-wrap items-end gap-2"><TextField label="Note" className="min-w-[220px] flex-1" value={note[b.id] ?? ''} onChange={(e) => setNote({ ...note, [b.id]: e.target.value })} /><Button onClick={() => run(supabase.rpc('verify_booking_payment', { b: b.id, ok: true, note: note[b.id] || null }), 'Payment verified and session confirmed.', d.reload)}>Payment received</Button><Button variant="ghost" onClick={() => run(supabase.rpc('verify_booking_payment', { b: b.id, ok: false, note: note[b.id] || 'Payment not found' }), 'Participant told the payment was not found.', d.reload)}>Not found</Button></div>}
        {b.status === 'cancelled' && b.refund_due && <div><Button variant="ghost" onClick={async () => { if (await confirmDialog('Record that you refunded this person outside DAIRA?')) void run(supabase.rpc('refund_booking', { b: b.id }), 'Refund recorded.', d.reload); }}>I have refunded this person</Button></div>}
      </GlassCard>))}</div>;
}

type Rv = { id: string; rating: number; comment: string | null; status: string; mentor_id: string; created_at: string };
function Reviews({ run }: { run: Run }) {
  const d = useAsync(async () => {
    const rv = unwrap(await supabase.from('mentorship_reviews').select('id,rating,comment,status,mentor_id,created_at').eq('status', 'pending').order('created_at')) as unknown as Rv[];
    const pf = unwrap(await supabase.from('review_private_feedback').select('review_id,body')) as { review_id: string; body: string }[];
    return { rv, pf: new Map(pf.map((p) => [p.review_id, p.body])) };
  }, []);
  if (d.loading && !d.data) return <Skeleton className="h-32" />;
  return <div className="grid gap-3">{d.error && <Banner kind="error">{d.error}</Banner>}{(d.data?.rv ?? []).length === 0 ? <Empty t="No reviews waiting" /> : d.data!.rv.map((r) => (
    <GlassCard key={r.id} className="grid gap-2 p-5"><p className="font-medium">{r.rating} / 5 <span className="text-sm font-normal text-[var(--muted)]">· {fmtDate(r.created_at)}</span></p>{r.comment ? <p className="text-sm">{r.comment}</p> : <p className="text-sm text-[var(--muted)]">No public comment.</p>}
      {d.data!.pf.get(r.id) && <p className="rounded-lg bg-gold/15 p-3 text-sm"><strong>Private feedback:</strong> {d.data!.pf.get(r.id)}</p>}
      <div className="flex gap-2"><Button onClick={() => run(supabase.rpc('moderate_review', { r: r.id, publish: true }), 'Review published.', d.reload)}>Publish</Button><Button variant="ghost" onClick={() => run(supabase.rpc('moderate_review', { r: r.id, publish: false }), 'Review rejected.', d.reload)}>Reject</Button></div>
      <p className="text-xs text-[var(--muted)]">Reject reviews that are abusive, fraudulent or identify a private person.</p></GlassCard>))}</div>;
}

type Rp = { id: string; mentor_id: string; reason: string; status: string; created_at: string };
function Reports({ run }: { run: Run }) {
  const d = useAsync(async () => {
    const rp = unwrap(await supabase.from('mentor_reports').select('id,mentor_id,reason,status,created_at').in('status', ['open', 'reviewing']).order('created_at')) as unknown as Rp[];
    const ids = [...new Set(rp.map((r) => r.mentor_id))]; const ps = ids.length ? unwrap(await supabase.from('profiles').select('id,full_name').in('id', ids)) as { id: string; full_name: string }[] : [];
    return { rp, names: new Map(ps.map((p) => [p.id, p.full_name])) };
  }, []);
  const [note, setNote] = useState<Record<string, string>>({});
  if (d.loading && !d.data) return <Skeleton className="h-32" />;
  return <div className="grid gap-3">{d.error && <Banner kind="error">{d.error}</Banner>}{(d.data?.rp ?? []).length === 0 ? <Empty t="No open reports" /> : d.data!.rp.map((r) => (
    <GlassCard key={r.id} className="grid gap-2 p-5"><p className="text-sm font-medium">About {d.data!.names.get(r.mentor_id) ?? 'a mentor'} · {fmtDate(r.created_at)} · {r.status}</p><p className="whitespace-pre-line text-sm">{r.reason}</p>
      <TextField label="Resolution note" value={note[r.id] ?? ''} onChange={(e) => setNote({ ...note, [r.id]: e.target.value })} />
      <div className="flex flex-wrap gap-2"><Button variant="ghost" onClick={() => run(supabase.rpc('resolve_mentor_report', { r: r.id, new_status: 'reviewing', note: note[r.id] || null }), 'Marked as reviewing.', d.reload)}>Reviewing</Button><Button variant="ghost" onClick={() => run(supabase.rpc('resolve_mentor_report', { r: r.id, new_status: 'dismissed', note: note[r.id] || null }), 'Dismissed.', d.reload)}>Dismiss</Button><Button onClick={() => run(supabase.rpc('resolve_mentor_report', { r: r.id, new_status: 'resolved', note: note[r.id] || null }), 'Resolved.', d.reload)}>Resolve</Button>
        <Button variant="ghost" onClick={async () => { if (await confirmDialog('Resolve and suspend this mentor? They disappear from listings.')) void run(supabase.rpc('resolve_mentor_report', { r: r.id, new_status: 'resolved', note: note[r.id] || null, suspend: true }), 'Resolved and mentor suspended.', d.reload); }}>Resolve and suspend mentor</Button></div></GlassCard>))}</div>;
}

type Sp = { id: string; name: string; source: string; category: string | null; sessions_total: number; sessions_used: number; is_active: boolean };
function Sponsorship({ run }: { run: Run }) {
  const d = useAsync(async () => unwrap(await supabase.from('sponsorships').select('*').order('created_at', { ascending: false })) as unknown as Sp[], []);
  const [f, setF] = useState({ name: '', source: '', category: '', total: '5' });
  const [em, setEm] = useState<Record<string, string>>({});
  if (d.loading && !d.data) return <Skeleton className="h-32" />;
  return <div className="grid gap-4 lg:grid-cols-[340px_1fr]"><GlassCard strong className="h-fit p-5"><form className="grid gap-3" onSubmit={async (e) => { e.preventDefault(); const { data: u } = await supabase.auth.getUser(); if (await run(supabase.from('sponsorships').insert({ name: f.name.trim(), source: f.source.trim(), category: f.category.trim() || null, sessions_total: Number(f.total), created_by: u.user?.id }), 'Sponsorship created.', d.reload)) setF({ name: '', source: '', category: '', total: '5' }); }}>
    <h2 className="t-label text-[var(--muted)] ">New sponsorship</h2><TextField label="Name" required value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /><TextField label="Who pays (donor / organisation)" required value={f.source} onChange={(e) => setF({ ...f, source: e.target.value })} /><TextField label="Only for category (optional)" value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })} /><TextField label="Number of sessions" type="number" min={1} value={f.total} onChange={(e) => setF({ ...f, total: e.target.value })} /><Button>Create</Button></form></GlassCard>
    <div className="grid content-start gap-3">{d.error && <Banner kind="error">{d.error}</Banner>}{(d.data ?? []).length === 0 ? <Empty t="No sponsorships" /> : d.data!.map((s) => (
      <GlassCard key={s.id} className="grid gap-2 p-5"><div className="flex flex-wrap justify-between gap-2"><div><h2 className="t-card">{s.name}</h2><p className="text-xs text-[var(--muted)]">{s.source}{s.category ? ` · ${s.category} only` : ''}</p></div><p className="text-sm font-medium">{s.sessions_used} / {s.sessions_total} used</p></div>
        <div className="flex flex-wrap items-end gap-2"><TextField label="Add participant by exact email" className="min-w-[240px] flex-1" value={em[s.id] ?? ''} onChange={(e) => setEm({ ...em, [s.id]: e.target.value })} /><Button variant="ghost" onClick={async () => { if (await run(supabase.rpc('add_sponsored_participant', { sp: s.id, p_email: em[s.id] ?? '' }), 'Participant approved and notified.')) setEm({ ...em, [s.id]: '' }); }}>Add</Button>
          <Button variant="ghost" onClick={() => run(supabase.from('sponsorships').update({ is_active: !s.is_active }).eq('id', s.id), s.is_active ? 'Sponsorship paused.' : 'Sponsorship resumed.', d.reload)}>{s.is_active ? 'Pause' : 'Resume'}</Button></div></GlassCard>))}</div></div>;
}

function Settings({ run }: { run: Run }) {
  const d = useAsync(async () => (unwrap(await supabase.from('payment_settings').select('instructions').maybeSingle()) as { instructions: string } | null)?.instructions ?? '', []);
  const [v, setV] = useState<string | null>(null);
  if (d.loading && d.data === null) return <Skeleton className="h-32" />;
  const val = v ?? d.data ?? '';
  return <GlassCard strong className="grid max-w-2xl gap-3 p-5"><label htmlFor="pi" className="text-sm font-medium">How people should pay (shown on bookings that need payment)</label>
    <textarea id="pi" className="field min-h-[140px]" value={val} onChange={(e) => setV(e.target.value)} placeholder={'Bank: …\nAccount title: …\nIBAN: …\nJazzCash / Easypaisa: …\nAlways include your booking reference.'} />
    <div><Button onClick={async () => { const { data: u } = await supabase.auth.getUser(); if (await run(supabase.from('payment_settings').update({ instructions: val, updated_by: u.user?.id, updated_at: new Date().toISOString() }).eq('id', true), 'Payment details saved.', d.reload)) setV(null); }}>Save</Button></div></GlassCard>;
}
