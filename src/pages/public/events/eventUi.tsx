import { useEffect, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { SiteFooter, SiteHeader } from '../SiteChrome';
import { countdownParts, formatEventDate, formatEventTime, tzLabel } from '@/lib/eventCalendar';
import type { PublicEvent } from '@/lib/publicEvents';
import './events.css';

/** Page frame for every public event page: the normal DAIRA header and footer around the event's own look. */
export function EventFrame({ path, children }: { path: string; children: ReactNode }) {
  useEffect(() => { window.scrollTo(0, 0); }, [path]);
  return (
    <div className="evt ambient min-h-screen">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-3 focus:top-3 focus:z-50 focus:rounded-lg focus:bg-white focus:p-3 focus:text-[#101D39]">Skip to content</a>
      <SiteHeader path={path} />
      <main id="main" className="mx-auto max-w-6xl px-4 pb-20 pt-4 sm:pt-8">{children}</main>
      <SiteFooter />
    </div>
  );
}

export function FloatingOrbs() { return <><span className="evt-orb evt-orb--1" aria-hidden /><span className="evt-orb evt-orb--2" aria-hidden /><span className="evt-orb evt-orb--3" aria-hidden /></>; }

/** Ticks once a second while the tab is visible. */
export function useNow(intervalMs = 1000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    let id: ReturnType<typeof setInterval> | undefined;
    const start = () => { setNow(Date.now()); id = setInterval(() => setNow(Date.now()), intervalMs); };
    const stop = () => { if (id) clearInterval(id); id = undefined; };
    const vis = () => (document.hidden ? stop() : (id ? undefined : start()));
    if (!document.hidden) start();
    document.addEventListener('visibilitychange', vis);
    return () => { stop(); document.removeEventListener('visibilitychange', vis); };
  }, [intervalMs]);
  return now;
}

/** Live countdown to the event's start. The moment is stored as an absolute instant, so the count is right in every time zone. */
export function Countdown({ ev }: { ev: PublicEvent }) {
  const now = useNow(); const p = countdownParts(+new Date(ev.starts_at), now);
  const cells: [number, string][] = [[p.days, 'Days'], [p.hours, 'Hours'], [p.minutes, 'Minutes'], [p.seconds, 'Seconds']];
  const dateText = formatEventDate(ev.starts_at, ev.timezone);
  return (
    <div>
      <p className="evt-kicker">{p.done ? 'The day is here' : ev.start_time_tbd ? 'Counting down to the day' : 'Counting down to the start'}</p>
      {p.done ? <p className="evt-display mt-2 text-2xl">{ev.start_time_tbd ? `${dateText}` : 'The session has started'}</p> : (
        <>
          <p className="sr-only">{`Starts in ${p.days} days, ${p.hours} hours and ${p.minutes} minutes.`}</p>
          <div className="mt-3 flex flex-wrap gap-2.5" aria-hidden>{cells.map(([n, l]) => <div key={l} className="evt-countcell"><b>{String(n).padStart(2, '0')}</b><span>{l}</span></div>)}</div>
        </>)}
      <p className="evt-muted mt-3 text-xs">{dateText} · {tzLabel(ev.timezone)}{ev.start_time_tbd ? ' · the count runs to the start of the day' : ''}</p>
    </div>
  );
}

export function whenText(ev: Pick<PublicEvent, 'starts_at' | 'start_time_tbd' | 'timezone' | 'details'>): { date: string; time: string } {
  return { date: formatEventDate(ev.starts_at, ev.timezone), time: ev.start_time_tbd ? (ev.details.timing_label || 'Session timing to be announced') : formatEventTime(ev.starts_at, ev.timezone) };
}

export function Pill({ tone, children }: { tone: 'open' | 'warn' | 'closed'; children: ReactNode }) {
  const cls = tone === 'open' ? 'bg-emerald-400/15 text-emerald-200 border-emerald-300/40' : tone === 'warn' ? 'bg-amber-300/15 text-amber-100 border-amber-200/40' : 'bg-white/10 text-slate-200 border-white/25';
  return <span className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold ${cls}`}><span aria-hidden className="h-1.5 w-1.5 rounded-full bg-current" />{children}</span>;
}

export function BackToEvents() { return <Link to="/events" className="evt-link text-sm">All events</Link>; }
