import { describe, expect, it } from 'vitest';
import { isCurrent, mentorNav, studentNav } from './nav';

describe('isCurrent', () => {
  it('matches a tab link only when that tab is showing', () => {
    expect(isCurrent('/app/universities?tab=saved', '/app/universities', '?tab=saved')).toBe(true);
    expect(isCurrent('/app/universities?tab=saved', '/app/universities', '?tab=matcher')).toBe(false);
  });
  it('treats the page link as current on the default tab only', () => {
    expect(isCurrent('/app/universities', '/app/universities', '')).toBe(true);
    expect(isCurrent('/app/universities', '/app/universities', '?tab=explore')).toBe(true);
    expect(isCurrent('/app/universities', '/app/universities', '?tab=matcher')).toBe(false);
  });
});

describe('persona navigation', () => {
  const all = (n: ReturnType<typeof studentNav>) => n.groups.flatMap((g) => g.items);
  it('keeps student and mentor items separate', () => {
    const s = all(studentNav('/app/student')).map((i) => i.label); const m = all(mentorNav('/app/mentor', true)).map((i) => i.label);
    expect(s).not.toContain('Services'); expect(m).not.toContain('Opportunities'); expect(m).not.toContain('Financial assistance');
  });
  it('shows Teach only to approved mentors', () => {
    expect(all(mentorNav('/app/mentor', false)).map((i) => i.label)).not.toContain('Teach');
    expect(all(mentorNav('/app/mentor', true)).map((i) => i.label)).toContain('Teach');
  });
  it('bottom navigation names exist in the list', () => {
    for (const n of [studentNav('/h'), mentorNav('/h', true)]) { const labels = all(n).map((i) => i.label); for (const b of n.bottom) expect(labels).toContain(b); }
  });
});
