import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { motion } from 'framer-motion';
import { CalendarPlus, Copy, ExternalLink, KeyRound, Link2, Loader2, Video } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { useSeo } from '@/lib/seo';
import { useMotion } from '@/ui/motion';
import { confirmDialog } from '@/ui/enterprise';
import { buildEventIcs, downloadIcs, formatEventDate } from '@/lib/eventCalendar';
import { cancelMyRegistration, cancelRegistration, confirmationUrl, fetchPublicEvent, getMyRegistration, getRegistration, isFailure, sendConfirmationEmail, tokenFromHash, type Failure, type RegistrationView } from '@/lib/publicEvents';
import { EventFrame, FloatingOrbs, whenText } from './eventUi';
import FindRegistration from './FindRegistration';

type Load = { s: 'loading' } | { s: 'ok'; v: RegistrationView } | { s: 'fail'; f: Failure };

export default function RegistrationConfirmation() {
  const { slug = '', reference = '' } = useParams(); const loc = useLocation(); const { session, loading: authLoading } = useAuth(); const { m } = useMotion();
  const token = tokenFromHash(loc.hash); const just = !!(loc.state as { justRegistered?: boolean } | null)?.justRegistered;
  const [st, setSt] = useState<Load>({ s: 'loading' }); const [emailed, setEmailed] = useState(false); const [note, setNote] = useState(''); const [busy, setBusy] = useState(false);
  const mailed = useRef(false);
  useSeo({ path: `/events/${slug}/registration`, title: 'Your registration — DAIRA', description: '', noindex: true });

  async function load() {
    setSt({ s: 'loading' });
    if (token) { const r = await getRegistration(reference, token); setSt(isFailure(r) ? { s: 'fail', f: r } : { s: 'ok', v: r }); return; }
    if (session) { // a signed-in member needs no token
      try { const e = await fetchPublicEvent(slug); if (e) { const r = await getMyRegistration(e.id); if (!isFailure(r) && r.ok) { setSt({ s: 'ok', v: r }); return; } } } catch { /* fall through */ }
    }
    setSt({ s: 'fail', f: { ok: false, code: 'no_token', message: 'This page needs your private link. Use the link from your confirmation, or find your registration below.' } });
  }
  useEffect(() => { if (!authLoading) void load(); }, [slug, reference, token, authLoading, !!session]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { // an optional confirmation email, once, right after registering
    if (st.s === 'ok' && just && token && !mailed.current) { mailed.current = true; void sendConfirmationEmail(reference, token).then(setEmailed); }
  }, [st.s, just, token, reference]);

  async function copy(text: string, what: string) {
    try { await navigator.clipboard.writeText(text); setNote(`${what} copied.`); } catch { setNote('Copying was blocked by your browser. Select the text and copy it by hand.'); }
  }
  async function cancel(v: RegistrationView) {
    if (!(await confirmDialog('Cancel this registration? Your place will be released.', { title: 'Cancel registration', confirmLabel: 'Cancel registration', cancelLabel: 'Keep it', danger: true }))) return;
    setBusy(true); const r = token ? await cancelRegistration(reference, token) : await cancelMyRegistration(v.event.id); setBusy(false);
    if (isFailure(r)) setNote(r.message); else await load();
  }

  return (
    <EventFrame path="/events">
      {st.s === 'loading' ? <div className="py-24 text-center" role="status"><Loader2 className="mx-auto h-6 w-6 animate-spin" aria-hidden /><p className="mt-3 text-[var(--muted)]">Opening your registration…</p></div>
        : st.s === 'fail' ? (
          <div className="evt-panel mx-auto max-w-2xl p-6 sm:p-8"><h1 className="evt-display text-3xl">We could not open this registration</h1>
            <p role="alert" className="evt-muted mt-3">{st.f.message}</p>
            <div className="mt-6"><FindRegistration slug={slug} initialReference={reference} /></div>
            <p className="mt-6 text-sm"><Link className="evt-link" to={`/events/${slug}`}>Back to the event</Link></p></div>)
        : <Success v={st.v} token={token} just={just} emailed={emailed} note={note} busy={busy} m={m.enabled} scale={m.scale || 1} onCopy={copy} onCancel={() => void cancel(st.v)} />}
      <p className="sr-only" role="status" aria-live="polite">{note}</p>
    </EventFrame>
  );
}

function Success({ v, token, just, emailed, note, busy, m, scale, onCopy, onCancel }: { v: RegistrationView; token: string; just: boolean; emailed: boolean; note: string; busy: boolean; m: boolean; scale: number; onCopy: (t: string, w: string) => void; onCancel: () => void }) {
  const { registration: r, event: e, joining } = v; const w = whenText(e);
  const active = ['registered', 'confirmed', 'attended'].includes(r.status);
  const rise = (d: number) => (m ? { initial: { opacity: 0, y: 16 }, animate: { opacity: 1, y: 0 }, transition: { duration: 0.45 * scale, delay: d, ease: 'easeOut' as const } } : {});
  const ics = () => downloadIcs(`${e.slug}.ics`, buildEventIcs({ id: e.id, slug: e.slug, title: e.title, description: e.description, starts_at: e.starts_at, ends_at: e.ends_at, start_time_tbd: e.start_time_tbd, timezone: e.timezone, location: e.location }, r.reference, window.location.origin));
  return (
    <section className="evt-hero mx-auto max-w-3xl px-5 py-10 text-center sm:px-10 sm:py-14" aria-labelledby="done-h">
      <FloatingOrbs />
      {active ? <>
        <motion.svg className="evt-check mx-auto" width="84" height="84" viewBox="0 0 84 84" fill="none" aria-hidden {...(m && just ? { initial: { scale: 0.7, opacity: 0 }, animate: { scale: 1, opacity: 1 }, transition: { duration: 0.4 * scale } } : {})}>
          <circle cx="42" cy="42" r="38" stroke="#D6B66C" strokeWidth="3" />
          <motion.path d="M26 43l11 11 21-24" stroke="#D6B66C" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" {...(m && just ? { initial: { pathLength: 0 }, animate: { pathLength: 1 }, transition: { duration: 0.6 * scale, delay: 0.25 } } : {})} />
        </motion.svg>
        <motion.h1 id="done-h" className="evt-display mt-5 text-4xl font-semibold uppercase sm:text-5xl" {...rise(0.1)}>You’re on the list!</motion.h1>
        <motion.p className="mt-3 text-lg text-[#D5E0F3]" {...rise(0.18)}>{r.first_name ? `${r.first_name}, your` : 'Your'} registration for <b>{e.title}</b> has been received successfully.</motion.p>
      </> : <>
        <h1 id="done-h" className="evt-display text-3xl font-semibold sm:text-4xl">{r.status === 'cancelled' ? 'Registration cancelled' : r.status === 'removed' ? 'Registration closed' : 'Registration status'}</h1>
        <p className="mt-3 text-[#D5E0F3]">{r.status === 'cancelled' ? 'Your place has been released. You are welcome to register again while places remain.' : r.status === 'removed' ? 'The organisers closed this registration. Please contact them if you think this is a mistake.' : `Status: ${r.status.replace(/_/g, ' ')}.`}</p>
        {r.status === 'cancelled' && <p className="mt-5"><Link className="evt-btn" to={`/events/${e.slug}`}>Register again</Link></p>}
      </>}

      <dl className="mx-auto mt-8 grid max-w-xl gap-3 text-left sm:grid-cols-2">
        <Info k="Event" val={e.title} /><Info k="Date" val={w.date} /><Info k="Time" val={w.time} /><Info k="Format" val={e.details.format_label ?? e.location ?? 'Online'} />
      </dl>
      <div className="mx-auto mt-3 max-w-xl rounded-2xl border border-[#D6B66C]/45 bg-[#D6B66C]/[0.08] p-4 text-left">
        <p className="evt-muted text-xs uppercase tracking-wider">Registration reference</p>
        <p className="mt-1 flex flex-wrap items-center gap-3"><code className="select-all text-xl font-semibold tracking-wider text-[#F3E3B5]">{r.reference}</code>
          <button className="evt-btn evt-btn--line !min-h-[40px] !px-4 !text-sm" onClick={() => onCopy(r.reference, 'Reference')}><Copy className="h-4 w-4" aria-hidden /> Copy reference</button></p>
      </div>

      {active && <div className="mx-auto mt-3 max-w-xl rounded-2xl border border-white/15 bg-white/[0.05] p-4 text-left">
        {joining.released ? <>
          <p className="flex items-center gap-2 font-semibold"><Video className="h-4 w-4 text-[#D6B66C]" aria-hidden /> Joining details</p>
          {joining.instructions && <p className="mt-2 whitespace-pre-line text-sm text-[#D5E0F3]">{joining.instructions}</p>}
          {joining.join_url && <p className="mt-3"><a href={joining.join_url} target="_blank" rel="noopener noreferrer" className="evt-btn evt-btn--blue">Join the session <ExternalLink className="h-4 w-4" aria-hidden /></a></p>}
        </> : <p className="text-sm text-[#D5E0F3]"><KeyRound className="mr-1.5 inline h-4 w-4 text-[#D6B66C]" aria-hidden />Meeting access information will be shared when available. Keep this page’s link: your joining details will appear here.</p>}
      </div>}

      {emailed && <p className="mt-4 text-sm text-[#D5E0F3]">We have also emailed you a copy with your private link.</p>}
      <div className="mt-7 flex flex-wrap justify-center gap-3">
        <button className="evt-btn" onClick={ics}><CalendarPlus className="h-4 w-4" aria-hidden /> Add to calendar (.ics)</button>
        {token && <button className="evt-btn evt-btn--line" onClick={() => onCopy(confirmationUrl(e.slug, r.reference, token), 'Private link')}><Link2 className="h-4 w-4" aria-hidden /> Copy my private link</button>}
        <Link className="evt-btn evt-btn--line" to={`/events/${e.slug}`}>Return to the event page</Link>
      </div>
      {token && active && <p className="evt-muted mx-auto mt-4 max-w-md text-xs">Your private link opens this page and your joining details. Keep it to yourself.</p>}
      {active && <p className="mt-6"><button className="evt-link text-sm" onClick={onCancel} disabled={busy}>Cancel my registration</button></p>}
      {note && <p className="evt-muted mt-3 text-sm" aria-hidden>{note}</p>}
      <p className="evt-muted mt-6 text-xs">{formatEventDate(e.starts_at, e.timezone)} · registered {new Date(r.registered_at).toLocaleDateString('en-GB')}</p>
    </section>
  );
}
function Info({ k, val }: { k: string; val: string }) { return <div className="rounded-xl border border-white/12 bg-white/[0.05] p-3"><dt className="evt-muted text-xs">{k}</dt><dd className="mt-0.5 font-medium">{val}</dd></div>; }
