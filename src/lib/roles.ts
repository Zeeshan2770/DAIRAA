import { GraduationCap, HeartHandshake, ShieldCheck, Users, Compass, type LucideIcon } from 'lucide-react';

export type LoginRole = 'student' | 'mentor' | 'volunteer' | 'coordinator' | 'admin';
export const LOGIN_ROLES: LoginRole[] = ['student', 'mentor', 'volunteer', 'coordinator', 'admin'];
export const isLoginRole = (r: string | undefined): r is LoginRole => !!r && (LOGIN_ROLES as string[]).includes(r);

export type RoleConfig = { label: string; icon: LucideIcon; tagline: string; title: string; subtitle: string; headline: string; blurb: string; signup: 'register' | 'mentor' | 'none'; note?: string };
export const ROLE_CONFIG: Record<LoginRole, RoleConfig> = {
  student: { label: 'Student', icon: GraduationCap, tagline: 'Opportunities, courses, mentors and university tools.', title: 'Student sign in', subtitle: 'Pick up your learning and applications.', headline: 'Your next opportunity starts here.', blurb: 'Scholarships, courses, live classes and mentors, gathered in one place.', signup: 'register' },
  mentor: { label: 'Mentor', icon: Compass, tagline: 'Sessions, mentees and your courses.', title: 'Mentor sign in', subtitle: 'See your sessions and the students you guide.', headline: 'Thank you for guiding others.', blurb: 'Manage your availability, sessions and the courses you teach.', signup: 'mentor', note: 'Mentor accounts are approved by the DAIRA team.' },
  volunteer: { label: 'Volunteer', icon: HeartHandshake, tagline: 'Volunteering tasks and community support.', title: 'Volunteer sign in', subtitle: 'Find your tasks and keep a record of your hours.', headline: 'Community runs on people like you.', blurb: 'See where help is needed and record what you contribute.', signup: 'register' },
  coordinator: { label: 'Coordinator', icon: Users, tagline: 'Programmes, sessions and member support.', title: 'Coordinator sign in', subtitle: 'Run programmes and look after your cohorts.', headline: 'Keep every cohort moving.', blurb: 'Programmes, live sessions, moderation and member support.', signup: 'none', note: 'Coordinator accounts are created by an administrator.' },
  admin: { label: 'Administrator', icon: ShieldCheck, tagline: 'Platform settings, people and content.', title: 'Administrator sign in', subtitle: 'Restricted area. Activity here is recorded.', headline: 'Restricted administration.', blurb: 'Sign-ins and sensitive changes are logged. Use your own account only.', signup: 'none', note: 'Administrator accounts are created by an existing administrator.' },
};
