/** Calendar helpers for live sessions. The calendar entry points to the DAIRA session page, never to the meeting link:
 *  the link stays private and is fetched only at join time for people who are allowed in. */
type Ev = { id: string; title: string; description?: string | null; scheduled_at: string; duration_minutes: number };

const pad = (n: number) => String(n).padStart(2, '0');
export const icsDate = (d: Date) => `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}Z`;
export const icsEscape = (s: string) => s.replace(/\\/g, '\\\\').replace(/;/g, '\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
/** RFC 5545 line folding at 75 octets (approximated by characters, which is safe for ASCII-heavy text). */
const fold = (line: string) => (line.length <= 73 ? line : line.match(/.{1,73}/g)!.join('\r\n '));

export function sessionUrl(id: string, origin: string) { return `${origin.replace(/\/$/, '')}/app/live/${id}`; }

export function buildIcs(e: Ev, origin: string, now = new Date()): string {
  const start = new Date(e.scheduled_at); const end = new Date(start.getTime() + e.duration_minutes * 60000);
  const link = sessionUrl(e.id, origin);
  const desc = [e.description?.slice(0, 500), `Join from your DAIRA portal: ${link}`].filter(Boolean).join('\n\n');
  return [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//DAIRA//Live classes//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'BEGIN:VEVENT',
    `UID:${e.id}@daira`, `DTSTAMP:${icsDate(now)}`, `DTSTART:${icsDate(start)}`, `DTEND:${icsDate(end)}`,
    fold(`SUMMARY:${icsEscape(e.title)}`), fold(`DESCRIPTION:${icsEscape(desc)}`), fold(`URL:${link}`),
    'BEGIN:VALARM', 'TRIGGER:-PT15M', 'ACTION:DISPLAY', 'DESCRIPTION:Class starts in 15 minutes', 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR',
  ].join('\r\n') + '\r\n';
}

export function googleCalendarUrl(e: Ev, origin: string): string {
  const start = new Date(e.scheduled_at); const end = new Date(start.getTime() + e.duration_minutes * 60000);
  const p = new URLSearchParams({ action: 'TEMPLATE', text: e.title, dates: `${icsDate(start)}/${icsDate(end)}`, details: `Join from your DAIRA portal: ${sessionUrl(e.id, origin)}` });
  return `https://calendar.google.com/calendar/render?${p.toString()}`;
}
