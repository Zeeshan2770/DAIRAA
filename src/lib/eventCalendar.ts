import { icsDate, icsEscape } from './calendar';

/** Date, time and calendar helpers for public events. Every event stores one moment (timestamptz) and a time zone for DISPLAY
 *  (Asia/Karachi by default; Pakistan has no daylight saving). When start_time_tbd is true the moment is the start of that day
 *  and only the date is shown or put in a calendar: no clock time is ever invented. */
export const DEFAULT_TZ = 'Asia/Karachi';

export type CalEvent = { id: string; slug: string | null; title: string; description?: string | null; starts_at: string; ends_at: string | null; start_time_tbd: boolean; timezone: string; location?: string | null };

function safeTz(tz: string | null | undefined): string {
  try { new Intl.DateTimeFormat('en', { timeZone: tz || DEFAULT_TZ }); return tz || DEFAULT_TZ; } catch { return DEFAULT_TZ; }
}
/** YYYY-MM-DD of an instant in a time zone. */
export function dateInZone(iso: string | number | Date, tz?: string | null): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: safeTz(tz), year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(iso));
}
export function formatEventDate(iso: string, tz?: string | null, opts: { weekday?: boolean } = { weekday: true }): string {
  return new Intl.DateTimeFormat('en-GB', { timeZone: safeTz(tz), ...(opts.weekday === false ? {} : { weekday: 'long' }), day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(iso));
}
export function formatEventTime(iso: string, tz?: string | null): string {
  return new Intl.DateTimeFormat('en-GB', { timeZone: safeTz(tz), hour: '2-digit', minute: '2-digit', hour12: false, timeZoneName: 'short' }).format(new Date(iso));
}
export function tzLabel(tz?: string | null): string { return safeTz(tz) === 'Asia/Karachi' ? 'Pakistan time (Asia/Karachi)' : safeTz(tz); }

export type Parts = { done: boolean; days: number; hours: number; minutes: number; seconds: number };
export function countdownParts(targetMs: number, nowMs: number): Parts {
  const diff = targetMs - nowMs;
  if (!(diff > 0)) return { done: true, days: 0, hours: 0, minutes: 0, seconds: 0 };
  const s = Math.floor(diff / 1000);
  return { done: false, days: Math.floor(s / 86400), hours: Math.floor((s % 86400) / 3600), minutes: Math.floor((s % 3600) / 60), seconds: s % 60 };
}

/** The same rule the database uses: an event is over after its end, or (no end) 3 hours after the start, or 24 hours when only the date is known. */
export function eventIsOver(e: Pick<CalEvent, 'starts_at' | 'ends_at' | 'start_time_tbd'>, now = Date.now()): boolean {
  const end = e.ends_at ? +new Date(e.ends_at) : +new Date(e.starts_at) + (e.start_time_tbd ? 24 : 3) * 3600e3;
  return end < now;
}

const pad = (n: number) => String(n).padStart(2, '0');
const fold = (line: string) => (line.length <= 73 ? line : line.match(/.{1,73}/g)!.join('\r\n '));
const compact = (ymd: string) => ymd.replace(/-/g, '');
function nextDay(ymd: string): string { const [y, m, d] = ymd.split('-').map(Number); const t = new Date(Date.UTC(y, m - 1, d + 1)); return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`; }

/** An .ics file. Date-only (all-day) when the clock time is not announced. The description never contains the meeting link. */
export function buildEventIcs(e: CalEvent, reference: string | null, origin: string, now = new Date()): string {
  const url = e.slug ? `${origin.replace(/\/$/, '')}/events/${e.slug}` : origin;
  const desc = [e.description?.slice(0, 500), reference ? `Your registration reference: ${reference}` : null, 'Meeting access information will be shared when available.', url].filter(Boolean).join('\n\n');
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//DAIRA//Events//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'BEGIN:VEVENT', `UID:${reference ?? e.id}@daira`, `DTSTAMP:${icsDate(now)}`];
  if (e.start_time_tbd) {
    const day = dateInZone(e.starts_at, e.timezone);
    lines.push(`DTSTART;VALUE=DATE:${compact(day)}`, `DTEND;VALUE=DATE:${compact(nextDay(day))}`);
  } else {
    const start = new Date(e.starts_at); const end = e.ends_at ? new Date(e.ends_at) : new Date(start.getTime() + 3600e3);
    lines.push(`DTSTART:${icsDate(start)}`, `DTEND:${icsDate(end)}`);
  }
  lines.push(fold(`SUMMARY:${icsEscape(e.title)}`), fold(`DESCRIPTION:${icsEscape(desc)}`), fold(`URL:${url}`));
  if (e.location) lines.push(fold(`LOCATION:${icsEscape(e.location)}`));
  lines.push('END:VEVENT', 'END:VCALENDAR');
  return lines.join('\r\n') + '\r\n';
}

export function downloadIcs(filename: string, ics: string) {
  const url = URL.createObjectURL(new Blob([ics], { type: 'text/calendar;charset=utf-8' }));
  const a = document.createElement('a'); a.href = url; a.download = filename; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Offset (ms) of a time zone from UTC at a given instant. */
function tzOffsetMs(at: number, tz: string): number {
  const p = new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' }).formatToParts(new Date(at));
  const g = (t: string) => Number(p.find((x) => x.type === t)!.value);
  return Date.UTC(g('year'), g('month') - 1, g('day'), g('hour'), g('minute'), g('second')) - Math.floor(at / 1000) * 1000;
}
/** "2026-12-13T19:30" typed in the event's own time zone → an ISO instant. (Organisers think in the event's zone, not the browser's.) */
export function zonedToIso(local: string, tz?: string | null): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?$/.exec(local); if (!m) throw new Error('Enter a valid date and time.');
  const zone = safeTz(tz); const guess = Date.UTC(+m[1], +m[2] - 1, +m[3], +(m[4] ?? 0), +(m[5] ?? 0));
  let t = guess - tzOffsetMs(guess, zone); t = guess - tzOffsetMs(t, zone);   // second pass settles daylight-saving edges
  return new Date(t).toISOString();
}
/** An ISO instant → "YYYY-MM-DDTHH:mm" in the event's zone, for a datetime-local input. */
export function isoToZonedInput(iso: string | null | undefined, tz?: string | null): string {
  if (!iso) return '';
  const p = new Intl.DateTimeFormat('en-CA', { timeZone: safeTz(tz), hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).formatToParts(new Date(iso));
  const g = (t: string) => p.find((x) => x.type === t)!.value;
  return `${g('year')}-${g('month')}-${g('day')}T${g('hour')}:${g('minute')}`;
}
