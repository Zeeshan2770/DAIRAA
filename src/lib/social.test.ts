import { describe, expect, it } from 'vitest';
import { parseSocial, socialLinks } from './social';

describe('parseSocial', () => {
  it('turns handles and links into one canonical link', () => {
    expect(parseSocial('x', '@daira')).toEqual({ url: 'https://x.com/daira', handle: '@daira' });
    expect(parseSocial('x', 'https://twitter.com/daira/status/1?s=2').url).toBe('https://x.com/daira');
    expect(parseSocial('instagram', 'instagram.com/daira.pk/').url).toBe('https://www.instagram.com/daira.pk');
    expect(parseSocial('github', 'https://github.com/daira/site').url).toBe('https://github.com/daira/site');
    expect(parseSocial('github', 'daira').url).toBe('https://github.com/daira');
    expect(parseSocial('facebook', 'https://www.facebook.com/daira.pk').url).toBe('https://facebook.com/daira.pk');
    expect(parseSocial('whatsapp', '+92 300 1234567').url).toBe('https://wa.me/923001234567');
    expect(parseSocial('whatsapp', 'https://whatsapp.com/channel/0029VaAbCdEfGhIjKl').url).toBe('https://whatsapp.com/channel/0029VaAbCdEfGhIjKl');
  });
  it('rejects values that are not what they claim', () => {
    expect(parseSocial('x', 'a very long handle name here').error).toBeTruthy();
    expect(parseSocial('github', 'evil.com/daira').url).toBeNull();
    expect(parseSocial('facebook', 'https://evil.com/daira').url).toBeNull();
    expect(parseSocial('whatsapp', '12').url).toBeNull();
    expect(parseSocial('whatsapp', 'call me').url).toBeNull();
  });
  it('empty clears the field', () => { expect(parseSocial('github', '  ').url).toBeNull(); expect(parseSocial('x', '').handle).toBeNull(); });
  it('lists only set links, in a fixed order', () => {
    const l = socialLinks({ github_url: 'https://github.com/daira', twitter_handle: '@daira', facebook_url: null });
    expect(l.map((x) => x.key)).toEqual(['x', 'github']);
    expect(socialLinks(null)).toEqual([]);
  });
});
