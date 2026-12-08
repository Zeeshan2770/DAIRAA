import { confirmDialog } from '@/ui/enterprise';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { CalendarCheck, ExternalLink, Target } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';
import { unwrap, useAsync } from '@/lib/hooks';
import { Banner, Button, EmptyState, GlassCard, Skeleton, TextField, cx } from '@/ui/primitives';
import ReceiptUpload from '@/ui/ReceiptUpload';
import { STATUS_LABEL, SlotPicker, fmtLong, money, statusTone, type BookingStatus } from './common';
import Goals from './Goals';

export type Booking = { id: string; mentor_id: string; participant_id: string; service_id: string; service_title: string; mentor_name: string; participant_name: string; starts_at: string; ends_at: string; status: BookingStatus; price_cents: number; currency: string; payment_receipt_path: string | null; payment_reference: string | null; payment_note: string | null; refund_due: boolean; goal: string | null; questions: string | null; sponsorship_id: string | null };
type Msg = { kind: 'error' | 'success'; text: string } | null;

function ReviewForm({ id, done }: { id: string; done: (m: Msg) => void }) {
  const [r, setR] = useState({ rating: 5, usefulness: 5, communication: 5, punctuality: 5, comment: '', priv: '' });
  const [busy, setBusy] = useState(false);
  const sel = (k: 'rating' | 'usefulness' | 'communication' | 'punctuality', l: string) => (
    <div><label htmlFor={`${id}-${k}`} className="mb-1 block text-xs font-medium">{l}</label>
      <select id={`${id}-${k}`} className="field" value={r[k]} onChange={(e) => setR({ ...r, [k]: +e.target.value })}>{[5, 4, 3, 2, 1].map((n) => <option key={n} value={n}>{n}</option>)}</select></div>);
  return (
    <form className="mt-3 grid gap-3 rounded-xl bg-black/[.03] p-4" onSubmit={async (e) => { e.preventDefault(); setBusy(true);
      const { error } = await supabase.rpc('submit_review', { b: id, p_rating: r.rating, p_usefulness: r.usefulness, p_communication: r.communication, p_punctuality: r.punctuality, p_comment: r.comment || null, p_private: r.priv || null });
      setBusy(false); done(error ? { kind: 'error', text: error.message } : { kind: 'success', text: 'Thanks. Your review will appear after DAIRA checks it.' }); }}>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">{sel('rating', 'Overall')}{sel('usefulness', 'Usefulness')}{sel('communication', 'Communication')}{sel('punctuality', 'Punctuality')}</div>
      <div><label htmlFor={`${id}-c`} className="mb-1 block text-xs font-medium">Public comment (optional)</label><textarea id={`${id}-c`} maxLength={1500} className="field min-h-[70px]" value={r.comment} onChange={(e) => setR({ ...r, comment: e.target.value })} /></div>
      <div><label htmlFor={`${id}-p`} className="mb-1 block text-xs font-medium">Private feedback to DAIRA only (optional)</label><textarea id={`${id}-p`} maxLength={2000} className="field min-h-[60px]" value={r.priv} onChange={(e) => setR({ ...r, priv: e.target.value })} /></div>
      <div><Button loading={busy}>Submit review</Button></div>
    </form>);
}

function Card({ b, mine, instr, act, busy }: { b: Booking; mine: 'participant' | 'mentor'; instr: string; act: (id: string, fn: () => PromiseLike<{ error: { message: string } | null }>, ok: string, open?: boolean) => void; busy: string | null }) {
  const [ref, setRef] = useState(''); const [proof, setProof] = useState<string | null>(null);
  const [link, setLink] = useState('');
  const [open, setOpen] = useState<'resched' | 'review' | null>(null);
  const [slot, setSlot] = useState('');
  const [note, setNote] = useState<Msg>(null);
  const started = new Date(b.starts_at).getTime() <= Date.now();
  const who = mine === 'participant' ? `with ${b.mentor_name || 'your mentor'}` : `with ${b.participant_name || 'participant'}`;
  const live = b.status === 'pending' || b.status === 'awaiting_payment' || b.status === 'payment_verification' || b.status === 'confirmed';
  return (
    <GlassCard className="grid gap-2 p-5">
      <div className="flex flex-wrap items-start justify-between gap-2"><div><h2 className="font-sans text-lg font-semibold leading-snug">{b.service_title}</h2><p className="text-sm text-[var(--muted)]">{who}</p></div>
        <span className={cx('rounded-full px-2.5 py-0.5 text-xs font-semibold', statusTone(b.status))}>{STATUS_LABEL[b.status]}</span></div>
      <p className="text-sm font-medium text-forest">{fmtLong(b.starts_at)}</p>
      <p className="text-xs text-[var(--muted)]">{money(b.price_cents, b.currency)}{b.sponsorship_id ? ' · sponsored' : ''}{b.refund_due ? ' · refund due' : ''}</p>
      {mine === 'mentor' && (b.goal || b.questions) && <div className="rounded-lg bg-black/[.03] p-3 text-sm">{b.goal && <p><strong>Goal:</strong> {b.goal}</p>}{b.questions && <p className="mt-1"><strong>Questions:</strong> {b.questions}</p>}</div>}
      {note && <Banner kind={note.kind}>{note.text}</Banner>}

      {mine === 'participant' && b.status === 'awaiting_payment' && <div className="grid gap-2 rounded-xl bg-gold/15 p-4 text-sm">
        <p><strong>Pay {money(b.price_cents, b.currency)}</strong>, then enter your transaction reference. The time is held for 48 hours.</p>
        <p className="whitespace-pre-line">{instr || 'DAIRA has not published payment details yet. Please contact DAIRA.'}</p>
        {b.payment_note && <p className="text-[#8A2530]">Last check: {b.payment_note}</p>}
        <div className="flex flex-wrap items-end gap-2"><TextField label="Transaction reference" className="min-w-[220px] flex-1" value={ref} onChange={(e) => setRef(e.target.value)} />
          <div className="w-full"><ReceiptUpload folder={b.participant_id} value={proof} onChange={setProof} /></div>
          <Button variant="gold" loading={busy === b.id} disabled={ref.trim().length < 3} onClick={() => act(b.id, async () => supabase.rpc('submit_payment_reference', { b: b.id, ref, p_receipt: proof }), 'Reference sent. DAIRA will verify your payment.')}>Send reference</Button></div></div>}
      {mine === 'participant' && b.status === 'payment_verification' && <p className="text-sm">Reference <strong>{b.payment_reference}</strong> sent{b.payment_receipt_path ? ' with your receipt' : ''}. DAIRA is verifying your payment.</p>}

      {mine === 'mentor' && b.status === 'pending' && <div className="flex gap-2"><Button loading={busy === b.id} onClick={() => act(b.id, async () => supabase.rpc('mentor_respond_booking', { b: b.id, accept: true }), 'Session confirmed.')}>Accept</Button><Button variant="ghost" onClick={() => act(b.id, async () => supabase.rpc('mentor_respond_booking', { b: b.id, accept: false, reason: 'Declined' }), 'Request declined.')}>Decline</Button></div>}
      {mine === 'mentor' && (b.status === 'confirmed' || b.status === 'pending') && <div className="flex flex-wrap items-end gap-2"><TextField label="Meeting link (Teams, Zoom or Meet)" className="min-w-[240px] flex-1" value={link} onChange={(e) => setLink(e.target.value)} placeholder="https://" />
        <Button variant="ghost" disabled={!link.startsWith('https://')} onClick={() => act(b.id, async () => supabase.rpc('set_booking_link', { b: b.id, url: link }), 'Meeting link saved. It is shown to the participant 15 minutes before the start.')}>Save link</Button></div>}
      {mine === 'mentor' && b.status === 'confirmed' && started && <div className="flex gap-2"><Button onClick={() => act(b.id, async () => supabase.rpc('complete_booking', { b: b.id, outcome: 'completed' }), 'Marked completed.')}>Mark completed</Button><Button variant="ghost" onClick={() => act(b.id, async () => supabase.rpc('complete_booking', { b: b.id, outcome: 'no_show' }), 'Marked as no-show.')}>No-show</Button></div>}

      <div className="flex flex-wrap gap-2">
        {b.status === 'confirmed' && <Button variant="gold" loading={busy === b.id} onClick={async () => { const { data, error } = await supabase.rpc('get_booking_join_url', { b: b.id }); if (error) setNote({ kind: 'error', text: error.message }); else window.open(String(data), '_blank', 'noopener,noreferrer'); }}><ExternalLink className="h-4 w-4" aria-hidden />Join session</Button>}
        {live && b.status !== 'payment_verification' && <Button variant="ghost" onClick={() => setOpen(open === 'resched' ? null : 'resched')}>Reschedule</Button>}
        {live && <Button variant="ghost" onClick={async () => { if (await confirmDialog('Cancel this booking?')) act(b.id, async () => supabase.rpc('cancel_booking', { b: b.id, reason: 'Cancelled by ' + mine }), 'Booking cancelled.'); }}>Cancel</Button>}
        {mine === 'participant' && b.status === 'completed' && <Button variant="ghost" onClick={() => setOpen(open === 'review' ? null : 'review')}>Leave a review</Button>}
      </div>
      {open === 'resched' && <div className="grid gap-3 rounded-xl bg-black/[.03] p-4"><SlotPicker mentorId={b.mentor_id} serviceId={b.service_id} value={slot} onChange={setSlot} />
        <div><Button disabled={!slot} loading={busy === b.id} onClick={() => act(b.id, async () => supabase.rpc('reschedule_booking', { b: b.id, new_start: slot }), 'Session rescheduled.')}>Move to this time</Button></div></div>}
      {open === 'review' && <ReviewForm id={b.id} done={(m) => { setNote(m); if (m?.kind === 'success') setOpen(null); }} />}
    </GlassCard>);
}

export default function Bookings() {
  const { profile } = useAuth();
  const isMentor = !!profile?.mentor_approved;
  const [tab, setTab] = useState<'mine' | 'mentor' | 'goals'>('mine');
  const [msg, setMsg] = useState<Msg>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const data = useAsync(async () => {
    const bookings = unwrap(await supabase.from('mentorship_bookings').select('*').order('starts_at', { ascending: false }).limit(200)) as unknown as Booking[];
    const ps = await supabase.from('payment_settings').select('instructions').maybeSingle();
    return { bookings, instr: (ps.data?.instructions as string | undefined) ?? '' };
  }, [profile?.id]);

  async function act(id: string, fn: () => PromiseLike<{ error: { message: string } | null }>, ok: string) {
    setBusy(id); setMsg(null);
    const { error } = await fn(); setBusy(null);
    setMsg(error ? { kind: 'error', text: error.message } : { kind: 'success', text: ok }); await data.reload();
  }
  const all = data.data?.bookings ?? [];
  const mineList = all.filter((b) => b.participant_id === profile?.id);
  const mentorList = all.filter((b) => b.mentor_id === profile?.id);
  const tabs: ['mine' | 'mentor' | 'goals', string][] = [['mine', 'My sessions'], ...(isMentor ? [['mentor', 'Requests & sessions'] as ['mentor', string]] : []), ['goals', 'Goals']];
  const list = tab === 'mine' ? mineList : mentorList;

  return (
    <div className="grid gap-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div><h1 className="text-3xl">Mentoring sessions</h1><p className="text-sm text-[var(--muted)]">Bookings, payments, meeting links and goals in one place.</p></div>
        <Link to="/app/mentors" className="btn-gold">Find a mentor</Link>
      </div>
      <div className="glass-solid flex w-fit max-w-full overflow-x-auto rounded-xl p-1" role="tablist">{tabs.map(([k, l]) => <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className={cx('min-h-[40px] shrink-0 whitespace-nowrap rounded-lg px-4 text-sm font-medium', tab === k && 'bg-forest text-ivory')}>{l}</button>)}</div>
      {msg && <Banner kind={msg.kind}>{msg.text}</Banner>}
      {data.error && <Banner kind="error">{data.error}</Banner>}
      {tab === 'goals' ? <Goals participants={Object.fromEntries(mentorList.map((b) => [b.participant_id, b.participant_name]))} /> :
        data.loading && !data.data ? <Skeleton className="h-40" />
        : list.length === 0 ? <EmptyState icon={<CalendarCheck className="h-5 w-5" />} title={tab === 'mine' ? 'No sessions yet' : 'No requests yet'} body={tab === 'mine' ? 'Pick a mentor and a time that suits you. Free, sponsored and paid sessions are all booked here.' : 'Booking requests from participants will appear here.'} action={tab === 'mine' ? <Link to="/app/mentors" className="btn-gold"><Target className="h-4 w-4" aria-hidden />Find a mentor</Link> : undefined} />
        : <div className="grid gap-3 lg:grid-cols-2">{list.map((b) => <Card key={b.id} b={b} mine={tab === 'mine' ? 'participant' : 'mentor'} instr={data.data?.instr ?? ''} act={act} busy={busy} />)}</div>}
    </div>
  );
}
