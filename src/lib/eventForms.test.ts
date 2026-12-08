import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { EDUCATION_LEVELS, EMPTY, FORMS, INTERESTS, NOP_OPTIONS, STUDY_GROUPS, firstInvalid, reviewRows, toPayload, validateStep, type Values } from './eventForms';
import { buildEventIcs, countdownParts, dateInZone, eventIsOver, isoToZonedInput, zonedToIso } from './eventCalendar';
import { tokenFromHash } from './eventToken';
import { confirmationEmail, safeOrigin, whenLine } from '../../supabase/functions/event-registration-email/lib';

const good: Values = { ...EMPTY, full_name: 'Ayesha Khan', email: 'Ayesha@Example.org', city: 'Lahore', institution: 'Govt College', education_level: 'Intermediate Part II', interests: ['LUMS NOP SCS'], considering_nop: 'Yes', consent: true };

describe('student guidance form', () => {
  it('has the four steps in order', () => { expect(FORMS.student_guidance.map((s) => s.id)).toEqual(['about', 'academic', 'interests', 'review']); });
  it('requires name, a valid email and a city', () => {
    const e = validateStep('student_guidance', 'about', { ...EMPTY, email: 'nope' });
    expect(Object.keys(e).sort()).toEqual(['city', 'email', 'full_name']);
    expect(validateStep('student_guidance', 'about', good)).toEqual({});
  });
  it('treats the contact number as optional but checks it when given', () => {
    expect(validateStep('student_guidance', 'about', { ...good, phone: '' }).phone).toBeUndefined();
    expect(validateStep('student_guidance', 'about', { ...good, phone: 'abc' }).phone).toBeTruthy();
    expect(validateStep('student_guidance', 'about', { ...good, phone: '+92 300 1234567' }).phone).toBeUndefined();
  });
  it('requires institution, level, an interest and the NOP answer', () => {
    expect(Object.keys(validateStep('student_guidance', 'academic', EMPTY)).sort()).toEqual(['education_level', 'institution']);
    expect(Object.keys(validateStep('student_guidance', 'interests', EMPTY)).sort()).toEqual(['considering_nop', 'interests']);
  });
  it('needs the anonymous question only when the person chose to send one', () => {
    expect(validateStep('student_guidance', 'interests', { ...good, wants_anonymous: false }).anonymous_question).toBeUndefined();
    expect(validateStep('student_guidance', 'interests', { ...good, wants_anonymous: true, anonymous_question: '' }).anonymous_question).toBeTruthy();
  });
  it('rejects over-long and control-character text', () => {
    expect(validateStep('student_guidance', 'interests', { ...good, questions_for_speakers: 'x'.repeat(1001) }).questions_for_speakers).toBeTruthy();
    expect(validateStep('student_guidance', 'about', { ...good, full_name: 'Bad\u0007Name' }).full_name).toBeTruthy();
  });
  it('requires consent on the review step and finds the first bad step', () => {
    expect(validateStep('student_guidance', 'review', { ...good, consent: false }).consent).toBeTruthy();
    expect(firstInvalid('student_guidance', good)).toBeNull();
    expect(firstInvalid('student_guidance', { ...good, institution: '' })?.index).toBe(1);
  });
  it('sends no anonymous question unless asked, and normalises the email', () => {
    const p = toPayload('student_guidance', { ...good, wants_anonymous: false, anonymous_question: 'secret' }, 'x');
    expect(p.anonymous_question).toBe(''); expect(p.email).toBe('ayesha@example.org'); expect(p.event_slug).toBe('x');
    expect(toPayload('student_guidance', { ...good, wants_anonymous: true, anonymous_question: ' hello ' }, 'x').anonymous_question).toBe('hello');
  });
  it('sends only the basic fields for the basic form', () => { expect(Object.keys(toPayload('basic', good, 'x'))).not.toContain('institution'); });
  it('review rows mention the anonymous question without showing it', () => {
    const r = reviewRows('student_guidance', { ...good, wants_anonymous: true, anonymous_question: 'my secret' });
    expect(JSON.stringify(r)).not.toContain('my secret');
  });
});

describe('the option lists match the database', () => {
  const sql = readFileSync('supabase/migrations/0047_public_event_registration.sql', 'utf8');
  it.each([...EDUCATION_LEVELS, ...STUDY_GROUPS, ...INTERESTS, ...NOP_OPTIONS])('%s is accepted by the server', (o) => { expect(sql).toContain(`'${o}'`); });
});

describe('event time handling (Asia/Karachi)', () => {
  it('13 December 2026 starts at 19:00 UTC on the 12th', () => {
    expect(zonedToIso('2026-12-13T00:00', 'Asia/Karachi')).toBe('2026-12-12T19:00:00.000Z');
    expect(isoToZonedInput('2026-12-12T19:00:00.000Z', 'Asia/Karachi')).toBe('2026-12-13T00:00');
    expect(dateInZone('2026-12-12T19:00:00.000Z', 'Asia/Karachi')).toBe('2026-12-13');
  });
  it('counts down from an absolute instant', () => {
    const t = Date.parse('2026-12-12T19:00:00Z');
    expect(countdownParts(t, t - (5 * 86400 + 3 * 3600 + 7 * 60 + 9) * 1000)).toEqual({ done: false, days: 5, hours: 3, minutes: 7, seconds: 9 });
    expect(countdownParts(t, t + 1).done).toBe(true);
  });
  it('an event with only a date is over after that day', () => {
    const e = { starts_at: '2026-12-12T19:00:00.000Z', ends_at: null, start_time_tbd: true };
    expect(eventIsOver(e, Date.parse('2026-12-13T12:00:00Z'))).toBe(false); expect(eventIsOver(e, Date.parse('2026-12-13T20:00:00Z'))).toBe(true);
  });
});

describe('calendar file', () => {
  const base = { id: 'abc', slug: 'beyond-the-classroom', title: 'Beyond the Classroom', description: 'A, B; C', starts_at: '2026-12-12T19:00:00.000Z', ends_at: null, timezone: 'Asia/Karachi', location: 'Online' };
  it('is all-day when the time is not announced, and invents no clock time', () => {
    const ics = buildEventIcs({ ...base, start_time_tbd: true }, 'DR-ABCDE-FGHJK', 'https://daira.example', new Date('2026-12-01T00:00:00Z'));
    expect(ics).toContain('DTSTART;VALUE=DATE:20261213'); expect(ics).toContain('DTEND;VALUE=DATE:20261214'); expect(ics).not.toMatch(/DTSTART:\d/);
    expect(ics).toContain('DR-ABCDE-FGHJK'); expect(ics).toContain('\r\n'); expect(ics).toContain('https://daira.example/events/beyond-the-classroom');
  });
  it('is timed otherwise', () => { expect(buildEventIcs({ ...base, start_time_tbd: false }, null, 'https://d.example')).toContain('DTSTART:20261212T190000Z'); });
});

describe('private link token and emails', () => {
  const tok = 'a'.repeat(64);
  it('reads the token from the fragment only', () => { expect(tokenFromHash(`#t=${tok}`)).toBe(tok); expect(tokenFromHash('#t=zzz')).toBe(''); expect(tokenFromHash('')).toBe(''); });
  it('writes a plain confirmation that never promises a meeting link', () => {
    const m = confirmationEmail('Ayesha', { title: 'Beyond the Classroom', slug: 'b', starts_at: '2026-12-12T19:00:00Z', start_time_tbd: true, timezone: 'Asia/Karachi' }, 'DR-ABCDE-FGHJK', 'https://x.example/events/b/registration/DR-ABCDE-FGHJK#t=abc');
    expect(m.text).toContain('DR-ABCDE-FGHJK'); expect(m.text).toContain('Meeting access information will be shared when available.'); expect(m.text).toContain('13 December 2026');
    expect(whenLine({ title: 't', slug: 's', starts_at: '2026-12-12T19:00:00Z', start_time_tbd: true, timezone: 'Asia/Karachi' })).toContain('timing to be announced');
  });
  it('only links to the site’s own origin', () => {
    expect(safeOrigin('https://evil.example', 'https://daira.example')).toBe('https://daira.example');
    expect(safeOrigin('https://daira.example', 'https://daira.example')).toBe('https://daira.example');
    expect(safeOrigin(undefined, undefined)).toBeNull();
  });
});
