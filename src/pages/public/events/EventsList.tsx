import { Link } from 'react-router-dom';
import { CalendarDays, Globe2 } from 'lucide-react';
import { useAsync } from '@/lib/hooks';
import { useSeo } from '@/lib/seo';
import { Skeleton } from '@/ui/primitives';
import { eventIsOver } from '@/lib/eventCalendar';
import { fetchPublicEvents, STATE_TEXT, type PublicEvent } from '@/lib/publicEvents';
import { EventFrame, whenText } from './eventUi';

function Card({ ev }: { ev: PublicEvent }) {
  const w = whenText(ev);
  return (
    <li><Link to={`/events/${ev.slug}`} className="evt-card block h-full p-6">
      <p className="evt-kicker !text-[#A4802F]">{ev.details.kicker ?? ev.event_type.replace(/_/g, ' ')}</p>
      <h2 className="evt-display mt-2 text-2xl">{ev.title}</h2>
      {(ev.details.tagline ?? ev.description) && <p className="mt-2 line-clamp-3 text-sm text-[var(--muted)]">{ev.details.tagline ?? ev.description}</p>}
      <p className="mt-4 flex items-center gap-2 text-sm"><CalendarDays className="h-4 w-4" aria-hidden /> {w.date} · {w.time}</p>
      <p className="mt-1 flex items-center gap-2 text-sm"><Globe2 className="h-4 w-4" aria-hidden /> {ev.details.format_label ?? ev.location ?? 'Online'}</p>
      <p className="mt-4"><span className="text-xs font-semibold uppercase tracking-wider text-[var(--muted)]">{STATE_TEXT[ev.registration_state]}</span>{ev.spots_left != null && ev.registration_state === 'open' ? <span className="text-xs text-[var(--muted)]"> · {ev.spots_left} places left</span> : null}</p>
    </Link></li>
  );
}

export default function EventsList() {
  useSeo({ path: '/events', title: 'Events — DAIRA', description: 'Open sessions, webinars and workshops. Register in minutes, no account needed.' });
  const d = useAsync(fetchPublicEvents, []);
  const upcoming = (d.data ?? []).filter((e) => !eventIsOver(e)); const past = (d.data ?? []).filter((e) => eventIsOver(e)).reverse();
  return (
    <EventFrame path="/events">
      <h1 className="evt-display text-4xl sm:text-5xl">Events</h1>
      <p className="mt-3 max-w-2xl text-lg text-[var(--muted)]">Sessions, webinars and workshops open to everyone. Pick one and register in minutes. You do not need an account.</p>
      {d.loading && !d.data ? <div className="mt-8 grid gap-4 md:grid-cols-2"><Skeleton className="h-52" /><Skeleton className="h-52" /></div>
        : d.error ? <div role="alert" className="mt-8"><p>{d.error}</p><button className="btn-ghost mt-3" onClick={() => void d.reload()}>Try again</button></div>
        : <>
          {upcoming.length === 0 ? <p className="mt-8 text-[var(--muted)]">There are no upcoming public events right now. Please check back soon.</p> : <ul className="mt-8 grid gap-4 md:grid-cols-2">{upcoming.map((e) => <Card key={e.id} ev={e} />)}</ul>}
          {past.length > 0 && <><h2 className="evt-display mt-12 text-2xl">Recent events</h2><ul className="mt-4 grid gap-4 md:grid-cols-2">{past.map((e) => <Card key={e.id} ev={e} />)}</ul></>}
        </>}
    </EventFrame>
  );
}
