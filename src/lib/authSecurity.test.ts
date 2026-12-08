import { describe, expect, it } from 'vitest';
import { isDisposableEmail, lockFor, readLock, recordFailure, secondsLeft, suggestEmailFix, weakPasswordReason } from './authSecurity';

const mem = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) }; };

describe('email checks', () => {
  it('suggests the likely domain for a typo', () => { expect(suggestEmailFix('sara@gmial.com')).toBe('sara@gmail.com'); expect(suggestEmailFix('sara@gmail.com')).toBeNull(); expect(suggestEmailFix('nonsense')).toBeNull(); });
  it('flags known throw-away providers only', () => { expect(isDisposableEmail('a@mailinator.com')).toBe(true); expect(isDisposableEmail('a@MAILINATOR.com')).toBe(true); expect(isDisposableEmail('a@gmail.com')).toBe(false); });
});
describe('weak passwords', () => {
  it('rejects common, personal and sequential passwords', () => {
    expect(weakPasswordReason('MyPassword2024!')).toMatch(/easy to guess/);
    expect(weakPasswordReason('aaaaaaaaaaaa')).toMatch(/repeat/);
    expect(weakPasswordReason('Sarahmalik#77x', { name: 'Sarah Malik' })).toMatch(/name/);
    expect(weakPasswordReason('zxcv#sarah.k#9', { email: 'sarah.k@x.org' })).toMatch(/email/);
    expect(weakPasswordReason('Xy1234zz!!kk')).toMatch(/sequences/);
  });
  it('accepts a strong passphrase', () => { expect(weakPasswordReason('river-Lantern-47-owl!', { email: 'a@b.co', name: 'Ali Raza' })).toBeNull(); });
});
describe('cool-down', () => {
  it('allows a few tries, then backs off and caps at 15 minutes', () => {
    expect(lockFor(3)).toBe(0); expect(lockFor(4)).toBe(15_000); expect(lockFor(5)).toBe(30_000); expect(lockFor(40)).toBe(900_000);
  });
  it('records failures and reports seconds left', () => {
    const s = mem(); let l = { fails: 0, until: 0 };
    for (let i = 0; i < 4; i++) l = recordFailure(1000, s);
    expect(readLock(s).fails).toBe(4); expect(secondsLeft(l, 1000)).toBe(15); expect(secondsLeft(l, 20_000)).toBe(0);
  });
  it('ignores corrupt storage', () => { expect(readLock({ getItem: () => '{bad' })).toEqual({ fails: 0, until: 0 }); });
});
