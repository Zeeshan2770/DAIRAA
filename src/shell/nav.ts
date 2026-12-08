import { Bell, BookOpen, Calendar, CalendarCheck, Compass, Crown, GraduationCap, HandHeart, HeartHandshake, Landmark, Layers, LayoutDashboard, LifeBuoy, ListChecks, Bookmark, MessageSquare, Bot, PenLine, Sparkles, Timer, UserCog, Users, Video, KeyRound, ShieldCheck, Clock3, BadgeCheck, Briefcase, type LucideIcon } from 'lucide-react';

export type NavItem = { to: string; label: string; icon: LucideIcon; badge?: 'unread' };
export type NavGroup = { title: string; items: NavItem[] };
export type Persona = 'student' | 'mentor';

/** Only routes that exist are listed. Query strings point at tabs that already exist on those pages. */
export function studentNav(home: string, canList = true): { groups: NavGroup[]; bottom: string[] } {
  return {
    groups: [
      { title: 'Overview', items: [
        { to: home, label: 'Dashboard', icon: LayoutDashboard },
        { to: '/app/profile', label: 'My profile', icon: UserCog },
        { to: '/app/notifications', label: 'Notifications', icon: Bell, badge: 'unread' },
      ] },
      { title: 'Explore', items: [
        { to: '/app/universities', label: 'Universities', icon: Landmark },
        { to: '/app/universities?tab=scholarships', label: 'Scholarships', icon: HandHeart },
        { to: '/app/opportunities', label: 'Opportunities', icon: Compass },
        { to: '/app/universities?tab=matcher', label: 'University matcher', icon: Sparkles },
        { to: '/app/learning', label: 'Learning hub', icon: BookOpen },
        { to: '/app/courses', label: 'Courses', icon: GraduationCap },
        { to: '/app/live', label: 'Live classes', icon: Video },
        { to: '/app/events', label: 'Events', icon: Calendar },
      ] },
      { title: 'My journey', items: [
        { to: '/app/universities?tab=saved', label: 'Saved universities', icon: Bookmark },
        { to: '/app/universities?tab=tracker', label: 'Application tracker', icon: ListChecks },
        { to: '/app/universities?tab=deadlines', label: 'Deadlines', icon: Timer },
        { to: '/app/programmes', label: 'Programmes', icon: Layers },
      ] },
      { title: 'Guidance', items: [
        { to: '/app/mentors', label: 'Discover mentors', icon: Users },
        { to: '/app/bookings', label: 'My sessions', icon: CalendarCheck },
        { to: '/app/messages', label: 'Messages', icon: MessageSquare },
        { to: '/app/assistant', label: 'Assistant', icon: Bot },
      ] },
      { title: 'Funding and membership', items: [
        { to: '/app/assistance', label: 'Financial assistance', icon: HandHeart },
        { to: '/app/membership', label: 'Membership', icon: Crown },
        { to: '/app/volunteering', label: 'Volunteering', icon: HeartHandshake },
      ] },
      { title: 'Account', items: [...(canList ? [{ to: '/app/team-profile', label: 'My team profile', icon: Users }] : []), { to: '/app/security', label: 'Sign-in security', icon: ShieldCheck }, { to: '/support', label: 'Help and support', icon: LifeBuoy }] },
    ],
    bottom: ['Dashboard', 'Universities', 'Discover mentors', 'Messages', 'Notifications'],
  };
}

export function mentorNav(home: string, approved: boolean, canList = true): { groups: NavGroup[]; bottom: string[] } {
  return {
    groups: [
      { title: 'Overview', items: [
        { to: home, label: 'Dashboard', icon: LayoutDashboard },
        { to: '/app/notifications', label: 'Notifications', icon: Bell, badge: 'unread' },
        { to: '/app/messages', label: 'Messages', icon: MessageSquare },
      ] },
      { title: 'Mentorship', items: [
        { to: '/app/bookings', label: 'Requests and sessions', icon: CalendarCheck },
        { to: '/app/mentoring?tab=availability', label: 'Availability', icon: Clock3 },
        { to: '/app/mentoring?tab=services', label: 'Services', icon: Briefcase },
      ] },
      { title: 'Professional profile', items: [
        { to: '/app/mentoring?tab=profile', label: 'Profile and visibility', icon: UserCog },
        { to: '/app/mentoring?tab=credentials', label: 'Credentials', icon: BadgeCheck },
      ] },
      { title: 'Teaching', items: [
        { to: '/app/live', label: 'Live classes', icon: Video },
        ...(approved ? [{ to: '/app/teach', label: 'Teach', icon: PenLine }] : []),
        { to: '/app/events', label: 'Events', icon: Calendar },
      ] },
      { title: 'Resources', items: [
        { to: '/app/learning', label: 'Learning hub', icon: BookOpen },
        { to: '/app/vault', label: 'Vault', icon: KeyRound },
      ] },
      { title: 'Account', items: [
        { to: '/app/profile', label: 'Account settings', icon: UserCog },
        ...(canList ? [{ to: '/app/team-profile', label: 'My team profile', icon: Users }] : []),
        { to: '/app/security', label: 'Sign-in security', icon: ShieldCheck },
        { to: '/support', label: 'Help and support', icon: LifeBuoy },
      ] },
    ],
    bottom: ['Dashboard', 'Requests and sessions', 'Availability', 'Messages', 'Notifications'],
  };
}

/** A link is current when its path matches and, if it names a tab, that tab is the one showing. */
export function isCurrent(to: string, pathname: string, search: string): boolean {
  const [p, q] = to.split('?');
  if (p !== pathname) return false;
  const want = new URLSearchParams(q ?? '').get('tab');
  const have = new URLSearchParams(search).get('tab');
  if (want) return want === have;
  // A page-level link is not current while a sibling tab link would be.
  return !have || have === 'explore' || p === '/app/bookings';
}
