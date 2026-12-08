import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { motion } from 'framer-motion';
import { CalendarDays, Clock, Globe2, Mic2, Users } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { useAsync } from '@/lib/hooks';
import { useSeo } from '@/lib/seo';
import { useMotion } from '@/ui/motion';
import { Skeleton } from '@/ui/primitives';
import { confirmationPath, fetchPublicEvent, STATE_TEXT, type PublicEvent, type Registered } from '@/lib/publicEvents';
import { formatEventDate } from '@/lib/eventCalendar';
import { Countdown, EventFrame, FloatingOrbs, Pill, whenText } from './eventUi';
import RegistrationFlow from './RegistrationFlow';
import FindRegistration from './FindRegistration';

export default function EventLanding() {
  const { slug = '' } = useParams();
  const d = useAsync(() => fetchPublicEvent(slug), [slug]);
  const ev = d.data;
  useSeo({ path: `/events/${slug}`, title: ev ? `${ev.title} — DAIRA` : 'Event — DAIRA', description: ev?.details.tagline ?? ev?.description ?? 'Event registration', noindex: !ev && !d.loading });
  return (
    <EventFrame path="/events">
      {d.loading && !ev ? <Skeleton className="h-[480px] rounded-[28px]" />
        : d.error ? <div role="alert" className="py-16 text-center"><p className="text-lg">{d.error}</p><button className="btn-ghost mt-4" onClick={() => void d.reload()}>Try again</button></div>
        : !ev ? <div className="py-16 text-center"><h1 className="text-3xl">We could not find that event</h1><p className="mt-3"><Link to="/events" className="underline">See all events</Link></p></div>
        : <Landing ev={ev} />}
    </EventFrame>
  );
}

function Landing({ ev }: { ev: PublicEvent }) {
  const { m } = useMotion(); const t = ev.details; const w = whenText(ev);
  const regRef = useRef<HTMLDivElement>(null);
  const scroll = () => regRef.current?.scrollIntoView({ behavior: m.enabled ? 'smooth' : 'auto', block: 'start' });
  const rise = (delay: number) => (m.enabled ? { initial: { opacity: 0, y: 18 }, animate: { opacity: 1, y: 0 }, transition: { duration: 0.5 * (m.scale || 1), delay, ease: 'easeOut' as const } } : {});
  const host = t.people?.find((p) => /host/i.test(p.role)); const guest = t.people?.find((p) => /guest|speaker/i.test(p.role));
  const open = ev.registration_state === 'open';
  return (
    <>
      <section className="evt-hero px-5 py-10 sm:px-12 sm:py-16" aria-labelledby="evt-title">
        <FloatingOrbs />
        <motion.p className="evt-kicker" {...rise(0)}>{t.kicker ?? 'Online event'}</motion.p>
        <motion.h1 id="evt-title" className="evt-display mt-3 text-[clamp(2.4rem,8vw,5.2rem)] font-semibold uppercase" {...rise(0.06)}>{ev.title}</motion.h1>
        {t.headline && <motion.p className="evt-display mt-4 max-w-2xl text-xl italic text-[#E7EEFB] sm:text-2xl" {...rise(0.12)}>{t.headline}</motion.p>}
        {(t.tagline ?? ev.description) && <motion.p className="mt-4 max-w-2xl text-base text-[#C9D5EA] sm:text-lg" {...rise(0.18)}>{t.tagline ?? ev.description}</motion.p>}
        <motion.ul className="mt-6 flex flex-wrap gap-2.5" aria-label="Event facts" {...rise(0.24)}>
          <li className="evt-chip"><CalendarDays className="h-4 w-4 text-[#D6B66C]" aria-hidden /> {w.date}</li>
          <li className="evt-chip"><Clock className="h-4 w-4 text-[#D6B66C]" aria-hidden /> {w.time}</li>
          <li className="evt-chip"><Globe2 className="h-4 w-4 text-[#D6B66C]" aria-hidden /> {t.format_label ?? ev.location ?? 'Online'}</li>
          {host && <li className="evt-chip"><Users className="h-4 w-4 text-[#D6B66C]" aria-hidden /> Host: {host.name}</li>}
          {guest && <li className="evt-chip"><Mic2 className="h-4 w-4 text-[#D6B66C]" aria-hidden /> Chief guest: {guest.name}</li>}
        </motion.ul>
        <motion.div className="mt-8 flex flex-wrap items-center gap-4" {...rise(0.3)}>
          <button className="evt-btn" onClick={scroll} disabled={!open && ev.registration_state !== 'full'}>{open ? 'Register Now' : STATE_TEXT[ev.registration_state]}</button>
          <a href="#about" className="evt-btn evt-btn--line">What we will cover</a>
        </motion.div>
        <motion.div className="mt-10 border-t border-white/10 pt-6" {...rise(0.36)}><Countdown ev={ev} /></motion.div>
      </section>

      <section id="about" className="mt-14 grid gap-10 scroll-mt-24 lg:grid-cols-[1.1fr_1fr]" aria-labelledby="about-h">
        <div>
          <h2 id="about-h" className="evt-display text-3xl sm:text-4xl">About the session</h2>
          <p className="mt-4 text-lg leading-relaxed text-[var(--muted)]">{t.purpose ?? ev.description}</p>
          <dl className="mt-6 grid gap-3 text-sm sm:grid-cols-2">
            {[['Format', t.format_label], ['Duration', t.duration_label], ['Meeting platform', t.platform_label], ['Time zone', ev.timezone === 'Asia/Karachi' ? 'Pakistan (Asia/Karachi)' : ev.timezone]].filter(([, x]) => x).map(([k, x]) => <div key={k} className="evt-card p-4"><dt className="text-xs uppercase tracking-wider text-[var(--muted)]">{k}</dt><dd className="mt-1 font-medium">{x}</dd></div>)}
          </dl>
        </div>
        {t.people && t.people.length > 0 && <div>
          <h2 className="evt-display text-3xl sm:text-4xl">Who is involved</h2>
          <ul className="mt-4 grid gap-3">{t.people.map((p) => (
            <li key={`${p.role}-${p.name}`} className="evt-card flex items-center gap-4 p-4">
              <span aria-hidden className="evt-display grid h-12 w-12 shrink-0 place-items-center rounded-full bg-[#101D39] text-lg text-[#D6B66C]">{p.name.split(' ').map((s) => s[0]).slice(0, 2).join('')}</span>
              <div><p className="font-semibold">{p.name}</p><p className="text-sm text-[var(--muted)]">{p.role}</p></div>
            </li>))}</ul>
        </div>}
      </section>

      {t.topics && t.topics.length > 0 && <section className="mt-14" aria-labelledby="topics-h">
        <h2 id="topics-h" className="evt-display text-3xl sm:text-4xl">What we will discuss</h2>
        <ul className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{t.topics.map((x, i) => <li key={x} className="evt-card p-5"><span className="evt-num">{String(i + 1).padStart(2, '0')}</span><p className="mt-2 font-medium leading-snug">{x}</p></li>)}</ul>
      </section>}

      <section ref={regRef} id="register" className="mt-16 scroll-mt-24" aria-labelledby="reg-h">
        <h2 id="reg-h" className="evt-display text-3xl sm:text-4xl">Reserve your place</h2>
        <p className="mt-2 max-w-2xl text-[var(--muted)]">No account is needed. It takes about two minutes.</p>
        <div className="mt-6"><RegisterPanel ev={ev} /></div>
        <details id="find-registration" className="evt-panel mt-6 p-5" open={typeof window !== 'undefined' && window.location.hash === '#find-registration'}>
          <summary className="cursor-pointer text-sm font-semibold">Already registered? Find my registration</summary>
          <div className="mt-4"><FindRegistration slug={ev.slug} /></div>
        </details>
      </section>

      {t.footer_note && <p className="mt-14 text-center text-sm text-[var(--muted)]">{t.footer_note}</p>}
    </>
  );
}

function RegisterPanel({ ev }: { ev: PublicEvent }) {
  const nav = useNavigate(); const loc = useLocation(); const { session, profile } = useAuth();
  const [mode, setMode] = useState<'guest' | 'member' | null>(null);
  useEffect(() => { setMode(null); }, [ev.id]);
  const done = (r: Registered) => nav(`${confirmationPath(ev.slug, r.reference)}#t=${r.access_token}`, { state: { justRegistered: true, firstName: r.first_name } });

  if (ev.registration_state !== 'open') {
    return <div className="evt-panel p-6 sm:p-8"><Pill tone={ev.registration_state === 'full' ? 'warn' : 'closed'}>{STATE_TEXT[ev.registration_state]}</Pill>
      <p className="evt-muted mt-3 text-sm">{ev.registration_state === 'full' ? 'All places have been taken.' : ev.registration_state === 'deadline_passed' ? `Registration closed on ${formatEventDate(ev.registration_deadline!, ev.timezone)}.` : ev.registration_state === 'ended' ? 'Thank you to everyone who joined.' : 'Please check back later.'} <Link to="/events" className="evt-link">See other events</Link>.</p></div>;
  }
  if (mode) {
    return <RegistrationFlow event={ev} mode={mode} defaults={mode === 'member' ? { full_name: profile?.full_name ?? '', email: session?.user.email ?? '' } : undefined} onCancel={() => setMode(null)} onDone={done} />;
  }
  const signedIn = !!session && !!profile;
  return (
    <div className="evt-panel p-6 sm:p-8">
      <div className="flex flex-wrap items-center gap-3"><Pill tone="open">Registration is open</Pill>
        {ev.spots_left != null && <span className="evt-muted text-sm">{ev.spots_left} of {ev.capacity} places left</span>}
        {ev.registration_deadline && <span className="evt-muted text-sm">Closes {formatEventDate(ev.registration_deadline, ev.timezone)}</span>}</div>
      <div className="mt-5 grid gap-4 md:grid-cols-2">
        {ev.guest_registration && <div className="rounded-2xl border border-white/12 bg-white/[0.04] p-5"><h3 className="evt-display text-xl">Register as a guest</h3><p className="evt-muted mt-1 text-sm">For anyone. No DAIRA account, no password.</p><button className="evt-btn mt-4" onClick={() => setMode('guest')}>Register as a guest</button></div>}
        {ev.member_registration && <div className="rounded-2xl border border-white/12 bg-white/[0.04] p-5"><h3 className="evt-display text-xl">{ev.registration_mode === 'restricted' ? 'Programme members' : 'DAIRA members'}</h3>
          <p className="evt-muted mt-1 text-sm">{ev.registration_mode === 'restricted' ? 'This event is for authorised programme members. Sign in with your DAIRA account.' : 'Use your DAIRA account: your name and email are filled in for you.'}</p>
          {signedIn ? <button className="evt-btn evt-btn--blue mt-4" onClick={() => setMode('member')}>Register with my account</button>
            : <Link className="evt-btn evt-btn--blue mt-4" to="/login" state={{ from: loc.pathname }}>Sign in to register</Link>}</div>}
        {!ev.guest_registration && !ev.member_registration && <p className="evt-muted text-sm">Registration is not available for this event.</p>}
      </div>
    </div>
  );
}
