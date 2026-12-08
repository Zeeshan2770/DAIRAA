import { describe, expect, it } from 'vitest';
import { checkLink, profileCompleteness } from './profileLinks';

describe('checkLink', () => {
  it('accepts the real address of a network and adds https to a bare one', () => {
    expect(checkLink('github', 'github.com/someone')).toEqual({ ok: true, url: 'https://github.com/someone' });
    expect(checkLink('linkedin', 'https://www.linkedin.com/in/a-b').ok).toBe(true);
    expect(checkLink('x', 'https://twitter.com/a').ok).toBe(true);
  });
  it('refuses a different site, a lookalike host and insecure or odd schemes', () => {
    expect(checkLink('linkedin', 'https://github.com/x').ok).toBe(false);
    expect(checkLink('github', 'https://github.com.evil.example/x').ok).toBe(false);
    expect(checkLink('website', 'http://example.org').ok).toBe(false);
    expect(checkLink('website', 'javascript:alert(1)').ok).toBe(false);
    expect(checkLink('website', 'https://user:pw@example.org').ok).toBe(false);
    expect(checkLink('website', 'https://localhost').ok).toBe(false);
    expect(checkLink('website', 'https://127.0.0.1').ok).toBe(false);
    expect(checkLink('website', '   ').ok).toBe(false);
  });
  it('accepts any real website host', () => { expect(checkLink('website', 'https://my-site.example/portfolio').ok).toBe(true); });
});

describe('profileCompleteness', () => {
  const base = { full_name: 'Sara Khan', photo: false, headline: '', bio: '', city: '', country: '', institution: '', skills: 0, links: 0, isMinor: false };
  it('counts only things actually filled in', () => {
    expect(profileCompleteness(base).done).toBe(1);
    expect(profileCompleteness({ ...base, photo: true, headline: 'x', bio: 'a'.repeat(20), country: 'Pakistan', institution: 'S', skills: 3, links: 1 }).percent).toBe(100);
  });
  it('does not ask a minor for social links', () => { expect(profileCompleteness({ ...base, isMinor: true }).items.some((i) => /social/i.test(i.label))).toBe(false); });
});
