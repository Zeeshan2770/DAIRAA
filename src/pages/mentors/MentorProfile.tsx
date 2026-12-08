import { useState } from 'react';
import { Rich } from '@/ui/RichText';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { BadgeCheck, Flag, Star } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { fmtDate, unwrap, useAsync } from '@/lib/hooks';
import { Banner, Button, EmptyState, GlassCard, SelectField, Skeleton } from '@/ui/primitives';
import { FORMATS, SlotPicker, money } from './common';
import type { MentorRow } from './Mentors';
import { PhotoAvatar } from '@/dashboards/ui';
import { SocialLinks } from '@/pages/members/MemberCard';

type Service = { id: string; title: string; category: string; description: string | null; limitations: string; duration_min: number; format: string; price_cents: number; currency: string };
type Cred = { id: string; title: string; issuer: string | null };
type Review = { id: string; rating: number; comment: string | null; created_at: string };
type Sponsor = { id: string; name: string; category: string | null; sessions_total: number; sessions_used: number; is_active: boolean };

export default function MentorProfile() {
  const { id } = useParams();
  const nav = useNavigate();
  const [svcId, setSvcId] = useState('');
  const [slot, setSlot] = useState('');
  const [goal, setGoal] = useState('');
  const [questions, setQuestions] = useState('');
  const [sponsor, setSponsor] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ kind: 'error' | 'success'; text: string } | null>(null);
  const [report, setReport] = useState<string | null>(null);

  const data = useAsync(async () => {
    const mentor = unwrap(await supabase.from('mentor_public').select('*').eq('id', id!).maybeSingle()) as unknown as MentorRow | null;
    if (!mentor) return null;
    const [services, creds, reviews, sponsors] = await Promise.all([
      supabase.from('mentor_services').select('*').eq('mentor_id', id!).eq('is_active', true).order('price_cents'),
      supabase.from('mentor_credentials').select('id,title,issuer').eq('mentor_id', id!).eq('verified', true),
      supabase.from('mentorship_reviews').select('id,rating,comment,created_at').eq('mentor_id', id!).eq('status', 'published').order('created_at', { ascending: false }).limit(20),
      supabase.from('sponsorships').select('id,name,category,sessions_total,sessions_used,is_active'),
    ]);
    return { mentor, services: unwrap(services) as unknown as Service[], creds: unwrap(creds) as unknown as Cred[], reviews: unwrap(reviews) as unknown as Review[], sponsors: unwrap(sponsors) as unknown as Sponsor[] };
  }, [id]);

  if (data.loading && !data.data) return <Skeleton className="h-96" />;
  if (data.error) return <Banner kind="error">{data.error}</Banner>;
  if (!data.data) return <EmptyState icon={<Flag className="h-5 w-5" />} title="Mentor not found" body="This mentor is not available for booking." action={<Link to="/app/mentors" className="btn-ghost">Back to mentors</Link>} />;
  const { mentor: m, services, creds, reviews, sponsors } = data.data;
  const svc = services.find((s) => s.id === svcId);
  const usable = sponsors.filter((s) => s.is_active && s.sessions_used < s.sessions_total && (!svc || !s.category || s.category.toLowerCase() === svc.category.toLowerCase()));

  async function book() {
    if (!svc || !slot) return;
    setBusy(true); setMsg(null);
    const { error } = await supabase.rpc('request_booking', { p_service: svc.id, p_start: slot, p_goal: goal.trim() || null, p_questions: questions.trim() || null, p_sponsorship: sponsor || null });
    setBusy(false);
    if (error) { setMsg({ kind: 'error', text: error.message }); setSlot(''); return; }
    nav('/app/bookings');
  }
  async function sendReport(reason: string) {
    const { error } = await supabase.rpc('report_mentor', { m: m.id, bk: null, p_reason: reason });
    setMsg(error ? { kind: 'error', text: error.message } : { kind: 'success', text: 'Thank you. DAIRA staff will review your report.' }); setReport(null);
  }

  return (
    <div className="grid gap-5 lg:grid-cols-[1fr_380px]">
      <div className="grid content-start gap-5">
        <Link to="/app/mentors" className="text-sm font-medium text-forest hover:underline">← All mentors</Link>
        <GlassCard strong className="grid gap-3 p-6">
          <div className="flex items-start gap-4"><PhotoAvatar name={m.full_name} path={m.avatar_path} fallback={m.avatar_url} size={80} />
            <div><h1 className="text-3xl">{m.full_name}</h1><p className="text-[var(--muted)]">{m.headline}</p></div></div>
          <Rich text={m.bio} className="text-sm leading-relaxed" />
          <SocialLinks links={m.links ?? []} />
          {m.approach && <p className="text-sm"><strong>Approach:</strong> {m.approach}</p>}
          <p className="text-xs text-[var(--muted)]">{[m.languages.join(', '), m.formats.map((f) => FORMATS[f]).join(', '), m.country].filter(Boolean).join(' · ')}</p>
          {creds.length > 0 && <div><h2 className="mb-1 font-sans text-sm font-semibold">Verified credentials</h2><ul className="grid gap-1">{creds.map((c) => <li key={c.id} className="flex items-center gap-2 text-sm"><BadgeCheck className="h-4 w-4 text-forest" aria-hidden />{c.title}{c.issuer ? `, ${c.issuer}` : ''}</li>)}</ul></div>}
        </GlassCard>
        <GlassCard className="p-5">
          <h2 className="mb-3 font-sans text-lg font-semibold">Reviews {m.rating != null && <span className="text-sm font-normal text-[var(--muted)]">· {m.rating} / 5 from {m.review_count}</span>}</h2>
          {reviews.length === 0 ? <p className="text-sm text-[var(--muted)]">No published reviews yet. Reviews come only from people who completed a session, and are moderated.</p>
            : <ul className="grid gap-3">{reviews.map((r) => <li key={r.id} className="rounded-xl bg-black/[.03] p-3 text-sm"><p className="flex items-center gap-1 font-medium"><Star className="h-3.5 w-3.5" aria-hidden />{r.rating} / 5 <span className="font-normal text-[var(--muted)]">· {fmtDate(r.created_at)}</span></p>{r.comment && <p className="mt-1">{r.comment}</p>}</li>)}</ul>}
        </GlassCard>
        <div>{report === null ? <Button variant="ghost" onClick={() => setReport('')}><Flag className="h-4 w-4" aria-hidden />Report this mentor</Button>
          : <GlassCard className="grid gap-2 p-4"><label htmlFor="rep" className="text-sm font-medium">What happened? (visible to DAIRA staff only)</label><textarea id="rep" className="field min-h-[90px]" value={report} onChange={(e) => setReport(e.target.value)} />
            <div className="flex gap-2"><Button disabled={report.trim().length < 10} onClick={() => sendReport(report.trim())}>Send report</Button><Button variant="ghost" onClick={() => setReport(null)}>Cancel</Button></div>
            <p className="text-xs text-[var(--muted)]">You can report a mentor once you have booked a session with them. In an emergency contact local emergency services.</p></GlassCard>}</div>
      </div>

      <GlassCard strong className="grid h-fit content-start gap-4 p-5 lg:sticky lg:top-24">
        <h2 className="font-sans text-lg font-semibold">Book a session</h2>
        {msg && <Banner kind={msg.kind}>{msg.text}</Banner>}
        {services.length === 0 ? <p className="text-sm text-[var(--muted)]">This mentor has no sessions open for booking.</p> : <>
          <fieldset className="grid gap-2"><legend className="sr-only">Choose a service</legend>
            {services.map((s) => (
              <label key={s.id} className={`cursor-pointer rounded-xl border p-3 text-sm ${svcId === s.id ? 'border-forest bg-forest/5' : 'border-[var(--glass-border)]'}`}>
                <input type="radio" name="svc" className="sr-only" checked={svcId === s.id} onChange={() => { setSvcId(s.id); setSlot(''); setSponsor(''); }} />
                <span className="flex justify-between gap-2 font-semibold"><span>{s.title}</span><span>{money(s.price_cents, s.currency)}</span></span>
                <span className="block text-xs text-[var(--muted)]">{s.duration_min} min · {FORMATS[s.format]} · {s.category}</span>
                {s.description && <span className="mt-1 block text-xs">{s.description}</span>}
                <span className="mt-1 block text-xs text-[var(--muted)]"><strong>Not included:</strong> {s.limitations}</span>
              </label>))}
          </fieldset>
          {svc && <SlotPicker mentorId={m.id} serviceId={svc.id} mentorTz={m.timezone} value={slot} onChange={setSlot} />}
          {svc && slot && <>
            <div><label htmlFor="goal" className="mb-1 block text-sm font-medium">Your main goal (optional)</label><textarea id="goal" maxLength={1000} className="field min-h-[70px]" value={goal} onChange={(e) => setGoal(e.target.value)} /></div>
            <div><label htmlFor="qs" className="mb-1 block text-sm font-medium">Questions to discuss (optional)</label><textarea id="qs" maxLength={2000} className="field min-h-[70px]" value={questions} onChange={(e) => setQuestions(e.target.value)} />
              <p className="mt-1 text-xs text-[var(--muted)]">Only you and this mentor can read this. Please do not share passwords or ID numbers.</p></div>
            {svc.price_cents > 0 && usable.length > 0 && <SelectField label="Use a sponsorship (no charge)" value={sponsor} onChange={(e) => setSponsor(e.target.value)} placeholder="Pay normally" options={usable.map((s) => ({ value: s.id, label: `${s.name} (${s.sessions_total - s.sessions_used} left)` }))} />}
            <p className="rounded-lg bg-gold/15 p-3 text-xs">{svc.price_cents === 0 || sponsor ? 'No payment is needed. The mentor will confirm your request.' : `This session costs ${money(svc.price_cents, svc.currency)}. After you book, the time is held for 48 hours while you pay and enter your payment reference; DAIRA verifies it by hand.`}</p>
            <Button variant="gold" loading={busy} onClick={book}>{svc.price_cents === 0 || sponsor ? 'Request this session' : 'Book and pay'}</Button>
          </>}</>}
      </GlassCard>
    </div>
  );
}
