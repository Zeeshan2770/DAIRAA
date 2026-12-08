import { describe, expect, it } from 'vitest';
import { cleanRecoveryCode } from '../../supabase/functions/mfa-recovery/lib';
import { alertText } from '../../supabase/functions/security-alert/lib';

describe('recovery code format', () => {
  it('accepts the generated shape, with or without dashes and in any case', () => {
    expect(cleanRecoveryCode('A1b2-c3d4-e5f6-0789')).toBe('a1b2-c3d4-e5f6-0789');
    expect(cleanRecoveryCode(' a1b2c3d4e5f60789 ')).toBe('a1b2c3d4e5f60789');
  });
  it('rejects anything else', () => { for (const v of ['', 'zzzz-zzzz-zzzz-zzzz', 'a1b2-c3d4', 123, null, "a1b2-c3d4-e5f6-0789'; drop"]) expect(cleanRecoveryCode(v)).toBeNull(); });
});
describe('alert email', () => {
  it('names the person, the time and the network, and says what to do', () => {
    const m = alertText('Sara Malik', { at: '2026-11-13T09:00:00Z', ip: '203.0.113.5', user_agent: 'Firefox' });
    expect(m.text).toContain('Sara Malik'); expect(m.text).toContain('203.0.113.5'); expect(m.text).toMatch(/Audit log/);
  });
  it('is honest when details are missing', () => { expect(alertText('', { at: '2026-11-13T09:00:00Z', ip: null, user_agent: null }).text).toContain('not available'); });
});
