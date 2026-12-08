import type { Role } from './supabase';

// A staff account (admin or coordinator) may also use the student side of DAIRA. The workspace decides which
// of the two navigation sets is shown; it never changes what the account is allowed to do (roles and RLS decide that).
export type Workspace = 'staff' | 'student';
const KEY = 'daira.workspace';

export const canSwitchWorkspace = (role: Role | undefined) => role === 'admin' || role === 'coordinator';

// Pages that belong to one workspace only. Shared pages (profile, messages, notifications, live) belong to both.
const STUDENT_ONLY = ['/app/student', '/app/opportunities', '/app/learning', '/app/courses', '/app/membership', '/app/assistance', '/app/assistant', '/app/universities', '/app/bookings', '/app/programmes', '/app/volunteering', '/app/mentors', '/app/mentoring', '/app/events'];
const STAFF_ONLY = ['/app/admin', '/app/coordinator', '/app/manage', '/app/moderation', '/app/accounts', '/app/vault', '/app/teach', '/app/live/new', '/app/assistance/review'];

const starts = (path: string, list: string[]) => list.some((p) => path === p || path.startsWith(p + '/'));

export function readWorkspace(): Workspace {
  try { return localStorage.getItem(KEY) === 'student' ? 'student' : 'staff'; } catch { return 'staff'; }
}
export function saveWorkspace(w: Workspace) { try { localStorage.setItem(KEY, w); } catch { /* ignore */ } }

/** The workspace to show for a page: the page's own workspace when it has one, otherwise the remembered choice. */
export function workspaceForPath(path: string, remembered: Workspace): Workspace {
  if (starts(path, STAFF_ONLY)) return 'staff';
  if (starts(path, STUDENT_ONLY)) return 'student';
  return remembered;
}

export const workspaceHome = (role: Role, w: Workspace, roleHome: Record<Role, string>) => (canSwitchWorkspace(role) && w === 'student' ? roleHome.student : roleHome[role]);
export const workspaceLabel = (role: Role, w: Workspace) => (w === 'student' ? 'Student' : role === 'admin' ? 'Admin' : 'Staff');
