import { describe, expect, it } from 'vitest';

import { ACTIONS, safeRedirect, sendMessage } from '../../supabase/functions/account-admin/lib';
describe('account-admin helpers', () => {
  it('maps each action to its permission', () => { expect(ACTIONS.resend_invite).toBeUndefined(); expect(ACTIONS.reset_password.permission).toBe('reset_passwords'); expect(ACTIONS.delete_everything).toBeUndefined(); });
  it('only redirects back to the requesting site', () => {
    expect(safeRedirect('https://daira.example/login', 'https://daira.example')).toBe('https://daira.example/login');
    expect(safeRedirect('https://evil.example/login', 'https://daira.example')).toBeUndefined();
    expect(safeRedirect('javascript:alert(1)', 'https://daira.example')).toBeUndefined();
    expect(safeRedirect(undefined, 'https://daira.example')).toBeUndefined();
  });
  it('gives neutral messages', () => {
    expect(sendMessage(null)).toEqual({ ok: true });
    expect(sendMessage({ status: 429, message: 'x' })).toMatchObject({ ok: false });
    expect((sendMessage({ message: 'smtp boom at 10.0.0.1' }) as { text: string }).text).not.toMatch(/10\.0/);
  });
});
