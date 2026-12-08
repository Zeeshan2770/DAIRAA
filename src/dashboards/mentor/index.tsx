import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { CalendarCheck, CheckCircle2, Circle, Clock3, UserCog } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';
import { unwrap, useAsync } from '@/lib/hooks';
import { confirmDialog } from '@/ui/enterprise';
import { Banner, Button, Skeleton } from '@/ui/primitives';
import { ActivityTimeline, Avatar, MyAvatar, BookingStatus, GlassPanel, PageIntro, ProgressRing, SectionHead, StatTile, StatusBadge, TextEmpty } from '../ui';
import { NotificationPreview } from '../student/modules';

type Booking = { id: string; participant_id: string; participant_name: string; service_title: string; starts_at: string; ends_at: string; status: string; goal: string | null; questions: string | null; created_at: string };
type MProfile = { headline: string; bio: string; expertise: string[]; categories: string[]; languages: string[]; formats: string[]; approach: string | null; is_visible: boolean } | null;
const when = (iso: string) => new Date(iso).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });

export default function MentorDashboard() {
  const { profile } = useAuth(); const me = profile!; const id = me.id;
  const [note, setNote] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);
  const [busy, setBusy] = useState('');
  const d = useAsync(async () => {
    const [b, mp, hours, services, app, reviews, hist] = await Promise.all([
      supabase.from('mentorship_bookings').select('id,participant_id,participant_name,service_title,starts_at,ends_at,status,goal,questions,created_at').eq('mentor_id', id).order('starts_at', { ascending: false }).limit(300),
      supabase.from('mentor_profiles').select('headline,bio,expertise,categories,languages,formats,approach,is_visible').eq('user_id', id).maybeSingle(),
      supabase.from('mentor_availability').select('id', { count: 'exact', head: true }).eq('mentor_id', id),
      supabase.from('mentor_services').select('id', { count: 'exact', head: true }).eq('mentor_id', id).eq('is_active', true),
      supabase.from('mentor_applications').select('status').eq('user_id', id).order('submitted_at', { ascending: false }).limit(1),
      supabase.from('mentorship_reviews').select('id', { count: 'exact', head: true }).eq('mentor_id', id).eq('status', 'published'),
      supabase.from('booking_history').select('id,to_status,at,mentorship_bookings(participant_name,service_title)').order('at', { ascending: false }).limit(8),
    ]);
    return {
      b: unwrap(b) as unknown as Booking[], mp: (mp.data ?? null) as MProfile, hours: hours.error ? null : hours.count ?? 0, services: services.error ? null : services.count ?? 0,
      app: (app.data?.[0]?.status as string | undefined) ?? null, reviews: reviews.error ? null : reviews.count ?? 0,
      hist: (hist.data ?? []) as unknown as { id: number; to_status: string; at: string; mentorship_bookings: { participant_name: string; service_title: string } | null }[],
    };
  }, [id]);

  async function respond(b: Booking, accept: boolean) {
    const ok = await confirmDialog(accept ? `Accept this session with ${b.participant_name || 'this student'}?` : `Decline this request from ${b.participant_name || 'this student'}? They will be told it was declined.`, { title: accept ? 'Accept request' : 'Decline request', confirmLabel: accept ? 'Accept' : 'Decline', cancelLabel: 'Back', danger: !accept });
    if (!ok) return;
    setBusy(b.id); setNote(null);
    const { error } = await supabase.rpc('mentor_respond_booking', accept ? { b: b.id, accept: true } : { b: b.id, accept: false, reason: 'Declined' });
    setBusy('');
    if (error) setNote({ kind: 'error', text: error.message }); else { setNote({ kind: 'success', text: accept ? 'Session confirmed.' : 'Request declined.' }); void d.reload(); }
  }

  const x = d.data;
  if (!x) return <div className="grid gap-4">{d.error ? <Banner kind="error">{d.error} <button className="font-semibold underline" onClick={d.reload}>Retry</button></Banner> : <><Skeleton className="h-40" /><Skeleton className="h-64" /></>}</div>;

  const now = Date.now();
  const pending = x.b.filter((s) => s.status === 'pending').sort((a, c) => a.starts_at.localeCompare(c.starts_at));
  const upcoming = x.b.filter((s) => s.status === 'confirmed' && new Date(s.ends_at).getTime() >= now).sort((a, c) => a.starts_at.localeCompare(c.starts_at));
  const completed = x.b.filter((s) => s.status === 'completed');
  const circle = new Map<string, { name: string; sessions: number; last: string; next: string | null }>();
  for (const s of x.b.filter((s) => s.status === 'confirmed' || s.status === 'completed')) {
    const c = circle.get(s.participant_id) ?? { name: s.participant_name, sessions: 0, last: '', next: null };
    c.sessions += s.status === 'completed' ? 1 : 0;
    if (s.status === 'completed' && s.starts_at > c.last) c.last = s.starts_at;
    if (s.status === 'confirmed' && new Date(s.ends_at).getTime() >= now && (!c.next || s.starts_at < c.next)) c.next = s.starts_at;
    circle.set(s.participant_id, c);
  }
  const hoursDone = Math.round(completed.reduce((a, s) => a + (new Date(s.ends_at).getTime() - new Date(s.starts_at).getTime()), 0) / 360000) / 10;

  const m = x.mp;
  const checks: [string, boolean, string][] = [
    ['A profile photo', !!(me.avatar_path || me.avatar_url), '/app/profile'], ['Headline', !!m?.headline, '/app/mentoring?tab=profile'], ['About you', !!m?.bio, '/app/mentoring?tab=profile'], ['Areas of expertise', !!m?.expertise.length, '/app/mentoring?tab=profile'],
    ['Mentoring categories', !!m?.categories.length, '/app/mentoring?tab=profile'], ['Session formats', !!m?.formats.length, '/app/mentoring?tab=profile'],
    ['Weekly availability', (x.hours ?? 0) > 0, '/app/mentoring?tab=availability'], ['An active service', (x.services ?? 0) > 0, '/app/mentoring?tab=services'],
  ];
  const pct = Math.round((checks.filter(([, ok]) => ok).length / checks.length) * 100);
  const missing = checks.filter(([, ok]) => !ok);
  const visible = !!m?.is_visible && me.mentor_approved;

  return (
    <div className="grid gap-5">
      <PageIntro eyebrow={new Intl.DateTimeFormat(undefined, { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date())} title={`Welcome back, ${me.full_name.split(' ')[0] || 'mentor'}.`}
        lead="Your experience can help someone discover a clearer path forward."
        actions={<><Link to="/app/bookings" className="btn-primary"><CalendarCheck className="h-4 w-4" aria-hidden />Review requests{pending.length ? ` (${pending.length})` : ''}</Link><Link to="/app/mentoring?tab=availability" className="btn-ghost"><Clock3 className="h-4 w-4" aria-hidden />Manage availability</Link><Link to="/app/mentoring?tab=profile" className="btn-ghost"><UserCog className="h-4 w-4" aria-hidden />Edit my profile</Link></>}>
        <div className="mt-5 flex flex-wrap items-center gap-3">
          <MyAvatar size={40} />
          <StatusBadge tone={me.mentor_approved ? 'success' : 'warning'}>{me.mentor_approved ? 'Approved mentor' : x.app ? `Application: ${x.app.replace(/_/g, ' ')}` : 'Not approved yet'}</StatusBadge>
          <StatusBadge tone={visible ? 'success' : 'neutral'}>{visible ? 'Visible to students' : 'Not visible to students'}</StatusBadge>
        </div>
      </PageIntro>

      {note && <Banner kind={note.kind}>{note.text}</Banner>}
      {!me.mentor_approved && <Banner kind="info">Students can see and book you once your mentor application is approved{x.app ? ` (currently ${x.app.replace(/_/g, ' ')})` : ''}.</Banner>}

      <section aria-label="Overview" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile label="Needs your answer" value={pending.length} to="/app/bookings" attention />
        <StatTile label="Upcoming sessions" value={upcoming.length} to="/app/bookings" />
        <StatTile label="Students in your circle" value={circle.size} hint="Confirmed or completed" />
        <StatTile label="Completed sessions" value={completed.length} hint={completed.length ? `${hoursDone} h scheduled` : undefined} />
      </section>

      <div className="grid gap-5 lg:grid-cols-5">
        <GlassPanel surface="solid" aria-labelledby="req-h" className="lg:col-span-3">
          <SectionHead id="req-h" eyebrow="Requests" title="Students reaching out." to="/app/bookings" linkLabel="Open all" />
          {!pending.length ? <TextEmpty>No requests are waiting. New session requests appear here and in your notifications.</TextEmpty> : (
            <ul className="grid gap-3">
              {pending.slice(0, 4).map((s) => (
                <li key={s.id} className="rounded-xl border border-[var(--glass-border)] p-4">
                  <div className="flex flex-wrap items-start justify-between gap-2"><div><p className="font-semibold text-[var(--heading)]">{s.participant_name || 'A student'}</p><p className="text-sm text-[var(--muted)]">{s.service_title} · {when(s.starts_at)}</p></div><BookingStatus status={s.status} mentorView /></div>
                  {(s.goal || s.questions) && <div className="mt-2 rounded-lg bg-[var(--bg-2)] p-3 text-sm text-[var(--fg)]">{s.goal && <p className="line-clamp-2"><strong>Goal:</strong> {s.goal}</p>}{s.questions && <p className="mt-1 line-clamp-2"><strong>Questions:</strong> {s.questions}</p>}</div>}
                  <p className="mt-1 text-xs text-[var(--muted)]">{s.created_at ? `Requested ${new Date(s.created_at).toLocaleDateString([], { dateStyle: 'medium' })}. ` : ''}You see only what the student chose to share for this session.</p>
                  <div className="mt-3 flex flex-wrap gap-2"><Button loading={busy === s.id} onClick={() => void respond(s, true)}>Accept</Button><Button variant="ghost" disabled={busy === s.id} onClick={() => void respond(s, false)}>Decline</Button><Link to="/app/bookings" className="btn-ghost">View request</Link></div>
                </li>))}
            </ul>)}
        </GlassPanel>

        <GlassPanel surface="solid" aria-labelledby="up-h" className="lg:col-span-2">
          <SectionHead id="up-h" eyebrow="Schedule" title="Upcoming sessions" to="/app/bookings" linkLabel="All sessions" />
          {!upcoming.length ? <TextEmpty to="/app/mentoring?tab=availability" cta="Review your availability">No confirmed sessions yet.</TextEmpty> : (
            <ul className="grid gap-2">{upcoming.slice(0, 5).map((s) => <li key={s.id}><Link to="/app/bookings" className="gl-lift block rounded-xl border border-[var(--glass-border)] p-3 text-sm"><span className="flex items-center justify-between gap-2"><span className="font-medium text-[var(--heading)]">{s.participant_name || 'Student'}</span><BookingStatus status={s.status} /></span><span className="text-xs text-[var(--muted)]">{s.service_title} · {when(s.starts_at)}</span></Link></li>)}</ul>)}
          <p className="mt-3 text-xs text-[var(--muted)]">Times are shown in your device’s time zone.</p>
        </GlassPanel>
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <GlassPanel surface="solid" aria-labelledby="circ-h">
          <SectionHead id="circ-h" eyebrow="Relationships" title="Your mentorship circle." />
          {!circle.size ? <TextEmpty>Students you accept or finish sessions with appear here.</TextEmpty> : (
            <ul className="grid gap-2">{[...circle.entries()].slice(0, 6).map(([sid, c]) => <li key={sid} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--glass-border)] p-3 text-sm"><span className="flex items-center gap-3"><Avatar name={c.name || 'Student'} size={36} /><span><span className="block font-medium text-[var(--heading)]">{c.name || 'Student'}</span><span className="text-xs text-[var(--muted)]">{c.sessions} completed{c.next ? ` · next ${when(c.next)}` : c.last ? ` · last ${new Date(c.last).toLocaleDateString([], { dateStyle: 'medium' })}` : ''}</span></span></span></li>)}</ul>)}
          <p className="mt-3 text-xs text-[var(--muted)]">Only the name and the details tied to your sessions are shown. Contact details stay private.</p>
        </GlassPanel>

        <GlassPanel surface="solid" aria-labelledby="prof-h">
          <SectionHead id="prof-h" eyebrow="Professional profile" title="How students see you" to="/app/mentoring?tab=profile" linkLabel="Edit profile" />
          <div className="flex items-center gap-5">
            <ProgressRing value={pct} label="Profile and setup completion" />
            <div className="min-w-0 text-sm text-[var(--fg)]">
              {missing.length === 0 ? <p>Your profile and booking setup are complete.</p> : <><p>To finish:</p><ul className="mt-1 grid gap-1">{missing.slice(0, 4).map(([l, , to]) => <li key={l} className="flex items-center gap-2"><Circle className="h-3.5 w-3.5 text-[var(--muted)]" aria-hidden /><Link to={to} className="font-medium text-accent hover:underline">{l}</Link></li>)}</ul></>}
            </div>
          </div>
          {m && <div className="mt-4 rounded-xl bg-[var(--bg-2)] p-3 text-sm"><p className="font-semibold text-[var(--heading)]">{m.headline || 'No headline yet'}</p>{m.expertise.length > 0 && <p className="mt-1 text-xs text-[var(--muted)]">{m.expertise.slice(0, 4).join(' · ')}</p>}</div>}
        </GlassPanel>
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <GlassPanel surface="solid" aria-labelledby="act-h">
          <SectionHead id="act-h" eyebrow="Activity" title="Recent activity" />
          <ActivityTimeline empty="Session activity appears here as requests and sessions change." events={x.hist.map((h) => ({ id: String(h.id), title: `${HIST[h.to_status] ?? h.to_status.replace(/_/g, ' ')}${h.mentorship_bookings?.participant_name ? `: ${h.mentorship_bookings.participant_name}` : ''}`, detail: h.mentorship_bookings?.service_title, at: h.at, to: '/app/bookings' }))} />
          <p className="mt-3 text-xs text-[var(--muted)]">{x.reviews === null ? 'Reviews could not be read.' : `${x.reviews} published ${x.reviews === 1 ? 'review' : 'reviews'}. DAIRA does not rank mentors against each other.`}</p>
        </GlassPanel>
        <NotificationPreview />
      </div>

      <GlassPanel surface="glass" aria-labelledby="guide-h">
        <SectionHead id="guide-h" eyebrow="Resources" title="Mentor guidance" />
        <ul className="grid gap-2 sm:grid-cols-3">
          {([['/for-mentors', 'About mentoring on DAIRA', 'What DAIRA expects of mentors.'], ['/app/learning', 'Learning hub', 'Material shared with you.'], ['/support', 'Help and support', 'Ask the DAIRA team.']] as [string, string, ReactNode][]).map(([to, t, s]) => <li key={to}><Link to={to} className="gl-solid gl-lift block h-full p-4"><span className="block font-sans text-sm font-semibold text-[var(--heading)]">{t}</span><span className="text-sm text-[var(--muted)]">{s}</span></Link></li>)}
        </ul>
        <p className="mt-3 flex items-center gap-2 text-xs text-[var(--muted)]"><CheckCircle2 className="h-4 w-4" aria-hidden />Separate mentor guidelines have not been published yet; this page will link to them when they are.</p>
      </GlassPanel>
    </div>
  );
}

const HIST: Record<string, string> = { pending: 'New request', confirmed: 'Session confirmed', cancelled: 'Cancelled', completed: 'Completed', awaiting_payment: 'Awaiting payment', payment_verification: 'Payment being checked', no_show: 'Marked as not attended', refunded: 'Refunded' };
