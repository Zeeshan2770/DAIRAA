import { describe, expect, it } from 'vitest';
import { LOGIN_ROLES, ROLE_CONFIG, isLoginRole } from './roles';

describe('login roles', () => {
  it('has exactly the five roles, each fully described', () => {
    expect(LOGIN_ROLES).toEqual(['student', 'mentor', 'volunteer', 'coordinator', 'admin']);
    for (const r of LOGIN_ROLES) { const c = ROLE_CONFIG[r]; expect(c.title && c.headline && c.blurb && c.label).toBeTruthy(); }
  });
  it('never offers public sign-up for coordinator or admin', () => {
    expect(ROLE_CONFIG.coordinator.signup).toBe('none'); expect(ROLE_CONFIG.admin.signup).toBe('none');
  });
  it('rejects unknown role strings from the URL', () => {
    expect(isLoginRole('superuser')).toBe(false); expect(isLoginRole(undefined)).toBe(false); expect(isLoginRole('admin')).toBe(true);
  });
});
