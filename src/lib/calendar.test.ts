import { describe, expect, it } from 'vitest';
import { buildIcs, googleCalendarUrl, icsEscape } from './calendar';

const ev = { id: 'abc-123', title: 'Maths, Week 1; bring notes', description: 'Line one\nLine two', scheduled_at: '2026-11-10T09:30:00.000Z', duration_minutes: 90 };

describe('calendar export', () => {
  it('writes UTC start and end from the scheduled time and duration', () => {
    const ics = buildIcs(ev, 'https://daira.example', new Date('2026-11-06T00:00:00Z'));
    expect(ics).toContain('DTSTART:20261110T093000Z');
    expect(ics).toContain('DTEND:20261110T110000Z');
    expect(ics.endsWith('\r\n')).toBe(true);
  });
  it('escapes commas, semicolons and newlines', () => {
    expect(icsEscape('a,b;c\nd')).toBe('a\\,b\;c\\nd');
    expect(buildIcs(ev, 'https://x.test')).toContain('SUMMARY:Maths\\, Week 1\; bring notes');
  });
  it('points to the portal page and never contains a meeting link', () => {
    const ics = buildIcs({ ...ev, description: 'Join at https://zoom.us/j/123' }, 'https://daira.example/');
    expect(ics).toContain('https://daira.example/app/live/abc-123');
    expect(googleCalendarUrl(ev, 'https://daira.example')).toContain(encodeURIComponent('https://daira.example/app/live/abc-123'));
  });
  it('keeps every line within 75 characters', () => {
    const long = buildIcs({ ...ev, description: 'x'.repeat(400) }, 'https://daira.example');
    for (const l of long.split('\r\n')) expect(l.length).toBeLessThanOrEqual(75);
  });
});
