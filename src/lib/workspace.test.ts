import { describe, expect, it } from 'vitest';
import { canSwitchWorkspace, workspaceForPath, workspaceHome, workspaceLabel } from './workspace';

const HOME = { student: '/app/student', mentor: '/app/mentor', volunteer: '/app/volunteer', coordinator: '/app/coordinator', admin: '/app/admin' } as never;

describe('workspace', () => {
  it('only admin and coordinator can switch', () => {
    expect(canSwitchWorkspace('admin')).toBe(true);
    expect(canSwitchWorkspace('coordinator')).toBe(true);
    for (const r of ['student', 'mentor', 'volunteer'] as const) expect(canSwitchWorkspace(r)).toBe(false);
    expect(canSwitchWorkspace(undefined)).toBe(false);
  });
  it('pages pick their own workspace', () => {
    expect(workspaceForPath('/app/courses/123', 'staff')).toBe('student');
    expect(workspaceForPath('/app/student', 'staff')).toBe('student');
    expect(workspaceForPath('/app/manage', 'student')).toBe('staff');
    expect(workspaceForPath('/app/admin/users', 'student')).toBe('staff');
    expect(workspaceForPath('/app/assistance/review', 'student')).toBe('staff');
    expect(workspaceForPath('/app/assistance', 'staff')).toBe('student');
  });
  it('shared pages keep the remembered workspace', () => {
    expect(workspaceForPath('/app/messages', 'student')).toBe('student');
    expect(workspaceForPath('/app/messages', 'staff')).toBe('staff');
    expect(workspaceForPath('/app/profile', 'student')).toBe('student');
  });
  it('home and labels', () => {
    expect(workspaceHome('admin', 'student', HOME)).toBe('/app/student');
    expect(workspaceHome('admin', 'staff', HOME)).toBe('/app/admin');
    expect(workspaceHome('student', 'staff', HOME)).toBe('/app/student');
    expect(workspaceHome('mentor', 'student', HOME)).toBe('/app/mentor');
    expect(workspaceLabel('admin', 'staff')).toBe('Admin');
    expect(workspaceLabel('coordinator', 'staff')).toBe('Staff');
    expect(workspaceLabel('admin', 'student')).toBe('Student');
  });
});
