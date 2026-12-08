import { describe, expect, it } from 'vitest';
import { classProvider, detectPlatform, detectProvider, joinVerb, validateExternalLink, validateMeetingUrl, validatePlatformUrl } from './meetingUrl';

describe('validateMeetingUrl', () => {
  it('accepts official links', () => {
    expect(validateMeetingUrl('zoom', 'https://us02web.zoom.us/j/123456789?pwd=abc').ok).toBe(true);
    expect(validateMeetingUrl('google_meet', 'https://meet.google.com/abc-defg-hij').ok).toBe(true);
    expect(validateMeetingUrl('teams', 'https://teams.microsoft.com/l/meetup-join/19%3ameeting/0').ok).toBe(true);
  });
  it('rejects look-alike and non-https links', () => {
    expect(validateMeetingUrl('zoom', 'https://zoom.us.evil.com/j/1').ok).toBe(false);
    expect(validateMeetingUrl('zoom', 'https://evilzoom.us/j/1').ok).toBe(false);
    expect(validateMeetingUrl('zoom', 'http://zoom.us/j/1').ok).toBe(false);
    expect(validateMeetingUrl('google_meet', 'https://meet.google.com@evil.com/abc-defg-hij').ok).toBe(false);
    expect(validateMeetingUrl('teams', 'javascript:alert(1)').ok).toBe(false);
  });
  it('rejects a link for the wrong provider', () => {
    expect(validateMeetingUrl('teams', 'https://zoom.us/j/1').ok).toBe(false);
  });
  it('detects provider', () => {
    expect(detectProvider('https://meet.google.com/abc-defg-hij')).toBe('google_meet');
    expect(detectProvider('https://example.com')).toBeNull();
  });
});

describe('validateExternalLink', () => {
  it('blocks dangerous schemes', () => {
    expect(validateExternalLink('javascript:alert(1)').ok).toBe(false);
    expect(validateExternalLink('https://example.com').ok).toBe(true);
  });
});

describe('platform links', () => {
  it('accepts the real address for each known platform and refuses others', () => {
    expect(validatePlatformUrl('zoom', 'https://us02web.zoom.us/j/123').ok).toBe(true);
    expect(validatePlatformUrl('zoom', 'https://evil.example/j/123').ok).toBe(false);
    expect(validatePlatformUrl('youtube', 'https://www.youtube.com/watch?v=abc').ok).toBe(true);
    expect(validatePlatformUrl('youtube', 'https://youtu.be/abc').ok).toBe(true);
    expect(validatePlatformUrl('youtube', 'https://zoom.us/j/1').ok).toBe(false);
  });
  it('lets a custom platform use any https address, never http, credentials or javascript', () => {
    expect(validatePlatformUrl('other', 'https://meet.jit.si/room').ok).toBe(true);
    expect(validatePlatformUrl('other', 'http://meet.jit.si/room').ok).toBe(false);
    expect(validatePlatformUrl('other', 'https://u:p@meet.jit.si/room').ok).toBe(false);
    expect(validatePlatformUrl('other', 'javascript:alert(1)').ok).toBe(false);
    expect(validatePlatformUrl('other', '   ').ok).toBe(false);
  });
  it('detects a platform from a pasted link', () => {
    expect(detectPlatform('https://meet.google.com/abc-defg-hij')).toBe('google_meet');
    expect(detectPlatform('https://youtu.be/xyz')).toBe('youtube');
    expect(detectPlatform('https://example.org/room')).toBeNull();
  });
  it('words the buttons and picks the class provider', () => {
    expect(joinVerb('zoom', 'Zoom')).toBe('Join via Zoom');
    expect(joinVerb('youtube', 'YouTube Live')).toBe('Watch on YouTube Live');
    expect(joinVerb('other', 'Jitsi Room')).toBe('Join via Jitsi Room');
    expect(classProvider([{ platform_kind: 'youtube', is_primary: true }, { platform_kind: 'teams' }], 'zoom')).toBe('teams');
    expect(classProvider([{ platform_kind: 'google_meet' }], 'zoom')).toBe('google_meet');
    expect(classProvider([{ platform_kind: 'other', is_primary: true }], 'zoom')).toBe('zoom');
  });
});
